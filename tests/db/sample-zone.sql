-- Test zone for tests/db/rules.test.mjs only: 24 plots in a 4 x 6 grid near
-- Liwa. They are NOT real farm boundaries, and the live project does not use
-- them: its zone is supabase/zones/liwa-farms.sql.

insert into public.zones (code, name_en, name_ar, is_sample)
values ('LW1', 'Liwa sample zone', 'منطقة ليوا التجريبية', true)
on conflict (code) do nothing;

-- Each plot is about 164 m wide and 111 m tall, with 10 m tracks between them.
-- Numbers run west to east, then north to south, like renumber_zone().
insert into public.plots (zone_id, number, shape)
select
  z.id,
  r * 4 + c + 1,
  extensions.st_makeenvelope(
    53.7130 + c * 0.0017,          -- west
    23.1700 - r * 0.0011 - 0.0010, -- south
    53.7130 + c * 0.0017 + 0.0016, -- east
    23.1700 - r * 0.0011,          -- north
    4326
  )::extensions.geography
from public.zones z
cross join generate_series(0, 5) as r
cross join generate_series(0, 3) as c
where z.code = 'LW1'
  -- Only into an empty zone, so running the seed twice changes nothing.
  and not exists (select 1 from public.plots p where p.zone_id = z.id);
