// Outlines every green area (farms, palm groves, parks) in Al Dhafra's inland
// farming belt from the newest clear Sentinel-2 images, with its mean
// greenness (NDVI) and moisture (NDMI). Writes public/data/al-dhafra-farms.json.
//
//   node scripts/farms-from-space.mjs [days]
//
// Images come from Microsoft Planetary Computer as map tiles of one mosaic:
// for each spot, the newest image of the last `days` days (default 20) with
// under 5% cloud. Pixels are ~17.6 m (map zoom 13). Needs no API key.
import { mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";
import { labelAreas, outerRing, simplifyRing } from "./lib/farm-outlines.mjs";

const DATA_API = "https://planetarycomputer.microsoft.com/api/data/v1";
// Liwa, Madinat Zayed and Ghayathi. The coast is left out: mangroves read green too.
const AREA = { west: 52.4, south: 22.6, east: 55.0, north: 23.95 };
const SCREEN_ZOOM = 11;
const ZOOM = 13;
// L2A reflectance carries a +1000 offset since processing baseline 04.00, and every recent image has it.
const NDVI = { expression: "(B08-B04)/(B08+B04-2000)", min: -0.1, max: 0.7 };
const NDMI = { expression: "(B8A-B11)/(B8A+B11-2000)", min: -0.3, max: 0.3 };
const GREEN = 0.2; // NDVI at or above this is green: palms and fodder, not sand.
const SCREEN_GREEN = 0.12; // looser at zoom 11, where a small farm blurs into the sand
const MIN_HECTARES = 1;
const OUT = new URL("../public/data/al-dhafra-farms.json", import.meta.url);

const days = Number(process.argv[2] ?? 20);
const today = new Date();
const from = new Date(today.getTime() - days * 86400000);
const isoDay = (d) => d.toISOString().slice(0, 10);

async function request(url, init, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(url, init);
    if (response.ok) return response;
    if (attempt >= tries || (response.status < 500 && response.status !== 429)) {
      throw new Error(`${response.status} for ${url.slice(0, 120)}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
  }
}

async function registerMosaic() {
  const ring = [[AREA.west, AREA.south], [AREA.east, AREA.south], [AREA.east, AREA.north], [AREA.west, AREA.north], [AREA.west, AREA.south]];
  const body = {
    collections: ["sentinel-2-l2a"],
    "filter-lang": "cql2-json",
    filter: {
      op: "and",
      args: [
        { op: "s_intersects", args: [{ property: "geometry" }, { type: "Polygon", coordinates: [ring] }] },
        { op: "t_intersects", args: [{ property: "datetime" }, { interval: [`${isoDay(from)}T00:00:00Z`, `${isoDay(today)}T23:59:59Z`] }] },
        { op: "<", args: [{ property: "eo:cloud_cover" }, 5] },
      ],
    },
    sortby: [{ field: "datetime", direction: "desc" }],
  };
  const response = await request(`${DATA_API}/mosaic/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()).searchid;
}

const tileX = (lon, z) => Math.floor(((lon + 180) / 360) * 2 ** z);
const tileY = (lat, z) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * 2 ** z);
};
const lonOf = (gx, z) => (gx / (256 * 2 ** z)) * 360 - 180;
const latOf = (gy, z) => (Math.atan(Math.sinh(Math.PI - (2 * Math.PI * gy) / (256 * 2 ** z))) * 180) / Math.PI;

