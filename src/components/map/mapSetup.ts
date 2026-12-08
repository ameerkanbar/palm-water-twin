import {
  GeolocateControl,
  MapLibreMap,
  Marker,
  NavigationControl,
  ScaleControl,
  getVersion,
  setWorkerUrl,
  type LngLatBoundsLike,
} from "maplibre-gl";
import { moistureColours } from "@/lib/farms";
import { closeup, imagery } from "@/lib/imagery";
import type { MapPlot, Polygon } from "@/lib/types";
import { plotColours } from "../ui";

// Copied into /public by scripts/copy-maplibre-worker.mjs.
setWorkerUrl(`/maplibre-gl-worker.mjs?v=${getVersion()}`);

// The Liwa crescent, around Mezaira'a.
export const LIWA_CENTER: [number, number] = [53.78, 23.12];

export type Background = "closeup" | "sentinel";

// Al Dhafra's inland farming belt: Ghayathi, Madinat Zayed and Liwa.
export const AL_DHAFRA_BOUNDS: LngLatBoundsLike = [[52.4, 22.6], [55.0, 23.95]];

export function createSatelliteMap(container: HTMLElement, background: Background = "closeup") {
  const map = new MapLibreMap({
    container,
    style: {
      version: 8,
      sources: {
        imagery: {
          type: "raster",
          tiles: [imagery.tileUrl],
          tileSize: 256,
          maxzoom: imagery.maxZoom,
          attribution: imagery.attribution,
        },
        closeup: {
          type: "raster",
          tiles: [closeup.tileUrl],
          tileSize: 256,
          maxzoom: closeup.maxZoom,
          attribution: closeup.attribution,
        },
      },
      layers: [
        { id: "base-sentinel", type: "raster", source: "imagery", layout: { visibility: background === "sentinel" ? "visible" : "none" } },
        { id: "base-closeup", type: "raster", source: "closeup", layout: { visibility: background === "closeup" ? "visible" : "none" } },
      ],
    },
    center: LIWA_CENTER,
    zoom: 12.5,
    maxZoom: 19,
    attributionControl: { compact: true },
  });
  map.addControl(new NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new GeolocateControl({ positionOptions: { enableHighAccuracy: true } }), "top-right");
  map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
  return map;
}

export function setBackground(map: MapLibreMap, background: Background) {
  map.setLayoutProperty("base-sentinel", "visibility", background === "sentinel" ? "visible" : "none");
  map.setLayoutProperty("base-closeup", "visibility", background === "closeup" ? "visible" : "none");
}

/** The live Sentinel-2 layer sits on the background, under farms and plots. */
export function setOverlay(map: MapLibreMap, tiles: string | null) {
  if (map.getLayer("overlay")) map.removeLayer("overlay");
  if (map.getSource("overlay")) map.removeSource("overlay");
  if (!tiles) return;
  map.addSource("overlay", {
    type: "raster",
    tiles: [tiles],
    tileSize: 256,
    // Below zoom 9 one tile would need dozens of images; above 14 the 10 m pixels just grow.
    minzoom: 9,
    maxzoom: 14,
    attribution: "Contains modified Copernicus Sentinel data, via Microsoft Planetary Computer",
  });
  const above = map.getStyle().layers.find((layer) => !layer.id.startsWith("base-"))?.id;
  map.addLayer({ id: "overlay", type: "raster", source: "overlay", paint: { "raster-opacity": 0.78 } }, above);
}

const moistureColour = [
  "case",
  ["<", ["coalesce", ["get", "drierThan"], 50], 25], moistureColours.drier,
  [">", ["coalesce", ["get", "drierThan"], 50], 75], moistureColours.wetter,
  moistureColours.usual,
] as const;

/** Green areas seen from space, coloured by how dry they are next to the area's other farms. */
export function addFarmLayers(map: MapLibreMap) {
  map.addSource("farms", { type: "geojson", data: { type: "FeatureCollection", features: [] }, promoteId: "id" });
  map.addLayer({ id: "farms-fill", type: "fill", source: "farms", paint: { "fill-color": moistureColour as never, "fill-opacity": 0.28 } });
  map.addLayer({ id: "farms-line", type: "line", source: "farms", paint: { "line-color": moistureColour as never, "line-width": 1.2 } });
  map.addLayer({
    id: "farms-selected",
    type: "line",
    source: "farms",
    filter: ["==", ["get", "id"], ""],
    paint: { "line-color": "#ffffff", "line-width": 3 },
  });
}

