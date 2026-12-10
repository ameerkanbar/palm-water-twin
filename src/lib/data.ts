// Every read the app makes, in one place. Row Level Security decides what
// each person gets back; these functions only shape the queries.
import { supabase } from "./supabase";
import type { Alert, LandRequest, MapPlot, MyPlot, OverviewRow, Person, PlotRequest, Reading, TeamMember, WaterImpact, WaterLog, WaterNeed, Zone } from "./types";

function client() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

/** The water saved so far on every farm, as totals only. Anyone may read it. */
export const fetchWaterImpact = async () => {
  const [row] = await rows<WaterImpact[]>(client().rpc("water_impact"));
  return row ?? null;
};

export const fetchZones = () =>
  rows<Zone[]>(client().from("zones").select("id, code, name_en, name_ar, is_sample").order("is_sample").order("code"));

export const fetchZonePlots = (zoneId: string) =>
  rows<MapPlot[]>(client().from("plot_map").select("*").eq("zone_id", zoneId).order("number"));

export const fetchMyPlots = () => rows<MyPlot[]>(client().from("my_plots").select("*").order("code"));

export const fetchMyRequests = (userId: string) =>
  rows<PlotRequest[]>(client().from("request_list").select("*").eq("user_id", userId).order("created_at", { ascending: false }));

export const fetchRequests = (onlyPending: boolean) => {
  let query = client().from("request_list").select("*").order("created_at", { ascending: !onlyPending });
  if (onlyPending) query = query.eq("status", "pending");
  return rows<PlotRequest[]>(query.limit(200));
};

/** Every plot of every zone, for drawing land next to the plots already there. */
export const fetchAllPlots = () => rows<MapPlot[]>(client().from("plot_map").select("*").order("zone_id").order("number"));

export const fetchMyLandRequests = (userId: string) =>
  rows<LandRequest[]>(client().from("land_request_list").select("*").eq("user_id", userId).order("created_at", { ascending: false }));

export const fetchLandRequests = (onlyPending: boolean) => {
  let query = client().from("land_request_list").select("*").order("created_at", { ascending: !onlyPending });
  if (onlyPending) query = query.eq("status", "pending");
  return rows<LandRequest[]>(query.limit(200));
};

export const fetchWaterNeeds = (plotIds: string[], from: string, to: string) =>
  plotIds.length
    ? rows<WaterNeed[]>(client().from("water_needs").select("*").in("plot_id", plotIds).gte("day", from).lte("day", to).order("day"))
    : Promise.resolve([] as WaterNeed[]);

export const fetchReadings = (plotId: string) =>
  rows<Reading[]>(client().from("satellite_readings").select("*").eq("plot_id", plotId).order("scene_date", { ascending: false }).limit(12));

export const fetchAlerts = (plotIds: string[]) =>
  plotIds.length
    ? rows<Alert[]>(client().from("alerts").select("*").in("plot_id", plotIds).order("created_at", { ascending: false }).limit(50))
    : Promise.resolve([] as Alert[]);

export const fetchLogs = (plotIds: string[], since: string) =>
  plotIds.length
    ? rows<WaterLog[]>(client().from("water_logs").select("*").in("plot_id", plotIds).gte("day", since).order("day", { ascending: false }))
    : Promise.resolve([] as WaterLog[]);

export const fetchPeople = (plotId: string) => rows<Person[]>(client().rpc("plot_people", { plot: plotId }));

export const fetchOverview = () => rows<OverviewRow[]>(client().from("plot_overview").select("*").order("code"));

export const fetchTeam = () => rows<TeamMember[]>(client().from("team_list").select("*").order("role").order("email"));

/** Summary for the control panel's job tab. */
export async function fetchJobStatus() {
  const db = client();
  const [weather, reading, plots, pending] = await Promise.all([
    db.from("weather_daily").select("day").eq("is_forecast", false).order("day", { ascending: false }).limit(1),
    db.from("satellite_readings").select("scene_date").order("scene_date", { ascending: false }).limit(1),
    db.from("plots").select("id", { count: "exact", head: true }).eq("status", "taken"),
    db.from("plot_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  for (const result of [weather, reading, plots, pending]) if (result.error) throw result.error;
  return {
    lastWeather: (weather.data?.[0]?.day as string | undefined) ?? null,
    lastReading: (reading.data?.[0]?.scene_date as string | undefined) ?? null,
    confirmedPlots: plots.count ?? 0,
    pendingRequests: pending.count ?? 0,
  };
}

/** ET0 for one day, averaged over the zones that have it. */
export type Et0Day = { day: string; et0: number; forecast: boolean };

/** Everything the control panel's overview needs besides the plot list. */
export async function fetchDashboardSummary(today: string, from: string, to: string) {
  const db = client();
  const [plots, weather, alerts] = await Promise.all([
    db.from("plots").select("zone_id, status"),
    db.from("weather_daily").select("day, et0_mm, is_forecast").gte("day", from).lte("day", to),
    db.from("alerts").select("plot_id, kind, scene_date").is("seen_at", null).order("scene_date", { ascending: false }),
  ]);
  for (const result of [plots, weather, alerts]) if (result.error) throw result.error;

  const byDay = new Map<string, { sum: number; count: number; forecast: boolean }>();
  for (const row of (weather.data ?? []) as { day: string; et0_mm: number | null; is_forecast: boolean }[]) {
    if (row.et0_mm == null) continue;
    const entry = byDay.get(row.day) ?? { sum: 0, count: 0, forecast: row.is_forecast };
    entry.sum += Number(row.et0_mm);
    entry.count += 1;
    byDay.set(row.day, entry);
  }
  const et0: Et0Day[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, { sum, count }]) => ({ day, et0: sum / count, forecast: day > today }));

  return {
    plots: (plots.data ?? []) as { zone_id: string; status: "available" | "pending" | "taken" }[],
    et0,
    alerts: (alerts.data ?? []) as Pick<Alert, "plot_id" | "kind" | "scene_date">[],
  };
}
