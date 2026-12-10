// Shapes of the rows and views the app reads. They follow
// supabase/migrations; keep both in step.

export type PlotStatus = "available" | "pending" | "taken";
export type RequestStatus = "pending" | "approved" | "rejected" | "withdrawn" | "revoked";
export type Irrigation = "flood" | "drip" | "bubbler";
export type MemberRole = "owner" | "worker";

export type Polygon = { type: "Polygon"; coordinates: number[][][] };

export type LandStatus = "pending" | "approved" | "rejected" | "withdrawn";

/** Land an owner drew because it was not on the map yet (the land_request_list view). */
/** Totals of the water saved, from the public water_impact function. */
export type WaterImpact = {
  plots: number;
  palms: number;
  waterings: number;
  since: string | null;
  litres_before: number | string;
  litres_given: number | string;
};

export type LandRequest = {
  id: string;
  user_id: string;
  email: string | null;
  full_name: string;
  registry_number: string;
  note: string | null;
  document_path: string;
  status: LandStatus;
  decision_reason: string | null;
  created_at: string;
  decided_at: string | null;
  geojson: Polygon;
  area_m2: number;
  plot_id: string | null;
  plot_code: string | null;
  /** The zone of the nearest plot, where the land most likely belongs. */
  nearest_zone_id: string | null;
  /** What the owner drew, when the team has corrected the outline since. */
  drawn_geojson: Polygon | null;
  edited_at: string | null;
};

export type Zone = {
  id: string;
  code: string;
  name_en: string;
  name_ar: string;
  is_sample: boolean;
};

/** public.plot_map */
export type MapPlot = {
  id: string;
  zone_id: string;
  zone_code: string;
  number: number;
  code: string;
  status: PlotStatus;
  area_m2: number;
  geojson: Polygon;
};

/** public.request_list */
export type PlotRequest = {
  id: string;
  plot_id: string;
  plot_code: string;
  plot_number: number;
  zone_id: string;
  user_id: string;
  email: string | null;
  full_name: string;
  registry_number: string;
  document_path: string;
  status: RequestStatus;
  decision_reason: string | null;
  created_at: string;
  decided_at: string | null;
};

/** public.my_plots */
export type MyPlot = {
  plot_id: string;
  role: MemberRole;
  zone_id: string;
  zone_code: string;
  number: number;
  code: string;
  area_m2: number;
  geojson: Polygon;
  palm_count: number | null;
  irrigation_type: Irrigation | null;
  current_litres_per_palm_day: number | null;
};

export type WaterNeed = {
  plot_id: string;
  day: string;
  et0_mm: number;
  litres_per_palm: number;
  is_forecast: boolean;
};

export type Reading = {
  plot_id: string;
  scene_id: string;
  scene_date: string;
  cloud_cover: number | null;
  ndvi: number | null;
  ndmi: number | null;
  mndwi: number | null;
};

export type Alert = {
  id: string;
  plot_id: string;
  kind: "over_watering" | "dry_soil";
  scene_id: string;
  scene_date: string;
  seen_at: string | null;
  created_at: string;
};

export type WaterLog = {
  id: string;
  plot_id: string;
  user_id: string;
  day: string;
  litres_per_palm: number | null;
  created_at: string;
};

export type Person = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  role: MemberRole;
  added_at: string;
};

/** public.plot_overview (super admins) */
export type OverviewRow = {
  plot_id: string;
  zone_id: string;
  code: string;
  number: number;
  area_m2: number;
  owner_id: string;
  owner_email: string | null;
  owner_name: string | null;
  palm_count: number | null;
  irrigation_type: Irrigation | null;
  current_litres_per_palm_day: number | null;
  today_litres: number | null;
  last_done: string | null;
  new_alerts: number;
  last_image: string | null;
};

/** public.team_list */
export type TeamMember = {
  user_id: string;
  email: string | null;
  full_name: string | null;
  role: "super_admin" | "admin" | "job";
  created_at: string;
};
