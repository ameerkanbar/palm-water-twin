import { closeup } from "./imagery";
import { findPalms } from "./palmCount";
import type { Polygon } from "./types";

export type PalmCount = {
  /** Crown centres as [longitude, latitude]. */
  palms: Array<[number, number]>;
  /** Area counted, in square metres. */
  areaM2: number;
};

export class CountError extends Error {
  constructor(public reason: "too_big" | "failed") {
    super(reason);
  }
}

const TILE = 256;
const CHUNK = 1024; // pixels counted per step
const MARGIN = 16; // the blur and the crown spacing reach ~15 px
const MAX_TILES = 400; // ~7.8 km2 at zoom 18, so one tap can't fetch a whole region

const worldSize = (zoom: number) => TILE * 2 ** zoom;
const toPixel = ([lon, lat]: number[], zoom: number): [number, number] => {
  const r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * worldSize(zoom), ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * worldSize(zoom)];
};
const toLonLat = (x: number, y: number, zoom: number): [number, number] => [
  +((x / worldSize(zoom)) * 360 - 180).toFixed(6),
  +((Math.atan(Math.sinh(Math.PI - (2 * Math.PI * y) / worldSize(zoom))) * 180) / Math.PI).toFixed(6),
];

/**
 * Counts palm crowns inside a polygon on the close-up imagery, in the browser.
 * The image is read in steps of 1024 px with a margin, so a big farm doesn't
 * hold the page, and each crown is kept by the step whose core holds it.
 */
export async function countPalms(
  polygon: Polygon,
  { onProgress, signal }: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<PalmCount> {
  const zoom = closeup.countZoom;
  const rings = polygon.coordinates.map((ring) => ring.map((point) => toPixel(point, zoom)));
  const xs = rings[0].map((p) => p[0]);
  const ys = rings[0].map((p) => p[1]);
  const left = Math.floor(Math.min(...xs));
  const top = Math.floor(Math.min(...ys));
  const right = Math.ceil(Math.max(...xs));
  const bottom = Math.ceil(Math.max(...ys));
  const tileCount =
    (Math.floor((right + MARGIN) / TILE) - Math.floor((left - MARGIN) / TILE) + 1) *
    (Math.floor((bottom + MARGIN) / TILE) - Math.floor((top - MARGIN) / TILE) + 1);
  if (tileCount > MAX_TILES) throw new CountError("too_big");

  const tiles = new Map<string, Promise<ImageBitmap | null>>();
  const tile = (x: number, y: number) => {
    const key = `${x},${y}`;
    if (!tiles.has(key)) {
      const url = closeup.tileUrl.replace("{z}", String(zoom)).replace("{x}", String(x)).replace("{y}", String(y));
      tiles.set(
        key,
        fetch(url, { signal, mode: "cors" })
          .then((response) => (response.ok ? response.blob() : null))
          .then((blob) => (blob ? createImageBitmap(blob) : null)),
      );
    }
    return tiles.get(key)!;
  };

  const steps: Array<[number, number]> = [];
  for (let y = top; y < bottom; y += CHUNK) for (let x = left; x < right; x += CHUNK) steps.push([x, y]);

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const maskCanvas = document.createElement("canvas");
  const maskContext = maskCanvas.getContext("2d", { willReadFrequently: true });
  if (!context || !maskContext) throw new CountError("failed");

  const palms: Array<[number, number]> = [];
  let insidePixels = 0;
  try {
    for (const [index, [coreX, coreY]] of steps.entries()) {
      const coreW = Math.min(CHUNK, right - coreX);
      const coreH = Math.min(CHUNK, bottom - coreY);
      const x0 = coreX - MARGIN;
      const y0 = coreY - MARGIN;
      const width = coreW + MARGIN * 2;
      const height = coreH + MARGIN * 2;
      canvas.width = maskCanvas.width = width;
      canvas.height = maskCanvas.height = height;

      // Light sand where a tile is missing, so a gap never reads as a dark crown.
      context.fillStyle = "#d6c4a0";
      context.fillRect(0, 0, width, height);
      const jobs: Array<Promise<void>> = [];
      for (let ty = Math.floor(y0 / TILE); ty <= Math.floor((y0 + height - 1) / TILE); ty++) {
        for (let tx = Math.floor(x0 / TILE); tx <= Math.floor((x0 + width - 1) / TILE); tx++) {
          jobs.push(tile(tx, ty).then((bitmap) => {
            if (bitmap) context.drawImage(bitmap, tx * TILE - x0, ty * TILE - y0);
          }));
        }
      }
      await Promise.all(jobs);

      maskContext.clearRect(0, 0, width, height);
      maskContext.beginPath();
      for (const ring of rings) {
        ring.forEach(([x, y], i) => (i ? maskContext.lineTo(x - x0, y - y0) : maskContext.moveTo(x - x0, y - y0)));
        maskContext.closePath();
      }
      maskContext.fillStyle = "#000";
      maskContext.fill("evenodd");
      const maskData = maskContext.getImageData(0, 0, width, height).data;
      const inside = new Uint8Array(width * height);
      for (let i = 0; i < inside.length; i++) {
        inside[i] = maskData[i * 4 + 3] > 127 ? 1 : 0;
        const x = i % width;
        const y = (i - x) / width;
        if (inside[i] && x >= MARGIN && y >= MARGIN && x < MARGIN + coreW && y < MARGIN + coreH) insidePixels++;
      }

      const rgba = context.getImageData(0, 0, width, height).data;
      for (const [x, y] of findPalms(rgba, width, height, inside)) {
        if (x < MARGIN || y < MARGIN || x >= MARGIN + coreW || y >= MARGIN + coreH) continue;
        palms.push(toLonLat(x0 + x + 0.5, y0 + y + 0.5, zoom));
      }
      onProgress?.(index + 1, steps.length);
      // Let the page paint between steps.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } catch (error) {
    if (error instanceof CountError || (error instanceof DOMException && error.name === "AbortError")) throw error;
    throw new CountError("failed");
  } finally {
    for (const pending of tiles.values()) pending.then((bitmap) => bitmap?.close()).catch(() => {});
  }

  const [, lat] = toLonLat(0, (top + bottom) / 2, zoom);
  const metresPerPixel = (40075016.686 * Math.cos((lat * Math.PI) / 180)) / worldSize(zoom);
  return { palms, areaM2: insidePixels * metresPerPixel ** 2 };
}
