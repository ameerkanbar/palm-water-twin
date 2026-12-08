/**
 * A watering plan by side of a plot, from the newest clear Sentinel-2 image.
 *
 * The plot is cut into a 3 x 3 grid (north-west to south-east). For each side
 * the Planetary Computer data API gives the mean moisture (NDMI, B8A and B11),
 * greenness (NDVI, B08 and B04) and the share under cloud (SCL), like the
 * daily job does for the whole plot. Each side is then compared with the rest
 * of the plot: a drier side gets more water, a wetter side less.
 *
 * No API key is needed. Contains modified Copernicus Sentinel data.
 */
import type { Polygon } from "./types";

const STAC_SEARCH = "https://planetarycomputer.microsoft.com/api/stac/v1/search";
const DATA_API = "https://planetarycomputer.microsoft.com/api/data/v1";
const COLLECTION = "sentinel-2-l2a";

const DAYS = 40; // how far back to look for a clear image
const MAX_SCENES = 5; // images to try, newest first
const MAX_CLOUD_SHARE = 0.1; // as in job/satellite.py
const MIN_PIXELS = 4; // fewer than this and a side's mean means little
const MIN_SHARE = 0.05; // sides smaller than this share of the plot are left out

// Moisture difference from the rest of the plot that counts as drier or wetter.
const SMALL_GAP = 0.03;
const BIG_GAP = 0.06;
// Below this greenness a side is mostly sand: low moisture there is no reason to water more.
const SPARSE_NDVI = 0.15;

export type Side = "nw" | "n" | "ne" | "w" | "c" | "e" | "sw" | "s" | "se";
export type Advice = "more" | "less" | "same" | "sparse" | "unknown";

export type SideReading = {
  side: Side;
  shape: Polygon;
  ndmi: number | null;
  ndvi: number | null;
  pixels: number;
  advice: Advice;
  /** Change to today's amount for this side, in percent. */
  change: number;
};

/** Map and list colours: orange for more water, blue for less, green for the same. */
export const ADVICE_COLOURS: Record<Advice, string> = {
  more: "#ea580c",
  less: "#0284c7",
  same: "#16a34a",
  sparse: "#a8a29e",
  unknown: "#a8a29e",
};

export type WaterPlan = { scene: Scene; sceneDate: string; plotNdmi: number | null; sides: SideReading[] };

export class PlanError extends Error {
  constructor(public reason: "cloudy" | "failed") {
    super(reason);
  }
}

const SIDES: Side[][] = [
  ["nw", "n", "ne"],
  ["w", "c", "e"],
  ["sw", "s", "se"],
];

type Point = [number, number];

/** Keeps the part of a ring on one side of a line (Sutherland–Hodgman). */
function clipEdge(points: Point[], inside: (p: Point) => boolean, cross: (a: Point, b: Point) => Point): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const previous = points[(i + points.length - 1) % points.length];
    if (inside(current)) {
      if (!inside(previous)) out.push(cross(previous, current));
      out.push(current);
    } else if (inside(previous)) {
      out.push(cross(previous, current));
    }
  }
  return out;
}

/** The part of a ring inside an axis-aligned box. */
function clipToBox(ring: Point[], [west, south, east, north]: [number, number, number, number]): Point[] {
  const atX = (x: number) => (a: Point, b: Point): Point => [x, a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])];
  const atY = (y: number) => (a: Point, b: Point): Point => [a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y];
  let points = ring.slice(0, -1);
  points = clipEdge(points, (p) => p[0] >= west, atX(west));
  points = clipEdge(points, (p) => p[0] <= east, atX(east));
  points = clipEdge(points, (p) => p[1] >= south, atY(south));
  points = clipEdge(points, (p) => p[1] <= north, atY(north));
  return points;
}

function ringArea(points: Point[]) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const [x0, y0] = points[i];
    const [x1, y1] = points[(i + 1) % points.length];
    sum += x0 * y1 - x1 * y0;
  }
  return Math.abs(sum / 2);
}

