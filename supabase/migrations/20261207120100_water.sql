-- Palm Water Twin, part 2: the water side of each confirmed plot.
-- The daily job writes weather, satellite readings, daily water needs and
-- alerts. Owners and their workers read them and log each watering.

-- What the owner tells us about the plot.
create table public.plot_details (
  plot_id uuid primary key references public.plots (id) on delete cascade,
  palm_count integer check (palm_count between 1 and 100000),
  irrigation_type text check (irrigation_type in ('flood', 'drip', 'bubbler')),
  -- What each palm gets today, before our schedule: the "before" number.
  current_litres_per_palm_day numeric check (current_litres_per_palm_day between 0 and 5000),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);

create index plot_details_updated_by_idx on public.plot_details (updated_by);

-- Weather is the same across a zone.
create table public.weather_daily (
  zone_id uuid not null references public.zones (id) on delete cascade,
  day date not null,
  et0_mm numeric not null check (et0_mm between 0 and 30),
  temp_max_c numeric,
  temp_min_c numeric,
  precipitation_mm numeric,
  is_forecast boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (zone_id, day)
);

create table public.satellite_readings (
  plot_id uuid not null references public.plots (id) on delete cascade,
  scene_id text not null,
  scene_date date not null,
  cloud_cover numeric,
  ndvi numeric check (ndvi between -1 and 1),
  ndmi numeric check (ndmi between -1 and 1),
  mndwi numeric check (mndwi between -1 and 1),
  created_at timestamptz not null default now(),
  primary key (plot_id, scene_id)
);

create index satellite_readings_date_idx on public.satellite_readings (plot_id, scene_date desc);

-- Litres each palm needs per day: ET0 x 0.95 (FAO-56 date palm) x area per palm.
create table public.water_needs (
  plot_id uuid not null references public.plots (id) on delete cascade,
  day date not null,
  et0_mm numeric not null check (et0_mm between 0 and 30),
  litres_per_palm numeric not null check (litres_per_palm between 0 and 5000),
  is_forecast boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (plot_id, day)
);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references public.plots (id) on delete cascade,
  kind text not null check (kind in ('over_watering', 'dry_soil')),
  scene_id text not null,
  scene_date date not null,
  details jsonb not null default '{}'::jsonb,
  seen_at timestamptz,
  created_at timestamptz not null default now(),
  unique (plot_id, kind, scene_id)
);

create index alerts_plot_idx on public.alerts (plot_id, created_at desc);

