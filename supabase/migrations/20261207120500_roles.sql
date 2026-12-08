-- Palm Water Twin, part 6: three roles.
--   super_admin  everything: requests (and revoking), plots and zones, the
--                team, every farm's water data, the daily job
--   admin        reviews plot requests: sees them with their documents,
--                confirms or turns them down, nothing else
--   (no role)    a normal user: only their own plots, requests and alerts
-- The daily job keeps its own role, 'job'.

alter table public.team_members drop constraint team_members_role_check;
update public.team_members set role = case role when 'admin' then 'super_admin' when 'reviewer' then 'admin' else role end;
alter table public.team_members
  add constraint team_members_role_check check (role in ('super_admin', 'admin', 'job')),
  alter column role set default 'admin';

-- The old "team" check now means super admin. Policies point at the
-- function itself, so renaming it keeps every policy in place.
alter function private.is_team_member() rename to is_super_admin;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role = 'super_admin'
  );
$$;

-- Who may review plot requests: admins and super admins.
create function private.can_review()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_members
    where user_id = (select auth.uid()) and role in ('super_admin', 'admin')
  );
$$;

revoke execute on function private.can_review() from public, anon;
grant execute on function private.can_review() to authenticated;

-- Admins see every request, the requester's email and the documents.
alter policy "Owners see their requests, the team sees all" on public.plot_requests
  using (user_id = (select auth.uid()) or (select private.can_review()));
alter policy "Users see their own profile, the team sees all" on public.profiles
  using (id = (select auth.uid()) or (select private.can_review()));
alter policy "Owners and the team open documents" on storage.objects
  using (
    bucket_id = 'ownership-documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select private.can_review())
    )
  );

-- Functions that called the old name, with the right role for each.
create or replace function public.decide_plot_request(request_id uuid, approve boolean, reason text default null)
returns public.plot_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.plot_requests;
begin
  if not private.can_review() then
    raise exception 'Only an admin can decide plot requests' using errcode = '42501';
  end if;

  select * into r from public.plot_requests where id = request_id for update;
  if not found then
    raise exception 'Plot request not found' using errcode = 'PT404';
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

create or replace function public.revoke_plot(request_id uuid, reason text)
returns public.plot_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.plot_requests;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can revoke a plot' using errcode = '42501';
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
    raise exception 'No confirmed request with this id' using errcode = 'PT404';
  end if;

  delete from public.plot_members where plot_id = r.plot_id;
  return r;
end;
$$;

