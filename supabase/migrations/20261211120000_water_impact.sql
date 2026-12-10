-- Palm Water Twin, part 9: the water the app has saved so far, for the
-- home page. Only totals leave the database: no plot, owner or day.
-- A watering counts when the plot has its palm count and what each palm
-- got before the schedule; the saving is that amount minus what the
-- worker gave on the day they pressed Done.

create function public.water_impact()
returns table (
  plots integer,
  palms integer,
  waterings integer,
  since date,
  litres_before numeric,
  litres_given numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with counted as (
    select l.plot_id, l.day, d.palm_count,
           d.current_litres_per_palm_day * d.palm_count as before,
           l.litres_per_palm * d.palm_count as given
    from public.water_logs l
    join public.plot_details d on d.plot_id = l.plot_id
    where l.litres_per_palm is not null
      and d.palm_count is not null
      and d.current_litres_per_palm_day is not null
  )
  select
    count(distinct plot_id)::integer,
    coalesce((select sum(p.palm_count) from (select distinct plot_id, palm_count from counted) p), 0)::integer,
    count(*)::integer,
    min(day),
    round(coalesce(sum(before), 0)),
    round(coalesce(sum(given), 0))
  from counted;
$$;

revoke execute on function public.water_impact() from public;
grant execute on function public.water_impact() to anon, authenticated;