/** The plot cut into up to nine sides, each a polygon inside the plot. */
export function splitIntoSides(plot: Polygon): Array<{ side: Side; shape: Polygon }> {
  const ring = plot.coordinates[0] as Point[];
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const west = Math.min(...xs);
  const east = Math.max(...xs);
  const south = Math.min(...ys);
  const north = Math.max(...ys);
  const total = ringArea(ring.slice(0, -1));
  const sides: Array<{ side: Side; shape: Polygon }> = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const box: [number, number, number, number] = [
        west + ((east - west) * col) / 3,
        north - ((north - south) * (row + 1)) / 3,
        west + ((east - west) * (col + 1)) / 3,
        north - ((north - south) * row) / 3,
      ];
      const part = clipToBox(ring, box);
      if (part.length < 3 || ringArea(part) < total * MIN_SHARE) continue;
      sides.push({ side: SIDES[row][col], shape: { type: "Polygon", coordinates: [[...part, part[0]]] } });
    }
  }
  return sides;
}

async function postJson(url: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!response.ok) throw new Error(`${response.status}`);
  return response.json();
}

export type Scene = { id: string; date: string; offset: number };

/** Sentinel-2 images over the plot from the last 40 days with under 20% cloud, newest first. */
export async function recentScenes(plot: Polygon, signal?: AbortSignal): Promise<Scene[]> {
  const to = new Date();
  const from = new Date(to.getTime() - DAYS * 86400000);
  const day = (date: Date) => date.toISOString().slice(0, 10);
  const page = await postJson(
    STAC_SEARCH,
    {
      collections: [COLLECTION],
      intersects: plot,
      datetime: `${day(from)}T00:00:00Z/${day(to)}T23:59:59Z`,
      query: { "eo:cloud_cover": { lt: 20 } },
      sortby: [{ field: "properties.datetime", direction: "desc" }],
      limit: MAX_SCENES,
    },
    signal,
  );
  return (page.features as Array<{ id: string; properties: Record<string, string> }>).map((item) => ({
    id: item.id,
    date: item.properties.datetime.slice(0, 10),
    // From processing baseline 04.00, L2A reflectance carries a +1000 offset.
    offset: (item.properties["s2:processing_baseline"] ?? "00.00") >= "04.00" ? 1000 : 0,
  }));
}

const difference = (a: string, b: string, offset: number) => (offset ? `(${a}-${b})/(${a}+${b}-${2 * offset})` : `(${a}-${b})/(${a}+${b})`);
const CLOUD = "where((SCL==3)|(SCL==8)|(SCL==9)|(SCL==10),1,0)";

// Colour stretch for one plot: wide enough that a watered palm plot isn't all one colour.
const TILE_LAYERS = {
  ndmi: { bands: ["B8A", "B11"], rescale: "-0.1,0.4", colormap: "brbg" },
  ndvi: { bands: ["B08", "B04"], rescale: "0,0.8", colormap: "rdylgn" },
} as const;

/** Map tiles of moisture or greenness from one Sentinel-2 image: the one the watering plan was read from. */
export function sceneTiles(scene: Scene, layer: keyof typeof TILE_LAYERS): string {
  const { bands, rescale, colormap } = TILE_LAYERS[layer];
  const params = new URLSearchParams({
    collection: COLLECTION,
    item: scene.id,
    asset_as_band: "true",
    expression: difference(bands[0], bands[1], scene.offset),
    rescale,
    colormap_name: colormap,
  });
  return `${DATA_API}/item/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?${params}`;
}

export type Stats = { ndmi: number | null; ndvi: number | null; cloud: number | null; pixels: number };

/** Mean moisture, greenness and cloud share of an area in one Sentinel-2 image. */
export async function areaStats(scene: Scene, shape: Polygon, signal?: AbortSignal): Promise<Stats> {
  const expressions = [difference("B8A", "B11", scene.offset), difference("B08", "B04", scene.offset), CLOUD];
  const query = new URLSearchParams({ collection: COLLECTION, item: scene.id, expression: expressions.join(";"), asset_as_band: "True" });
  const result = await postJson(`${DATA_API}/item/statistics?${query}`, { type: "Feature", properties: {}, geometry: shape }, signal);
  const values = Object.values(result.properties.statistics as Record<string, { mean: number | null; count: number }>);
  const mean = (i: number) => (values[i]?.mean == null || Number.isNaN(values[i].mean) ? null : values[i].mean);
  return { ndmi: mean(0), ndvi: mean(1), cloud: mean(2), pixels: values[0]?.count ?? 0 };
}

