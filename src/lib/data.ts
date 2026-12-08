// Every read the app makes, in one place. Row Level Security decides what
// each person gets back; these functions only shape the queries.
import { supabase } from "./supabase";
import type { Alert, MapPlot, MyPlot, OverviewRow, Person, PlotRequest, Reading, TeamMember, WaterLog, WaterNeed, Zone } from "./types";

function client() {
  if (!supabase) throw new Error("Supabase is not configured");
  return supabase;
}

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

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
