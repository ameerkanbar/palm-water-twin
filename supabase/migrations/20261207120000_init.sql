-- Palm Water Twin, part 1: accounts, zones split into numbered plots, and
-- the plot requests the team checks before a plot belongs to someone.
--
-- Plot colours in the app follow plots.status:
--   available = white, pending = yellow (under review), taken = grey.

create extension if not exists postgis with schema extensions;

-- Helper functions used by Row Level Security live in a schema the API
-- does not expose, so they cannot be called directly over REST.
create schema if not exists private;
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------------------
-- Team
-- ---------------------------------------------------------------------------

-- 'admin' and 'reviewer' check requests and manage plots.
-- 'job' is the daily job's own account: it may only write water data.
create table public.team_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'reviewer' check (role in ('admin', 'reviewer', 'job')),
  created_at timestamptz not null default now()
);

create function private.is_team_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role in ('admin', 'reviewer')
  );
$$;

create function private.is_job()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role = 'job'
  );
$$;

-- ---------------------------------------------------------------------------
-- Profiles: one per account, made when the account is created
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text check (char_length(full_name) <= 120),
  language text not null default 'ar' check (language in ('ar', 'en', 'ur')),
  created_at timestamptz not null default now()
);

create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------
-- Zones and plots
-- ---------------------------------------------------------------------------

create table public.zones (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9]{2,8}$'),
  name_en text not null check (char_length(name_en) between 2 and 80),
  name_ar text not null check (char_length(name_ar) between 2 and 80),
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

-- Each plot has a fixed id and an ordered number inside its zone
-- (north to south, then west to east). The app shows it as ZONE-NNN.
create table public.plots (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.zones (id) on delete restrict,
  number integer not null check (number > 0),
  shape extensions.geography (polygon, 4326) not null,
  status text not null default 'available'
    check (status in ('available', 'pending', 'taken')),
  created_at timestamptz not null default now(),
  constraint plots_zone_number_key unique (zone_id, number)
    deferrable initially immediate
);

create index plots_shape_idx on public.plots using gist (shape);

-- ---------------------------------------------------------------------------
-- Plot requests: name, the plot number in the registry, and a document
-- ---------------------------------------------------------------------------

create table public.plot_requests (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references public.plots (id) on delete restrict,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  registry_number text not null check (char_length(btrim(registry_number)) between 1 and 60),
  -- Path of the uploaded file in the private ownership-documents bucket,
  -- always inside the owner's own folder: <user id>/<file>.
  document_path text not null check (char_length(document_path) between 3 and 300),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn', 'revoked')),
  decision_reason text check (char_length(decision_reason) <= 500),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);

-- A plot can have only one live request: pending (yellow) or approved (grey).
-- The first person to send a request holds the plot until the team decides.
create unique index plot_requests_one_live_per_plot
  on public.plot_requests (plot_id)
  where status in ('pending', 'approved');

create index plot_requests_user_idx on public.plot_requests (user_id, created_at desc);
create index plot_requests_status_idx on public.plot_requests (status, created_at);
create index plot_requests_decided_by_idx on public.plot_requests (decided_by);

