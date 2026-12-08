import type { Polygon } from "./types";

/** One green area outlined by scripts/farms-from-space.mjs. */
export type RegionFarm = {
  id: string;
  /** Hectares. */
  ha: number;
  /** Mean greenness and moisture in the newest clear Sentinel-2 image. */
  ndvi: number;
  ndmi: number | null;
  /** Share of Al Dhafra's green areas that are drier, 0 to 100. */
  drierThan?: number;
  lon: number;
  lat: number;
};

export type RegionFarms = {
  type: "FeatureCollection";
  meta: { generated: string; imagesFrom: string; imagesTo: string; count: number; attribution: string };
  features: Array<{ type: "Feature"; geometry: Polygon; properties: RegionFarm }>;
};

export const REGION_FARMS_URL = "/data/al-dhafra-farms.json";

export async function fetchRegionFarms(): Promise<RegionFarms> {
  const response = await fetch(REGION_FARMS_URL);
  if (!response.ok) throw new Error(`farms ${response.status}`);
  return response.json();
}

export type Moisture = "drier" | "usual" | "wetter";

/** The driest quarter and the wettest quarter of the area's farms stand out. */
export function moistureOf(farm: Pick<RegionFarm, "drierThan">): Moisture | null {
  if (farm.drierThan === undefined) return null;
  return farm.drierThan < 25 ? "drier" : farm.drierThan > 75 ? "wetter" : "usual";
}

export const moistureColours: Record<Moisture, string> = { drier: "#d4731f", usual: "#4caf6e", wetter: "#2b7fd0" };