create or replace function public.mark_alert_seen(alert_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.alerts a
  set seen_at = coalesce(a.seen_at, now())
  where a.id = alert_id
    and (private.is_plot_member(a.plot_id) or private.is_super_admin());
  if not found then
    raise exception 'Alert not found' using errcode = 'PT404';
  end if;
end;
$$;

create or replace function public.create_plot(zone uuid, shape_geojson jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geography;
  next_number integer;
  new_id uuid;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can draw plots' using errcode = '42501';
  end if;
  perform 1 from public.zones where id = zone for update;
  if not found then
    raise exception 'Zone not found' using errcode = 'PT404';
  end if;

  g := private.plot_shape_from_geojson(shape_geojson);
  if private.plot_overlaps(zone, g) then
    raise exception 'The new plot overlaps another plot' using errcode = '23P01';
  end if;

  select coalesce(max(number), 0) + 1 into next_number
  from public.plots where zone_id = zone;

  insert into public.plots (zone_id, number, shape)
  values (zone, next_number, g)
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.update_plot_shape(plot uuid, shape_geojson jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geography;
  zone uuid;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can change plots' using errcode = '42501';
  end if;
  select zone_id into zone from public.plots where id = plot for update;
  if not found then
    raise exception 'Plot not found' using errcode = 'PT404';
  end if;

  g := private.plot_shape_from_geojson(shape_geojson);
  if private.plot_overlaps(zone, g, plot) then
    raise exception 'The plot would overlap another plot' using errcode = '23P01';
  end if;

  update public.plots set shape = g where id = plot;
end;
$$;

create or replace function public.delete_plot(plot uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can remove plots' using errcode = '42501';
  end if;
  if exists (select 1 from public.plot_requests where plot_id = plot) then
    raise exception 'This plot has requests, so it cannot be removed' using errcode = 'PT409';
  end if;
  delete from public.plots where id = plot;
  if not found then
    raise exception 'Plot not found' using errcode = 'PT404';
  end if;
end;
$$;

create or replace function public.renumber_zone(zone uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can number plots' using errcode = '42501';
  end if;
  perform 1 from public.zones where id = zone for update;
  if not found then
    raise exception 'Zone not found' using errcode = 'PT404';
  end if;
  if exists (
    select 1 from public.plot_requests r
    join public.plots p on p.id = r.plot_id
    where p.zone_id = zone
  ) then
    raise exception 'Plots in this zone already have requests, so their numbers stay fixed'
      using errcode = 'PT409';
  end if;

  set constraints public.plots_zone_number_key deferred;

  with ordered as (
    select
      p.id,
      row_number() over (
        order by
          floor(extensions.st_y(extensions.st_centroid(p.shape::extensions.geometry)) / 0.0004) desc,
          extensions.st_x(extensions.st_centroid(p.shape::extensions.geometry))
      ) as n
    from public.plots p
    where p.zone_id = zone
  )
  update public.plots p
  set number = o.n
  from ordered o
  where p.id = o.id;

  get diagnostics changed = row_count;
  return changed;
end;
$$;

create or replace function public.plot_people(plot uuid)
returns table (user_id uuid, email text, full_name text, role text, added_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select m.user_id, pr.email, pr.full_name, m.role, m.added_at
  from public.plot_members m
  left join public.profiles pr on pr.id = m.user_id
  where m.plot_id = plot
    and (private.is_plot_owner(plot) or private.is_super_admin())
  order by m.role, m.added_at;
$$;

-- ---------------------------------------------------------------------------
-- Team management, for super admins
-- ---------------------------------------------------------------------------

create view public.team_list
with (security_invoker = true) as
select t.user_id, p.email, p.full_name, t.role, t.created_at
from public.team_members t
left join public.profiles p on p.id = t.user_id;

-- Give an existing account the super_admin or admin role, or change it.
create function public.set_team_role(member_email text, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  member uuid;
  existing_role text;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can manage the team' using errcode = '42501';
  end if;
  if new_role not in ('super_admin', 'admin') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  select id into member from auth.users where lower(email) = lower(btrim(member_email)) limit 1;
  if member is null then
    raise exception 'No account uses this email yet. Ask them to create an account first.'
      using errcode = 'PT404';
  end if;
  select role into existing_role from public.team_members where user_id = member for update;
  if existing_role = 'job' then
    raise exception 'This is the daily job account' using errcode = 'PT409';
  end if;
  if existing_role = 'super_admin' and new_role <> 'super_admin'
     and (select count(*) from public.team_members where role = 'super_admin') <= 1 then
    raise exception 'Keep at least one super admin' using errcode = 'PT409';
  end if;
  insert into public.team_members (user_id, role)
  values (member, new_role)
  on conflict (user_id) do update set role = excluded.role;
end;
$$;

create function public.remove_team_member(member uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  existing_role text;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can manage the team' using errcode = '42501';
  end if;
  select role into existing_role from public.team_members where user_id = member for update;
  if existing_role is null then
    raise exception 'Not a team member' using errcode = 'PT404';
  end if;
  if existing_role = 'job' then
    raise exception 'This is the daily job account' using errcode = 'PT409';
  end if;
  if existing_role = 'super_admin'
     and (select count(*) from public.team_members where role = 'super_admin') <= 1 then
    raise exception 'Keep at least one super admin' using errcode = 'PT409';
  end if;
  delete from public.team_members where user_id = member;
end;
$$;

-- Every confirmed plot with its owner and latest water data, for super
-- admins. Row Level Security keeps it empty for everyone else, apart from
-- an owner's own plots.
create view public.plot_overview
with (security_invoker = true) as
select
  pm.id as plot_id,
  pm.zone_id,
  pm.code,
  pm.number,
  pm.area_m2,
  o.user_id as owner_id,
  pr.email as owner_email,
  pr.full_name as owner_name,
  d.palm_count,
  d.irrigation_type,
  d.current_litres_per_palm_day,
  (select w.litres_per_palm from public.water_needs w
   where w.plot_id = pm.id and w.day = (now() at time zone 'Asia/Dubai')::date) as today_litres,
  (select max(l.day) from public.water_logs l where l.plot_id = pm.id) as last_done,
  (select count(*) from public.alerts a where a.plot_id = pm.id and a.seen_at is null) as new_alerts,
  (select max(r.scene_date) from public.satellite_readings r where r.plot_id = pm.id) as last_image
from public.plot_map pm
join public.plot_members o on o.plot_id = pm.id and o.role = 'owner'
left join public.profiles pr on pr.id = o.user_id
left join public.plot_details d on d.plot_id = pm.id
where pm.status = 'taken';

revoke all on public.team_list, public.plot_overview from anon, authenticated;
grant select on public.team_list, public.plot_overview to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.set_team_role(text, text),
  public.remove_team_member(uuid)
  to authenticated;