-- One "Done" per plot per day (UAE time).
create table public.water_logs (
  id uuid primary key default gen_random_uuid(),
  plot_id uuid not null references public.plots (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day date not null default ((now() at time zone 'Asia/Dubai')::date),
  litres_per_palm numeric check (litres_per_palm between 0 and 5000),
  created_at timestamptz not null default now(),
  unique (plot_id, day)
);

create index water_logs_user_idx on public.water_logs (user_id);

create function private.uae_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Dubai')::date;
$$;

-- Members mark an alert as seen.
create function public.mark_alert_seen(alert_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.alerts a
  set seen_at = coalesce(a.seen_at, now())
  where a.id = alert_id
    and (private.is_plot_member(a.plot_id) or private.is_team_member());
  if not found then
    raise exception 'Alert not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Views for the app and the daily job. security_invoker keeps the caller's
-- Row Level Security in force.
-- ---------------------------------------------------------------------------

create view public.plot_map
with (security_invoker = true) as
select
  p.id,
  p.zone_id,
  z.code as zone_code,
  p.number,
  z.code || '-' || lpad(p.number::text, 3, '0') as code,
  p.status,
  round(extensions.st_area(p.shape)::numeric, 1) as area_m2,
  extensions.st_asgeojson(p.shape, 7)::jsonb as geojson
from public.plots p
join public.zones z on z.id = p.zone_id;

-- The signed-in user's plots, with their role and the owner's details.
create view public.my_plots
with (security_invoker = true) as
select
  m.plot_id,
  m.role,
  pm.zone_id,
  pm.zone_code,
  pm.number,
  pm.code,
  pm.area_m2,
  pm.geojson,
  d.palm_count,
  d.irrigation_type,
  d.current_litres_per_palm_day
from public.plot_members m
join public.plot_map pm on pm.id = m.plot_id
left join public.plot_details d on d.plot_id = m.plot_id
where m.user_id = (select auth.uid());

-- Confirmed plots with what the daily job needs.
create view public.job_plots
with (security_invoker = true) as
select
  p.id,
  p.zone_id,
  extensions.st_asgeojson(p.shape, 7)::jsonb as geojson,
  round(extensions.st_area(p.shape)::numeric, 1) as area_m2,
  d.palm_count,
  d.irrigation_type
from public.plots p
join public.plot_details d on d.plot_id = p.id
where p.status = 'taken';

-- The middle of each zone, for its weather.
create view public.zone_centres
with (security_invoker = true) as
select
  p.zone_id,
  extensions.st_y(extensions.st_centroid(extensions.st_collect(p.shape::extensions.geometry))) as latitude,
  extensions.st_x(extensions.st_centroid(extensions.st_collect(p.shape::extensions.geometry))) as longitude
from public.plots p
group by p.zone_id;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.plot_details enable row level security;
alter table public.weather_daily enable row level security;
alter table public.satellite_readings enable row level security;
alter table public.water_needs enable row level security;
alter table public.alerts enable row level security;
alter table public.water_logs enable row level security;

create policy "Members, the team and the job read plot details"
  on public.plot_details for select to authenticated
  using (
    (select private.is_plot_member(plot_id))
    or (select private.is_team_member())
    or (select private.is_job())
  );

create policy "Owners and the team add plot details"
  on public.plot_details for insert to authenticated
  with check ((select private.is_plot_owner(plot_id)) or (select private.is_team_member()));

create policy "Owners and the team edit plot details"
  on public.plot_details for update to authenticated
  using ((select private.is_plot_owner(plot_id)) or (select private.is_team_member()))
  with check ((select private.is_plot_owner(plot_id)) or (select private.is_team_member()));

create policy "Anyone can see the weather"
  on public.weather_daily for select to anon, authenticated
  using (true);

create policy "The job and the team add weather"
  on public.weather_daily for insert to authenticated
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "The job and the team update weather"
  on public.weather_daily for update to authenticated
  using ((select private.is_job()) or (select private.is_team_member()))
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "Members, the team and the job read satellite readings"
  on public.satellite_readings for select to authenticated
  using (
    (select private.is_plot_member(plot_id))
    or (select private.is_team_member())
    or (select private.is_job())
  );

create policy "The job and the team add satellite readings"
  on public.satellite_readings for insert to authenticated
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "The job and the team update satellite readings"
  on public.satellite_readings for update to authenticated
  using ((select private.is_job()) or (select private.is_team_member()))
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "Members, the team and the job read water needs"
  on public.water_needs for select to authenticated
  using (
    (select private.is_plot_member(plot_id))
    or (select private.is_team_member())
    or (select private.is_job())
  );

create policy "The job and the team add water needs"
  on public.water_needs for insert to authenticated
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "The job and the team update water needs"
  on public.water_needs for update to authenticated
  using ((select private.is_job()) or (select private.is_team_member()))
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "Members, the team and the job read alerts"
  on public.alerts for select to authenticated
  using (
    (select private.is_plot_member(plot_id))
    or (select private.is_team_member())
    or (select private.is_job())
  );

create policy "The job and the team add alerts"
  on public.alerts for insert to authenticated
  with check ((select private.is_job()) or (select private.is_team_member()));

create policy "Members and the team read watering logs"
  on public.water_logs for select to authenticated
  using ((select private.is_plot_member(plot_id)) or (select private.is_team_member()));

-- Done can be pressed for today or yesterday, by someone who follows the plot.
create policy "Members log watering for themselves"
  on public.water_logs for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (select private.is_plot_member(plot_id))
    and day between (select private.uae_today()) - 1 and (select private.uae_today())
  );

-- Undo a Done pressed today by mistake.
create policy "Members undo their own Done from today"
  on public.water_logs for delete to authenticated
  using (user_id = (select auth.uid()) and day = (select private.uae_today()));

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on public.plot_details, public.weather_daily, public.satellite_readings,
  public.water_needs, public.alerts, public.water_logs,
  public.plot_map, public.my_plots, public.job_plots, public.zone_centres
  from anon, authenticated;

grant select on public.weather_daily, public.plot_map, public.zone_centres to anon, authenticated;
grant select on public.plot_details, public.satellite_readings, public.water_needs,
  public.alerts, public.water_logs, public.my_plots, public.job_plots to authenticated;
grant insert, update on public.plot_details, public.weather_daily,
  public.satellite_readings, public.water_needs to authenticated;
grant insert on public.alerts to authenticated;
grant insert (plot_id, user_id, day, litres_per_palm), delete on public.water_logs to authenticated;

revoke execute on function private.uae_today() from public, anon;
grant execute on function private.uae_today() to authenticated;

revoke execute on all functions in schema public from public, anon;
grant execute on function public.mark_alert_seen(uuid) to authenticated;