/** One index as a 256x256 grid of values (NaN where the mosaic has no image). */
async function indexTile(mosaic, index, z, x, y) {
  const params = new URLSearchParams({
    collection: "sentinel-2-l2a",
    expression: index.expression,
    asset_as_band: "true",
    rescale: `${index.min},${index.max}`,
  });
  const response = await request(`${DATA_API}/mosaic/${mosaic}/tiles/WebMercatorQuad/${z}/${x}/${y}@1x.png?${params}`);
  const { data, info } = await sharp(Buffer.from(await response.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
  const values = new Float32Array(256 * 256);
  for (let i = 0; i < values.length; i++) {
    const alpha = info.channels === 2 || info.channels === 4 ? data[i * info.channels + info.channels - 1] : 255;
    values[i] = alpha ? index.min + (data[i * info.channels] / 255) * (index.max - index.min) : Number.NaN;
  }
  return values;
}

async function pool(items, size, work) {
  let next = 0;
  let done = 0;
  const run = async () => {
    while (next < items.length) {
      const item = items[next++];
      await work(item);
      if (++done % 50 === 0) process.stdout.write(`  ${done}/${items.length}\n`);
    }
  };
  await Promise.all(Array.from({ length: size }, run));
}

const mosaic = await registerMosaic();
console.log(`Mosaic ${mosaic}: newest clear images from ${isoDay(from)} to ${isoDay(today)}`);

// 1. Screen at zoom 11 for zoom-13 tiles that hold anything green.
const screen = [];
for (let y = tileY(AREA.north, SCREEN_ZOOM); y <= tileY(AREA.south, SCREEN_ZOOM); y++) {
  for (let x = tileX(AREA.west, SCREEN_ZOOM); x <= tileX(AREA.east, SCREEN_ZOOM); x++) screen.push([x, y]);
}
const scale = 2 ** (ZOOM - SCREEN_ZOOM);
const step = 256 / scale;
const wanted = new Set();
console.log(`Screening ${screen.length} tiles at zoom ${SCREEN_ZOOM}`);
await pool(screen, 8, async ([sx, sy]) => {
  const values = await indexTile(mosaic, NDVI, SCREEN_ZOOM, sx, sy);
  for (let cy = 0; cy < scale; cy++) {
    for (let cx = 0; cx < scale; cx++) {
      let green = 0;
      for (let py = cy * step; py < (cy + 1) * step; py++) {
        for (let px = cx * step; px < (cx + 1) * step; px++) if (values[py * 256 + px] >= SCREEN_GREEN) green++;
      }
      if (!green) continue;
      // Take the neighbours too, so a farm on a tile edge is whole.
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) wanted.add(`${sx * scale + cx + dx},${sy * scale + cy + dy}`);
    }
  }
});

// 2. Read greenness and moisture for those tiles at zoom 13.
const tiles = [...wanted].map((k) => k.split(",").map(Number));
console.log(`Reading ${tiles.length} tiles at zoom ${ZOOM}, two indices each`);
const ndviTiles = new Map();
const ndmiTiles = new Map();
await pool(tiles, 8, async ([x, y]) => {
  ndviTiles.set(`${x},${y}`, await indexTile(mosaic, NDVI, ZOOM, x, y));
  ndmiTiles.set(`${x},${y}`, await indexTile(mosaic, NDMI, ZOOM, x, y));
});

// 3. Tiles that touch form a group; each group gets one grid, labelled for green areas.
const groups = [];
const seen = new Set();
for (const [x, y] of tiles) {
  if (seen.has(`${x},${y}`)) continue;
  const group = [];
  const stack = [[x, y]];
  seen.add(`${x},${y}`);
  while (stack.length) {
    const [cx, cy] = stack.pop();
    group.push([cx, cy]);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const k = `${cx + dx},${cy + dy}`;
        if (!seen.has(k) && wanted.has(k)) {
          seen.add(k);
          stack.push([cx + dx, cy + dy]);
        }
      }
    }
  }
  groups.push(group);
}
console.log(`${groups.length} groups of tiles`);