/** What to do on one side, from its moisture next to the plot's. */
export function adviceFor(ndmi: number | null, ndvi: number | null, pixels: number, plotNdmi: number | null): { advice: Advice; change: number } {
  if (ndmi == null || ndvi == null || plotNdmi == null || pixels < MIN_PIXELS) return { advice: "unknown", change: 0 };
  if (ndvi < SPARSE_NDVI) return { advice: "sparse", change: 0 };
  const gap = ndmi - plotNdmi;
  if (gap <= -SMALL_GAP) return { advice: "more", change: gap <= -BIG_GAP ? 25 : 15 };
  if (gap >= SMALL_GAP) return { advice: "less", change: gap >= BIG_GAP ? -25 : -15 };
  return { advice: "same", change: 0 };
}

/**
 * Reads every side of the plot on the newest image where clouds cover at most
 * 10% of it, and says for each side whether to give more, less or the same.
 */
export async function waterPlan(plot: Polygon, signal?: AbortSignal): Promise<WaterPlan> {
  const sides = splitIntoSides(plot);
  let scenes: Scene[];
  try {
    scenes = await recentScenes(plot, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new PlanError("failed");
  }
  let failed = false;
  for (const scene of scenes) {
    let stats: Stats[];
    try {
      stats = await Promise.all(sides.map((side) => areaStats(scene, side.shape, signal)));
    } catch (error) {
      if (signal?.aborted) throw error;
      failed = true;
      continue;
    }
    const pixels = stats.reduce((sum, s) => sum + s.pixels, 0);
    const cloud = pixels ? stats.reduce((sum, s) => sum + (s.cloud ?? 0) * s.pixels, 0) / pixels : 1;
    if (cloud > MAX_CLOUD_SHARE) continue;

    // The plot's moisture counts only the green sides, so sand doesn't pull it down.
    const green = stats.filter((s) => s.ndmi != null && s.ndvi != null && s.ndvi >= SPARSE_NDVI && s.pixels >= MIN_PIXELS);
    const greenPixels = green.reduce((sum, s) => sum + s.pixels, 0);
    const plotNdmi = greenPixels ? green.reduce((sum, s) => sum + (s.ndmi as number) * s.pixels, 0) / greenPixels : null;

    return {
      scene,
      sceneDate: scene.date,
      plotNdmi,
      sides: sides.map((side, i) => ({
        ...side,
        ndmi: stats[i].ndmi,
        ndvi: stats[i].ndvi,
        pixels: stats[i].pixels,
        ...adviceFor(stats[i].ndmi, stats[i].ndvi, stats[i].pixels, plotNdmi),
      })),
    };
  }
  throw new PlanError(failed && scenes.length ? "failed" : "cloudy");
}

const inside = (point: [number, number], ring: Point[]) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > point[1] !== yj > point[1] && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

export type SectionAmount = {
  side: Side;
  /** Share of the plot's palms in this section (by area when the palms aren't counted). */
  share: number;
  /** Litres a day the section gets now, from what the owner told us. */
  now: number | null;
  /** Litres a day it should get: its share of today's need, moved up or down by how dry it looks. */
  next: number | null;
};

/** Round to what a farmer can set: whole litres under 1,000, tens above. */
export const roundLitres = (litres: number) => (Math.abs(litres) >= 1000 ? Math.round(litres / 10) * 10 : Math.round(litres));

/**
 * Splits the plot's water between its sections. Each section's share follows
 * the palms counted in it, or its area. `nowTotal` is what the whole plot gets
 * a day now; `needTotal` what its palms need today, from the weather.
 */
export function sectionAmounts(
  sides: SideReading[],
  { palms, nowTotal, needTotal }: { palms: Array<[number, number]> | null; nowTotal: number | null; needTotal: number | null },
): SectionAmount[] {
  const counts = palms?.length ? sides.map((s) => palms.filter((p) => inside(p, s.shape.coordinates[0] as Point[])).length) : null;
  const weights = counts && counts.some((n) => n > 0) ? counts : sides.map((s) => ringArea((s.shape.coordinates[0] as Point[]).slice(0, -1)));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return sides.map((s, i) => {
    const share = weights[i] / sum;
    return {
      side: s.side,
      share,
      now: nowTotal == null ? null : roundLitres(nowTotal * share),
      next: needTotal == null ? null : roundLitres(needTotal * share * (1 + s.change / 100)),
    };
  });
}
