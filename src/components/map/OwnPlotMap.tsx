"use client";

import { useEffect, useRef, useState } from "react";
import { Marker, type GeoJSONSource, type LngLatBoundsLike, type MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { Polygon } from "@/lib/types";
import { ADVICE_COLOURS, type Advice } from "@/lib/waterZones";
import { addPalmLayer, boundsOf, centroid, createSatelliteMap, palmFeatures, setOverlay } from "./mapSetup";

export type MapSide = { shape: Polygon; advice: Advice; label: string };

export type OwnPlotMapProps = {
  plot: Polygon;
  /** Counted palm crowns to ring, as [longitude, latitude]. */
  palms: Array<[number, number]> | null;
  /** Palm rings are hidden until the owner asks for them. */
  showPalms: boolean;
  /** Tile address of the live Sentinel-2 layer, or null for none. */
  overlayTiles: string | null;
  /** Sides of the plot coloured by the watering plan, or null for none. */
  sides: MapSide[] | null;
  label: string;
};

/** Signed area of a ring in degrees; positive when it runs anticlockwise. */
function signedArea(ring: number[][]) {
  let sum = 0;
  for (let i = 0; i < ring.length - 1; i++) sum += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return sum / 2;
}

/** The whole world with the plot cut out, to darken everything around it. */
function maskAround(plot: Polygon) {
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  const ring = plot.coordinates[0];
  // A hole runs the other way round from its outer ring.
  const hole = signedArea(ring) > 0 ? [...ring].reverse() : ring;
  return { type: "Feature" as const, properties: {}, geometry: { type: "Polygon" as const, coordinates: [world, hole] } };
}

/** Bounds of the plot grown by `factor` of its size on every side. */
function grow(bounds: LngLatBoundsLike, factor: number): LngLatBoundsLike {
  const [[west, south], [east, north]] = bounds as [[number, number], [number, number]];
  const dx = (east - west) * factor;
  const dy = (north - south) * factor;
  return [[west - dx, south - dy], [east + dx, north + dy]];
}

/**
 * One plot alone on the close-up image: everything outside it is dimmed and
 * the map stays on it, so its owner sees only their own land and its palms.
 */
export default function OwnPlotMap({ plot, palms, showPalms, overlayTiles, sides, label }: OwnPlotMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    if (!containerRef.current) return;
    const map = createSatelliteMap(containerRef.current, "closeup");
    mapRef.current = map;
    map.on("load", () => setLoads((n) => n + 1));
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // The plot, its mask and the bounds follow the plot shown.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads) return;
    const bounds = boundsOf([plot]);
    const mask = maskAround(plot);
    const outline = { type: "Feature" as const, properties: {}, geometry: plot };
    if (map.getSource("mask")) {
      (map.getSource("mask") as GeoJSONSource).setData(mask);
      (map.getSource("own-plot") as GeoJSONSource).setData(outline);
    } else {
      map.addSource("mask", { type: "geojson", data: mask });
      map.addLayer({ id: "mask-fill", type: "fill", source: "mask", paint: { "fill-color": "#1c1917", "fill-opacity": 0.82 } });
      map.addSource("sides", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "sides-fill", type: "fill", source: "sides", paint: { "fill-color": ["get", "colour"], "fill-opacity": 0.45 } });
      map.addLayer({ id: "sides-line", type: "line", source: "sides", paint: { "line-color": "#ffffff", "line-width": 1, "line-opacity": 0.8 } });
      map.addSource("own-plot", { type: "geojson", data: outline });
      map.addLayer({ id: "own-plot-line", type: "line", source: "own-plot", paint: { "line-color": "#ffffff", "line-width": 3 } });
      addPalmLayer(map);
    }
    if (bounds) {
      map.setMaxBounds(null);
      map.fitBounds(bounds, { padding: 32, maxZoom: 18.5, animate: false });
      map.setMinZoom(Math.max(0, map.getZoom() - 1.5));
      map.setMaxBounds(grow(bounds, 1.5));
    }
  }, [plot, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads) return;
    (map.getSource("palms") as GeoJSONSource | undefined)?.setData(palmFeatures(palms));
    if (map.getLayer("palms-ring")) map.setLayoutProperty("palms-ring", "visibility", showPalms ? "visible" : "none");
  }, [palms, showPalms, loads]);

  // The reading sits under the mask, so it shows inside the plot only.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads || !map.getLayer("mask-fill")) return;
    setOverlay(map, overlayTiles);
  }, [overlayTiles, loads, plot]);

  // The plan's sides, each with its change written on it.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads || !map.getSource("sides")) return;
    (map.getSource("sides") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: (sides ?? []).map((side) => ({ type: "Feature", properties: { colour: ADVICE_COLOURS[side.advice] }, geometry: side.shape })),
    });
    const markers = (sides ?? []).map((side) => {
      const element = document.createElement("div");
      element.className = "plot-number";
      element.textContent = side.label;
      return new Marker({ element }).setLngLat(centroid(side.shape)).addTo(map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [sides, loads, plot]);

  return <div ref={containerRef} role="region" aria-label={label} className="h-full w-full" />;
}