const metresPerPixel = (lat) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** ZOOM;
const features = [];
for (const group of groups) {
  const tx0 = Math.min(...group.map((t) => t[0]));
  const ty0 = Math.min(...group.map((t) => t[1]));
  const width = (Math.max(...group.map((t) => t[0])) - tx0 + 1) * 256;
  const height = (Math.max(...group.map((t) => t[1])) - ty0 + 1) * 256;
  const ndvi = new Float32Array(width * height).fill(Number.NaN);
  const ndmi = new Float32Array(width * height).fill(Number.NaN);
  for (const [x, y] of group) {
    const a = ndviTiles.get(`${x},${y}`);
    const b = ndmiTiles.get(`${x},${y}`);
    const left = (x - tx0) * 256;
    const top = (y - ty0) * 256;
    for (let row = 0; row < 256; row++) {
      ndvi.set(a.subarray(row * 256, row * 256 + 256), (top + row) * width + left);
      ndmi.set(b.subarray(row * 256, row * 256 + 256), (top + row) * width + left);
    }
  }
  const { labels, areas } = labelAreas(width, height, (i) => ndvi[i] >= GREEN);

  // 4. Measure each area and draw its outline.
  for (const area of areas.slice(1)) {
    const midLat = latOf(ty0 * 256 + (area.y0 + area.y1 + 1) / 2, ZOOM);
    const hectares = (area.count * metresPerPixel(midLat) ** 2) / 10000;
    if (hectares < MIN_HECTARES) continue;
    let sumNdvi = 0;
    let sumNdmi = 0;
    let moistPixels = 0;
    let sumX = 0;
    let sumY = 0;
    for (let y = area.y0; y <= area.y1; y++) {
      for (let x = area.x0; x <= area.x1; x++) {
        const i = y * width + x;
        if (labels[i] !== area.id) continue;
        sumNdvi += ndvi[i];
        sumX += x + 0.5;
        sumY += y + 0.5;
        if (!Number.isNaN(ndmi[i])) {
          sumNdmi += ndmi[i];
          moistPixels++;
        }
      }
    }
    // One pixel of tolerance and 4 decimals (11 m): the pixels are 17.6 m, and the file stays small for phones.
    const ring = simplifyRing(outerRing(labels, width, height, area), 1);
    const toLonLat = ([x, y]) => [+lonOf(tx0 * 256 + x, ZOOM).toFixed(4), +latOf(ty0 * 256 + y, ZOOM).toFixed(4)];
    features.push({
      type: "Feature",
      // Pixel rings run clockwise on the map; GeoJSON wants outer rings anticlockwise.
      geometry: { type: "Polygon", coordinates: [ring.map(toLonLat).reverse()] },
      properties: {
        ha: +hectares.toFixed(1),
        ndvi: +(sumNdvi / area.count).toFixed(3),
        ndmi: moistPixels ? +(sumNdmi / moistPixels).toFixed(3) : null,
        lon: +lonOf(tx0 * 256 + sumX / area.count, ZOOM).toFixed(5),
        lat: +latOf(ty0 * 256 + sumY / area.count, ZOOM).toFixed(5),
      },
    });
  }
}

// 5. Keep areas whose middle is in the belt (edge tiles reach the coast), and drop
// moisture stuck at the bottom of the scale: very green yet very dry is not a farm
// (on 8 Dec 2026 such spots sat on the coast west of Ruwais).
const inBelt = ({ lon, lat }) => lon >= AREA.west && lon <= AREA.east && lat >= AREA.south && lat <= AREA.north;
const plausible = ({ ndmi }) => ndmi === null || ndmi > NDMI.min + 0.01;
const kept = features.filter((feature) => inBelt(feature.properties) && plausible(feature.properties));
console.log(`${features.length - kept.length} areas left out: outside the belt or implausible moisture`);
features.length = 0;
features.push(...kept);

// 6. Number them west to east, and rank moisture: the share of farms that are drier.
features.sort((a, b) => a.properties.lon - b.properties.lon);
const byMoisture = features.filter((f) => f.properties.ndmi !== null).sort((a, b) => a.properties.ndmi - b.properties.ndmi);
byMoisture.forEach((feature, rank) => {
  feature.properties.drierThan = Math.round((rank / Math.max(1, byMoisture.length - 1)) * 100);
});
features.forEach((feature, n) => {
  feature.properties.id = `F${String(n + 1).padStart(4, "0")}`;
});

const collection = {
  type: "FeatureCollection",
  meta: {
    generated: isoDay(today),
    imagesFrom: isoDay(from),
    imagesTo: isoDay(today),
    source: "Copernicus Sentinel-2 L2A via Microsoft Planetary Computer: newest image under 5% cloud per spot",
    attribution: `Contains modified Copernicus Sentinel data ${today.getUTCFullYear()}`,
    pixelMetres: +metresPerPixel(23.2).toFixed(1),
    greenNdvi: GREEN,
    minHectares: MIN_HECTARES,
    count: features.length,
  },
  features,
};
await mkdir(new URL("../public/data/", import.meta.url), { recursive: true });
await writeFile(OUT, JSON.stringify(collection));
const totalHa = features.reduce((sum, f) => sum + f.properties.ha, 0);
console.log(`${features.length} green areas, ${Math.round(totalHa)} ha in all, written to public/data/al-dhafra-farms.json`);
