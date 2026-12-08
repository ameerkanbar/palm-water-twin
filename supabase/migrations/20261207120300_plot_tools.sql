-- Palm Water Twin, part 4: tools for the team to draw and number plots,
-- the request list, and the workers an owner adds to a plot.

-- Read a GeoJSON polygon and check that it can be a plot.
create function private.plot_shape_from_geojson(shape_geojson jsonb)
returns extensions.geography
language plpgsql
stable
set search_path = ''
as $$
declare
  g extensions.geometry;
  area double precision;
begin
  begin
    g := extensions.st_setsrid(extensions.st_geomfromgeojson(shape_geojson::text), 4326);
  exception when others then
    raise exception 'The shape is not valid GeoJSON' using errcode = '22023';
  end;
  if extensions.geometrytype(g) <> 'POLYGON' then
    raise exception 'A plot must be a single polygon' using errcode = '22023';
  end if;
  if not extensions.st_isvalid(g) then
    raise exception 'The plot outline crosses itself' using errcode = '22023';
  end if;
  if not extensions.st_within(g, extensions.st_makeenvelope(51, 22, 57, 27, 4326)) then
    raise exception 'The plot must be in the UAE' using errcode = '22023';
  end if;
  area := extensions.st_area(g::extensions.geography);
  if area < 100 then
    raise exception 'The plot is smaller than 100 square metres' using errcode = '22023';
  end if;
  if area > 5000000 then
    raise exception 'The plot is larger than 500 hectares' using errcode = '22023';
  end if;
  return g::extensions.geography;
end;
$$;

-- Does a shape overlap another plot in the zone by more than 1 m2?
-- Shared edges are fine.
create function private.plot_overlaps(zone uuid, g extensions.geography, except_plot uuid default null)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.plots p
    where p.zone_id = zone
      and p.id is distinct from except_plot
      and extensions.st_intersects(p.shape, g)
      and extensions.st_area(
        extensions.st_intersection(p.shape::extensions.geometry, g::extensions.geometry)::extensions.geography
      ) > 1
  );
$$;

-- A new plot gets the next free number in its zone.
create function public.create_plot(zone uuid, shape_geojson jsonb)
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
  if not private.is_team_member() then
    raise exception 'Only the team can draw plots' using errcode = '42501';
  end if;
  perform 1 from public.zones where id = zone for update;
  if not found then
    raise exception 'Zone not found' using errcode = 'P0002';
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

create function public.update_plot_shape(plot uuid, shape_geojson jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  g extensions.geography;
  zone uuid;
begin
  if not private.is_team_member() then
    raise exception 'Only the team can change plots' using errcode = '42501';
  end if;
  select zone_id into zone from public.plots where id = plot for update;
  if not found then
    raise exception 'Plot not found' using errcode = 'P0002';
  end if;

  g := private.plot_shape_from_geojson(shape_geojson);
  if private.plot_overlaps(zone, g, plot) then
    raise exception 'The plot would overlap another plot' using errcode = '23P01';
  end if;

  update public.plots set shape = g where id = plot;
end;
$$;

-- A plot that someone has requested stays, so its history stays too.
create function public.delete_plot(plot uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_team_member() then
    raise exception 'Only the team can remove plots' using errcode = '42501';
  end if;
  if exists (select 1 from public.plot_requests where plot_id = plot) then
    raise exception 'This plot has requests, so it cannot be removed' using errcode = '55000';
  end if;
  delete from public.plots where id = plot;
  if not found then
    raise exception 'Plot not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Number the zone's plots in order: north to south in rows about 45 m
-- tall, then west to east. Only before anyone has requested a plot, so a
-- number never changes under its owner.
create function public.renumber_zone(zone uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed integer;
begin
  if not private.is_team_member() then
    raise exception 'Only the team can number plots' using errcode = '42501';
  end if;
  perform 1 from public.zones where id = zone for update;
  if not found then
    raise exception 'Zone not found' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from public.plot_requests r
    join public.plots p on p.id = r.plot_id
    where p.zone_id = zone
  ) then
    raise exception 'Plots in this zone already have requests, so their numbers stay fixed'
      using errcode = '55000';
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

-- At most five requests waiting at once per person.
create function private.limit_pending_requests()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (
    select count(*) from public.plot_requests
    where user_id = new.user_id and status = 'pending'
  ) >= 5 then
    raise exception 'You already have 5 requests waiting. Wait for a decision first.'
      using errcode = '54000';
  end if;
  return new;
end;
$$;

create trigger plot_requests_limit_pending
  before insert on public.plot_requests
  for each row execute function private.limit_pending_requests();

-- Requests with the plot code and the account's email. Row Level Security
-- still applies: owners see their own, the team sees all.
create view public.request_list
with (security_invoker = true) as
select
  r.id,
  r.plot_id,
  pm.code as plot_code,
  pm.number as plot_number,
  pm.zone_id,
  r.user_id,
  pr.email,
  r.full_name,
  r.registry_number,
  r.document_path,
  r.status,
  r.decision_reason,
  r.created_at,
  r.decided_at
from public.plot_requests r
join public.plot_map pm on pm.id = r.plot_id
left join public.profiles pr on pr.id = r.user_id;

-- ---------------------------------------------------------------------------
-- Workers: the owner adds people who already have an account.
-- ---------------------------------------------------------------------------

create function public.add_plot_worker(plot uuid, worker_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  worker uuid;
begin
  if not private.is_plot_owner(plot) then
    raise exception 'Only the plot owner can add workers' using errcode = '42501';
  end if;
  select id into worker from auth.users
  where lower(email) = lower(btrim(worker_email))
  limit 1;
  if worker is null then
    raise exception 'No account uses this email yet. Ask the worker to sign up first.'
      using errcode = 'P0002';
  end if;
  if worker = (select auth.uid()) then
    raise exception 'You already own this plot' using errcode = '22023';
  end if;
  insert into public.plot_members (plot_id, user_id, role)
  values (plot, worker, 'worker')
  on conflict (plot_id, user_id) do nothing;
end;
$$;

create function public.remove_plot_worker(plot uuid, worker uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_plot_owner(plot) then
    raise exception 'Only the plot owner can remove workers' using errcode = '42501';
  end if;
  delete from public.plot_members
  where plot_id = plot and user_id = worker and role = 'worker';
  if not found then
    raise exception 'Worker not found on this plot' using errcode = 'P0002';
  end if;
end;
$$;

create function public.plot_people(plot uuid)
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
    and (private.is_plot_owner(plot) or private.is_team_member())
  order by m.role, m.added_at;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on public.request_list from anon, authenticated;
grant select on public.request_list to authenticated;

revoke execute on function private.plot_shape_from_geojson(jsonb),
  private.plot_overlaps(uuid, extensions.geography, uuid),
  private.limit_pending_requests()
  from public, anon, authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.create_plot(uuid, jsonb),
  public.update_plot_shape(uuid, jsonb),
  public.delete_plot(uuid),
  public.renumber_zone(uuid),
  public.add_plot_worker(uuid, text),
  public.remove_plot_worker(uuid, uuid),
  public.plot_people(uuid)
  to authenticated;
