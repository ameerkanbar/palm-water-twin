-- Palm Water Twin, part 5: refusals answer with the right HTTP status.
-- PostgREST turns SQLSTATE PTxyz into HTTP status xyz. "Not found" becomes
-- 404 and "not now" (numbers fixed, plot has requests, too many waiting)
-- becomes 409, instead of a 500 that looks like a server fault.
-- The function bodies are otherwise the same as in parts 1, 2 and 4.

create or replace function private.limit_pending_requests()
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
      using errcode = 'PT409';
  end if;
  return new;
end;
$$;

create or replace function public.decide_plot_request(request_id uuid, approve boolean, reason text default null)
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

create or replace function public.withdraw_plot_request(request_id uuid)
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
    raise exception 'No request of yours is waiting with this id' using errcode = 'PT404';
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
    and (private.is_plot_member(a.plot_id) or private.is_team_member());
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
  if not private.is_team_member() then
    raise exception 'Only the team can draw plots' using errcode = '42501';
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
  if not private.is_team_member() then
    raise exception 'Only the team can change plots' using errcode = '42501';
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
  if not private.is_team_member() then
    raise exception 'Only the team can remove plots' using errcode = '42501';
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
  if not private.is_team_member() then
    raise exception 'Only the team can number plots' using errcode = '42501';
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

create or replace function public.add_plot_worker(plot uuid, worker_email text)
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
      using errcode = 'PT404';
  end if;
  if worker = (select auth.uid()) then
    raise exception 'You already own this plot' using errcode = '22023';
  end if;
  insert into public.plot_members (plot_id, user_id, role)
  values (plot, worker, 'worker')
  on conflict (plot_id, user_id) do nothing;
end;
$$;

create or replace function public.remove_plot_worker(plot uuid, worker uuid)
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
    raise exception 'Worker not found on this plot' using errcode = 'PT404';
  end if;
end;
$$;
