-- Palm Water Twin, part 8: a super admin corrects a land request's outline
-- before adding it, by moving its corners on the map or by typing the
-- corner coordinates from the ownership document. The owner's own drawing
-- is kept beside it.

alter table public.land_requests
  add column drawn_shape extensions.geography (polygon, 4326),
  add column edited_at timestamptz,
  add column edited_by uuid references auth.users (id) on delete set null;

create index land_requests_edited_by_idx on public.land_requests (edited_by);

create function public.update_land_request_shape(request_id uuid, shape_geojson jsonb)
returns public.land_requests
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.land_requests;
  g extensions.geography;
begin
  if not private.is_super_admin() then
    raise exception 'Only a super admin can change a land request' using errcode = '42501';
  end if;

  select * into r from public.land_requests where id = request_id for update;
  if not found then
    raise exception 'Land request not found' using errcode = 'PT404';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request is no longer waiting for a decision' using errcode = '22023';
  end if;

  g := private.plot_shape_from_geojson(shape_geojson);
  if exists (
    select 1 from public.plots p
    where extensions.st_intersects(p.shape, g)
      and extensions.st_area(
        extensions.st_intersection(p.shape::extensions.geometry, g::extensions.geometry)::extensions.geography
      ) > 1
  ) then
    raise exception 'This land overlaps a plot already on the map' using errcode = '23P01';
  end if;

  update public.land_requests
  set shape = g,
      -- The first correction keeps what the owner drew.
      drawn_shape = coalesce(drawn_shape, shape),
      edited_at = now(),
      edited_by = (select auth.uid())
  where id = request_id
  returning * into r;
  return r;
end;
$$;

-- The list adds the owner's own drawing when the team corrected it.
create or replace view public.land_request_list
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
  ) as nearest_zone_id,
  extensions.st_asgeojson(r.drawn_shape::extensions.geometry)::jsonb as drawn_geojson,
  r.edited_at
from public.land_requests r
left join public.profiles pr on pr.id = r.user_id
left join public.plot_map pm on pm.id = r.plot_id;

revoke execute on function public.update_land_request_shape(uuid, jsonb) from public, anon;
grant execute on function public.update_land_request_shape(uuid, jsonb) to authenticated;
