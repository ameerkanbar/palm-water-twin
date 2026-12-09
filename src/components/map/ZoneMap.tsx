"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, LngLatBoundsLike, MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { MapPlot } from "@/lib/types";
import {
  addPalmLayer,
  addPlotLayers,
  boundsOf,
  createSatelliteMap,
  fadePlots,
  numberMarkers,
  palmFeatures,
  plotFeatures,
  setBackground,
  setOverlay,
  type Background,
} from "./mapSetup";

export type MapFocus = { bounds: LngLatBoundsLike; maxZoom: number };

const isReady = (map: MapLibreMap | null, loads: number): map is MapLibreMap => Boolean(map && loads && map.getSource("plots"));

export type ZoneMapProps = {
  plots: MapPlot[];
  /** Plots the signed-in user follows or has asked for. */
  mine: string[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Counted palm crowns to ring, as [longitude, latitude]. */
  palms: Array<[number, number]> | null;
  background: Background;
  /** Tile address of the live Sentinel-2 layer, or null for none. */
  overlayTiles: string | null;
  /** Bounds to bring into view; each new object moves the map once. */
  focus: MapFocus | null;
  label: string;
};

export default function ZoneMap(props: ZoneMapProps) {
  const { plots, mine, selectedId, palms, background, overlayTiles, focus, label } = props;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const callbacks = useRef({ onSelect: props.onSelect });
  const backgroundRef = useRef(background);
  const fittedRef = useRef(false);
  // Counts map loads. A page kept in the background keeps its state while
  // its map is rebuilt, so a true/false flag would go stale.
  const [loads, setLoads] = useState(0);

  useEffect(() => {
    callbacks.current = { onSelect: props.onSelect };
    backgroundRef.current = background;
  }, [props.onSelect, background]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = createSatelliteMap(container, backgroundRef.current);
    mapRef.current = map;
    fittedRef.current = false;
    map.once("load", () => {
      map.addSource("plots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      addPlotLayers(map, "plots");
      addPalmLayer(map);
      map.on("click", (event) => {
        // A tap on a plot selects it; a tap anywhere else clears the selection.
        const plot = map.queryRenderedFeatures(event.point, { layers: ["plots-fill"] })[0];
        callbacks.current.onSelect(plot ? String(plot.properties?.id) : null);
      });
      map.on("mouseenter", "plots-fill", () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", "plots-fill", () => (map.getCanvas().style.cursor = ""));
      setLoads((count) => count + 1);
    });
    return () => {
      mapRef.current = null;
      map.remove();
    };
  }, []);

  // Draw the plots, their numbers and the user's own plots.
  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads)) return;
    (map.getSource("plots") as GeoJSONSource).setData(plotFeatures(plots, new Set(mine)));
    if (!fittedRef.current && plots.length) {
      const bounds = boundsOf(plots.map((plot) => plot.geojson));
      if (bounds) map.fitBounds(bounds, { padding: 40, duration: 0, maxZoom: 16 });
      fittedRef.current = true;
    }
    return numberMarkers(map, plots);
  }, [plots, mine, loads]);

  // Outline the selected plot and bring it into view.
  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads)) return;
    map.setFilter("plots-selected", ["==", ["get", "id"], selectedId ?? ""]);
    const plot = plots.find((item) => item.id === selectedId);
    if (plot) {
      const bounds = boundsOf([plot.geojson]);
      const [lon, lat] = plot.geojson.coordinates[0][0];
      if (bounds && !map.getBounds().contains([lon, lat])) map.fitBounds(bounds, { padding: 80, maxZoom: 16 });
    }
  }, [selectedId, plots, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads)) return;
    (map.getSource("palms") as GeoJSONSource).setData(palmFeatures(palms));
    fadePlots(map, "plots", Boolean(palms?.length));
  }, [palms, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads)) return;
    setBackground(map, background);
  }, [background, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads)) return;
    setOverlay(map, overlayTiles);
  }, [overlayTiles, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!isReady(map, loads) || !focus) return;
    map.fitBounds(focus.bounds, { padding: 60, maxZoom: focus.maxZoom });
  }, [focus, loads]);

  return <div ref={containerRef} role="region" aria-label={label} className="h-full min-h-[320px] w-full" />;
}
