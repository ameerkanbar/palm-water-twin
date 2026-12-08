/**
 * Live Sentinel-2 map layers for all of Al Dhafra, from Microsoft Planetary
 * Computer: for each spot, the newest image of the last 20 days with under 5%
 * cloud. No API key is needed. Contains modified Copernicus Sentinel data.
 */

const DATA_API = "https://planetarycomputer.microsoft.com/api/data/v1";
const DAYS = 20;
// Al Dhafra, from Ghayathi to Liwa's eastern end.
const AREA = [[51.5, 22.5], [55.2, 22.5], [55.2, 24.4], [51.5, 24.4], [51.5, 22.5]];

export type Overlay = "none" | "ndvi" | "ndmi";

// Since processing baseline 04.00 every L2A band carries a +1000 offset, and all recent images have it.
const LAYERS = {
  ndvi: { expression: "(B08-B04)/(B08+B04-2000)", rescale: "0,0.6", colormap: "rdylgn" },
  ndmi: { expression: "(B8A-B11)/(B8A+B11-2000)", rescale: "-0.15,0.2", colormap: "brbg" },
} as const;

export type Mosaic = { id: string; from: string; to: string };

const day = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

let pending: Promise<Mosaic> | null = null;

/** Registers (once per page load) the search behind the mosaic, and returns its id and dates. */
export function latestMosaic(): Promise<Mosaic> {
  if (!pending) {
    const to = new Date();
    const from = new Date(to.getTime() - DAYS * 86400000);
    pending = fetch(`${DATA_API}/mosaic/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        collections: ["sentinel-2-l2a"],
        "filter-lang": "cql2-json",
        filter: {
          op: "and",
          args: [
            { op: "s_intersects", args: [{ property: "geometry" }, { type: "Polygon", coordinates: [AREA] }] },
            { op: "t_intersects", args: [{ property: "datetime" }, { interval: [`${day(from)}T00:00:00Z`, `${day(to)}T23:59:59Z`] }] },
            { op: "<", args: [{ property: "eo:cloud_cover" }, 5] },
          ],
        },
        sortby: [{ field: "datetime", direction: "desc" }],
      }),
    })
      .then((response) => {
        if (!response.ok) throw new Error(`mosaic ${response.status}`);
        return response.json();
      })
      .then((body: { searchid: string }) => ({ id: body.searchid, from: day(from), to: day(to) }))
      .catch((error) => {
        pending = null; // try again next time
        throw error;
      });
  }
  return pending;
}

export function overlayTiles(mosaic: Mosaic, overlay: Exclude<Overlay, "none">): string {
  const layer = LAYERS[overlay];
  const params = new URLSearchParams({
    collection: "sentinel-2-l2a",
    asset_as_band: "true",
    expression: layer.expression,
    rescale: layer.rescale,
    colormap_name: layer.colormap,
  });
  return `${DATA_API}/mosaic/${mosaic.id}/tiles/WebMercatorQuad/{z}/{x}/{y}@1x.png?${params}`;
}