-- Who can follow a plot: its owner (after approval) and the workers they add.
create table public.plot_members (
  plot_id uuid not null references public.plots (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null check (role in ('owner', 'worker')),
  added_at timestamptz not null default now(),
  primary key (plot_id, user_id)
);

create index plot_members_user_idx on public.plot_members (user_id);

create function private.is_plot_member(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.plot_members
    where plot_id = target and user_id = (select auth.uid())
  );
$$;

create function private.is_plot_owner(target uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.plot_members
    where plot_id = target and user_id = (select auth.uid()) and role = 'owner'
  );
$$;

-- Keep each plot's colour in step with its requests.
create function private.refresh_plot_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target uuid := coalesce(new.plot_id, old.plot_id);
begin
  update public.plots p
  set status = case
    when exists (select 1 from public.plot_requests r
                 where r.plot_id = target and r.status = 'approved') then 'taken'
    when exists (select 1 from public.plot_requests r
                 where r.plot_id = target and r.status = 'pending') then 'pending'
    else 'available'
  end
  where p.id = target;
  return null;
end;
$$;

create trigger plot_requests_refresh_status
  after insert or update or delete on public.plot_requests
  for each row execute function private.refresh_plot_status();

-- ---------------------------------------------------------------------------
-- Request decisions. Users never update requests directly: these functions
-- check who is calling and which change is allowed.
-- ---------------------------------------------------------------------------

-- The team confirms (grey, joins the owner's account) or turns down (back
-- to white, with a reason the owner can read).
create function public.decide_plot_request(request_id uuid, approve boolean, reason text default null)
returns public.plot_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.plot_requests;
begin
  if not private.is_team_member() then
    raise exception 'Only the team can decide plot requests' using errcode = '42501';
  end if;

  select * into r from public.plot_requests where id = request_id for update;
  if not found then
    raise exception 'Plot request not found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request is no longer waiting for a decision' using errcode = '22023';
  end if;
  if not approve and coalesce(btrim(reason), '') = '' then
    raise exception 'Give a reason when turning a request down' using errcode = '22023';
  end if;

  update public.plot_requests
  set status = case when approve then 'approved' else 'rejected' end,
      decision_reason = nullif(btrim(reason), ''),
      decided_at = now(),
      decided_by = (select auth.uid())
  where id = request_id
  returning * into r;

  if approve then
    insert into public.plot_members (plot_id, user_id, role)
    values (r.plot_id, r.user_id, 'owner')
    on conflict (plot_id, user_id) do update set role = 'owner';
  end if;

  return r;
end;
$$;

-- The owner can take back a request while it is still under review.
create function public.withdraw_plot_request(request_id uuid)
returns public.plot_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.plot_requests;
begin
  update public.plot_requests
  set status = 'withdrawn', decided_at = now(), decided_by = (select auth.uid())
  where id = request_id and user_id = (select auth.uid()) and status = 'pending'
  returning * into r;

  if not found then
    raise exception 'No request of yours is waiting with this id' using errcode = 'P0002';
  end if;
  return r;
end;
$$;

-- The team can undo a confirmation, for example after a wrong document.
-- The plot turns white again and everyone loses access to it.
create function public.revoke_plot(request_id uuid, reason text)
returns public.plot_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.plot_requests;
begin
  if not private.is_team_member() then
    raise exception 'Only the team can revoke a plot' using errcode = '42501';
  end if;
  if coalesce(btrim(reason), '') = '' then
    raise exception 'Give a reason when revoking a plot' using errcode = '22023';
  end if;

  update public.plot_requests
  set status = 'revoked',
      decision_reason = btrim(reason),
      decided_at = now(),
      decided_by = (select auth.uid())
  where id = request_id and status = 'approved'
  returning * into r;

  if not found then
    raise exception 'No confirmed request with this id' using errcode = 'P0002';
  end if;

  delete from public.plot_members where plot_id = r.plot_id;
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.team_members enable row level security;
alter table public.profiles enable row level security;
alter table public.zones enable row level security;
alter table public.plots enable row level security;
alter table public.plot_requests enable row level security;
alter table public.plot_members enable row level security;

create policy "Users see their own team role, the team sees all"
  on public.team_members for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_team_member()));

create policy "Users see their own profile, the team sees all"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select private.is_team_member()));

create policy "Users update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Anyone can see zones"
  on public.zones for select to anon, authenticated
  using (true);

create policy "Team adds zones"
  on public.zones for insert to authenticated
  with check ((select private.is_team_member()));

create policy "Team edits zones"
  on public.zones for update to authenticated
  using ((select private.is_team_member()))
  with check ((select private.is_team_member()));

-- Plot shapes, numbers and colours are public. Who owns a plot is not.
create policy "Anyone can see plots"
  on public.plots for select to anon, authenticated
  using (true);

create policy "Team removes plots"
  on public.plots for delete to authenticated
  using ((select private.is_team_member()));

create policy "Owners see their requests, the team sees all"
  on public.plot_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_team_member()));

-- A logged-in user can request an available plot for themselves, with a
-- document they uploaded into their own folder.
create policy "Users request available plots for themselves"
  on public.plot_requests for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and status = 'pending'
    and decision_reason is null
    and decided_at is null
    and decided_by is null
    and split_part(document_path, '/', 1) = (select auth.uid())::text
    and exists (
      select 1 from storage.objects o
      where o.bucket_id = 'ownership-documents' and o.name = document_path
    )
    and exists (
      select 1 from public.plots p
      where p.id = plot_id and p.status = 'available'
    )
  );

create policy "Members see who follows their plots"
  on public.plot_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_plot_owner(plot_id))
    or (select private.is_team_member())
  );

-- ---------------------------------------------------------------------------
-- Privileges. Written out, so nothing depends on project defaults.
-- ---------------------------------------------------------------------------

revoke all on public.team_members, public.profiles, public.zones, public.plots,
  public.plot_requests, public.plot_members from anon, authenticated;

grant select on public.zones, public.plots to anon, authenticated;
grant select on public.team_members, public.profiles, public.plot_requests,
  public.plot_members to authenticated;
grant insert, update on public.zones to authenticated;
grant delete on public.plots to authenticated;
grant update (full_name, language) on public.profiles to authenticated;
grant insert (plot_id, user_id, full_name, registry_number, document_path)
  on public.plot_requests to authenticated;

revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_team_member(), private.is_job(),
  private.is_plot_member(uuid), private.is_plot_owner(uuid)
  to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.decide_plot_request(uuid, boolean, text),
  public.withdraw_plot_request(uuid),
  public.revoke_plot(uuid, text)
  to authenticated;