/** One ring on each counted palm crown. */
export function addPalmLayer(map: MapLibreMap) {
  map.addSource("palms", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  map.addLayer({
    id: "palms-ring",
    type: "circle",
    source: "palms",
    paint: {
      "circle-radius": ["interpolate", ["exponential", 2], ["zoom"], 14, 0.8, 18, 6, 19, 12],
      "circle-color": "rgba(0,0,0,0)",
      "circle-stroke-color": "#ffd23f",
      "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 14, 0.6, 18, 1.6],
    },
  });
}

/** While palms are ringed, plot colours fade so the crowns under them show. */
export function fadePlots(map: MapLibreMap, source: string, fade: boolean) {
  map.setPaintProperty(`${source}-fill`, "fill-opacity", fade ? 0.1 : (PLOT_FILL_OPACITY as never));
}

export function palmFeatures(palms: Array<[number, number]> | null) {
  return {
    type: "FeatureCollection" as const,
    features: (palms ?? []).map((coordinates) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates }, properties: {} })),
  };
}

/** Area-weighted middle of a polygon's outer ring, for its number label. */
export function centroid(polygon: Polygon): [number, number] {
  const ring = polygon.coordinates[0];
  let area = 0;
  let x = 0;
  let y = 0;
  for (let i = 0; i < ring.length - 1; i++) {
    const [x0, y0] = ring[i];
    const [x1, y1] = ring[i + 1];
    const cross = x0 * y1 - x1 * y0;
    area += cross;
    x += (x0 + x1) * cross;
    y += (y0 + y1) * cross;
  }
  if (Math.abs(area) < 1e-12) return [ring[0][0], ring[0][1]];
  return [x / (3 * area), y / (3 * area)];
}

export function boundsOf(polygons: Polygon[]): LngLatBoundsLike | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const polygon of polygons) {
    for (const [lon, lat] of polygon.coordinates[0]) {
      west = Math.min(west, lon);
      east = Math.max(east, lon);
      south = Math.min(south, lat);
      north = Math.max(north, lat);
    }
  }
  return Number.isFinite(west) ? [[west, south], [east, north]] : null;
}

export function plotFeatures(plots: MapPlot[], mine: ReadonlySet<string>) {
  return {
    type: "FeatureCollection" as const,
    features: plots.map((plot) => ({
      type: "Feature" as const,
      geometry: plot.geojson,
      properties: { id: plot.id, number: plot.number, status: plot.status, mine: mine.has(plot.id) },
    })),
  };
}

const PLOT_FILL_OPACITY = ["match", ["get", "status"], "pending", 0.6, "taken", 0.78, 0.14] as const;

/** Fill, outline, "mine" and "selected" layers for a plots source. */
export function addPlotLayers(map: MapLibreMap, source: string) {
  map.addLayer({
    id: `${source}-fill`,
    type: "fill",
    source,
    paint: {
      "fill-color": ["match", ["get", "status"], "pending", plotColours.pending, "taken", plotColours.taken, plotColours.available],
      "fill-opacity": PLOT_FILL_OPACITY as never,
    },
  });
  map.addLayer({
    id: `${source}-line`,
    type: "line",
    source,
    paint: {
      "line-color": ["match", ["get", "status"], "pending", "#fde047", "taken", "#e5e7eb", "#ffffff"],
      "line-width": 1.5,
    },
  });
  map.addLayer({
    id: `${source}-mine`,
    type: "line",
    source,
    filter: ["==", ["get", "mine"], true],
    paint: { "line-color": "#0369a1", "line-width": 2.5, "line-dasharray": [2, 1] },
  });
  map.addLayer({
    id: `${source}-selected`,
    type: "line",
    source,
    filter: ["==", ["get", "id"], ""],
    paint: { "line-color": "#0284c7", "line-width": 4 },
  });
}

/** Plot numbers as small HTML labels that let clicks through to the map. */
export function numberMarkers(map: MapLibreMap, plots: MapPlot[]) {
  const markers = plots.map((plot) => {
    const element = document.createElement("div");
    element.className = "plot-number";
    element.textContent = String(plot.number);
    return new Marker({ element }).setLngLat(centroid(plot.geojson)).addTo(map);
  });
  const toggle = () => {
    const show = map.getZoom() >= 13.5;
    for (const marker of markers) marker.getElement().style.visibility = show ? "visible" : "hidden";
  };
  toggle();
  map.on("zoom", toggle);
  return () => {
    map.off("zoom", toggle);
    for (const marker of markers) marker.remove();
  };
}
