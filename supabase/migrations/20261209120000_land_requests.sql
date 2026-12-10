-- Palm Water Twin, part 7: land requests.
-- An owner whose land is not on the map yet draws its outline and sends it
-- with their name, the registry number and an ownership document. A super
-- admin places it in a zone: it becomes a numbered plot there, already
-- confirmed for that owner, like a plot request the team approved.

create table public.land_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shape extensions.geography (polygon, 4326) not null,
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  registry_number text not null check (char_length(btrim(registry_number)) between 1 and 60),
  -- Where the land is, in the owner's words (an area, a road, a landmark).
  note text check (char_length(note) <= 500),
  -- Same private store and folder rule as plot requests: <user id>/<file>.
  document_path text not null check (char_length(document_path) between 3 and 300),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  decision_reason text check (char_length(decision_reason) <= 500),
  -- The plot it became, once approved.
  plot_id uuid references public.plots (id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null
);

create index land_requests_user_idx on public.land_requests (user_id, created_at desc);
create index land_requests_status_idx on public.land_requests (status, created_at);
create index land_requests_plot_idx on public.land_requests (plot_id);
create index land_requests_decided_by_idx on public.land_requests (decided_by);

alter table public.land_requests enable row level security;

-- Owners see their own; super admins see all. Nobody writes rows directly:
-- the functions below check every change.
create policy "Owners see their land requests, super admins see all"
  on public.land_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_super_admin()));

revoke all on public.land_requests from anon, authenticated;
grant select on public.land_requests to authenticated;

-- An owner sends the outline of their land.
create function public.submit_land_request(
  shape_geojson jsonb,
  full_name text,
  registry_number text,
  document_path text,
  note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  g extensions.geography;
  new_id uuid;
begin
  if me is null then
    raise exception 'Log in to send a land request' using errcode = '42501';
  end if;
  if split_part(document_path, '/', 1) <> me::text
     or not exists (
       select 1 from storage.objects o
       where o.bucket_id = 'ownership-documents' and o.name = document_path
     ) then
    raise exception 'Upload the ownership document first' using errcode = '22023';
  end if;
  if (select count(*) from public.land_requests where user_id = me and status = 'pending') >= 3 then
    raise exception 'You already have 3 land requests waiting. Wait for a decision first.'
      using errcode = '54000';
  end if;

  g := private.plot_shape_from_geojson(shape_geojson);
  -- Land that is already a plot is requested as that plot instead.
  if exists (
    select 1 from public.plots p
    where extensions.st_intersects(p.shape, g)
      and extensions.st_area(
        extensions.st_intersection(p.shape::extensions.geometry, g::extensions.geometry)::extensions.geography
      ) > 1
  ) then
    raise exception 'This land overlaps a plot already on the map' using errcode = '23P01';
  end if;

  insert into public.land_requests (user_id, shape, full_name, registry_number, note, document_path)
  values (me, g, btrim(full_name), btrim(registry_number), nullif(btrim(note), ''), document_path)
  returning id into new_id;
  return new_id;
end;
$$;

-- An owner takes back a request the team has not decided yet.
create function public.withdraw_land_request(request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.land_requests
  set status = 'withdrawn', decided_at = now()
  where id = request_id and user_id = (select auth.uid()) and status = 'pending';
  if not found then
    raise exception 'No waiting land request with this id' using errcode = 'PT404';
  end if;
end;
$$;

-- A super admin adds the land to a zone as the owner's plot, or turns it
-- down with a reason the owner can read.
create function public.decide_land_request(request_id uuid, approve boolean, zone uuid default null, reason text default null)
returns public.land_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.land_requests;
  next_number integer;
  new_plot uuid;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can decide land requests' using errcode = '42501';
  end if;

  select * into r from public.land_requests where id = request_id for update;
  if not found then
    raise exception 'Land request not found' using errcode = 'PT404';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request is no longer waiting for a decision' using errcode = '22023';
  end if;

  if not approve then
    if coalesce(btrim(reason), '') = '' then
      raise exception 'Give a reason when turning a request down' using errcode = '22023';
    end if;
    update public.land_requests
    set status = 'rejected', decision_reason = btrim(reason), decided_at = now(), decided_by = (select auth.uid())
    where id = request_id
    returning * into r;
    return r;
  end if;

  perform 1 from public.zones where id = zone for update;
  if not found then
    raise exception 'Choose the zone for this land' using errcode = 'PT404';
  end if;
  if private.plot_overlaps(zone, r.shape) then
    raise exception 'The new plot overlaps another plot' using errcode = '23P01';
  end if;

  select coalesce(max(number), 0) + 1 into next_number from public.plots where zone_id = zone;
  insert into public.plots (zone_id, number, shape)
  values (zone, next_number, r.shape)
  returning id into new_plot;

  -- A confirmed plot request, so the plot turns grey and can be revoked
  -- like any other.
  insert into public.plot_requests
    (plot_id, user_id, full_name, registry_number, document_path, status, decided_at, decided_by)
  values
    (new_plot, r.user_id, r.full_name, r.registry_number, r.document_path, 'approved', now(), (select auth.uid()));
  insert into public.plot_members (plot_id, user_id, role)
  values (new_plot, r.user_id, 'owner')
  on conflict (plot_id, user_id) do update set role = 'owner';

  update public.land_requests
  set status = 'approved', plot_id = new_plot, decision_reason = nullif(btrim(reason), ''),
      decided_at = now(), decided_by = (select auth.uid())
  where id = request_id
  returning * into r;
  return r;
end;
$$;

-- Requests with the owner's email, the outline as GeoJSON, its size, the
-- plot it became and the zone of the nearest plot, which is usually where
-- the land belongs. Row Level Security still applies.
create view public.land_request_list
with (security_invoker = true) as
select
  r.id,
  r.user_id,
  pr.email,
  r.full_name,
  r.registry_number,
  r.note,
  r.document_path,
  r.status,
  r.decision_reason,
  r.created_at,
  r.decided_at,
  extensions.st_asgeojson(r.shape::extensions.geometry)::jsonb as geojson,
  round(extensions.st_area(r.shape)::numeric) as area_m2,
  r.plot_id,
  pm.code as plot_code,
  (
    select p.zone_id from public.plots p
    order by p.shape::extensions.geometry operator(extensions.<->) r.shape::extensions.geometry
    limit 1
  ) as nearest_zone_id
from public.land_requests r
left join public.profiles pr on pr.id = r.user_id
left join public.plot_map pm on pm.id = r.plot_id;

revoke all on public.land_request_list from anon, authenticated;
grant select on public.land_request_list to authenticated;

revoke execute on function
  public.submit_land_request(jsonb, text, text, text, text),
  public.withdraw_land_request(uuid),
  public.decide_land_request(uuid, boolean, uuid, text)
  from public, anon;
grant execute on function
  public.submit_land_request(jsonb, text, text, text, text),
  public.withdraw_land_request(uuid),
  public.decide_land_request(uuid, boolean, uuid, text)
  to authenticated;
