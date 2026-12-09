"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import useSWR from "swr";
import { TerraDraw, TerraDrawPolygonMode, ValidateNotSelfIntersecting } from "terra-draw";
import { TerraDrawMapLibreGLAdapter } from "terra-draw-maplibre-gl-adapter";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { latestMosaic, overlayTiles, type Overlay } from "@/lib/sentinel";
import type { MapPlot, Polygon } from "@/lib/types";
import { LayerControl, type OverlayStatus } from "../map/LayerControl";
import {
  addPlotLayers,
  boundsOf,
  createSatelliteMap,
  numberMarkers,
  plotFeatures,
  setBackground,
  setOverlay,
  type Background,
} from "../map/mapSetup";

export type PlotsEditorProps = {
  plots: MapPlot[];
  drawing: boolean;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Save a finished outline; resolves when the plot list is fresh again. */
  onDrawn: (shape: Polygon) => Promise<void>;
  /** Land drawn but not yet a plot, shown in blue and brought into view. */
  draft?: Polygon | null;
  label: string;
  lang: Locale;
  layers: Dictionary["layers"];
};

export default function PlotsEditor({ plots, drawing, selectedId, onSelect, onDrawn, draft = null, label, lang, layers }: PlotsEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const drawRef = useRef<TerraDraw | null>(null);
  const drawingRef = useRef(drawing);
  const draftRef = useRef(draft);
  const callbacks = useRef({ onSelect, onDrawn });
  const fittedRef = useRef(false);
  // Counts map loads. A page kept in the background keeps its state while
  // its map is rebuilt, so a true/false flag would go stale.
  const [loads, setLoads] = useState(0);
  // The close-up shows each palm, so plots can be drawn along the real fences.
  const [background, setBackgroundState] = useState<Background>("closeup");
  const [overlay, setOverlayState] = useState<Overlay>("none");
  const mosaic = useSWR(overlay !== "none" ? "sentinel-mosaic" : null, latestMosaic, { revalidateOnFocus: false, shouldRetryOnError: false });
  const tiles = overlay !== "none" && mosaic.data ? overlayTiles(mosaic.data, overlay) : null;
  const status: OverlayStatus =
    overlay === "none" ? { state: "idle" } : mosaic.data ? { state: "ready", from: mosaic.data.from, to: mosaic.data.to } : mosaic.error ? { state: "error" } : { state: "loading" };

  useEffect(() => {
    callbacks.current = { onSelect, onDrawn };
    drawingRef.current = drawing;
    draftRef.current = draft;
  }, [onSelect, onDrawn, drawing, draft]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = createSatelliteMap(container);
    mapRef.current = map;
    fittedRef.current = false;
    map.once("load", () => {
      map.addSource("plots", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      addPlotLayers(map, "plots");
      map.addSource("draft", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "draft-fill", type: "fill", source: "draft", paint: { "fill-color": "#38bdf8", "fill-opacity": 0.35 } });
      map.addLayer({ id: "draft-line", type: "line", source: "draft", paint: { "line-color": "#0284c7", "line-width": 2.5 } });
      map.on("click", (event) => {
        if (drawingRef.current) return;
        const hit = map.queryRenderedFeatures(event.point, { layers: ["plots-fill"] })[0];
        callbacks.current.onSelect(hit ? String(hit.properties?.id) : null);
      });

      const draw = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map }),
        modes: [
          new TerraDrawPolygonMode({
            validation: (feature, { updateType }) => {
              const type: string = updateType;
              return type === "provisional" ? { valid: true } : ValidateNotSelfIntersecting(feature);
            },
            styles: { fillColor: "#38bdf8", fillOpacity: 0.3, outlineColor: "#0284c7", outlineWidth: 2 },
          }),
        ],
      });
      draw.start();
      draw.on("finish", (id) => {
        const feature = draw.getSnapshot().find((item) => item.id === id);
        if (!feature || feature.geometry.type !== "Polygon") return;
        callbacks.current
          .onDrawn(feature.geometry as Polygon)
          .finally(() => draw.removeFeatures([id]));
      });
      drawRef.current = draw;
      setLoads((count) => count + 1);
    });
    return () => {
      drawRef.current?.stop();
      drawRef.current = null;
      mapRef.current = null;
      map.remove();
    };
  }, []);

  useEffect(() => {
    if (!loads || !mapRef.current?.getSource("plots")) return;
    drawRef.current?.setMode(drawing ? "polygon" : "static");
  }, [drawing, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads || !map.getSource("plots")) return;
    (map.getSource("plots") as GeoJSONSource).setData(plotFeatures(plots, new Set()));
    if (!fittedRef.current && plots.length && !draftRef.current) {
      const bounds = boundsOf(plots.map((plot) => plot.geojson));
      if (bounds) map.fitBounds(bounds, { padding: 40, duration: 0, maxZoom: 16 });
      fittedRef.current = true;
    }
    return numberMarkers(map, plots);
  }, [plots, loads]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loads || !map.getSource("draft")) return;
    (map.getSource("draft") as GeoJSONSource).setData(
      draft ? { type: "Feature", properties: {}, geometry: draft } : { type: "FeatureCollection", features: [] },
    );
    const bounds = draft ? boundsOf([draft]) : null;
    if (bounds) {
      map.fitBounds(bounds, { padding: 80, maxZoom: 17, duration: 0 });
      fittedRef.current = true;
    }
  }, [draft, loads]);

  useEffect(() => {
    if (!loads || !mapRef.current?.getSource("plots")) return;
    mapRef.current?.setFilter("plots-selected", ["==", ["get", "id"], selectedId ?? ""]);
  }, [selectedId, loads]);

  useEffect(() => {
    if (!loads || !mapRef.current?.getSource("plots")) return;
    setBackground(mapRef.current, background);
  }, [background, loads]);

  useEffect(() => {
    if (!loads || !mapRef.current?.getSource("plots")) return;
    setOverlay(mapRef.current, tiles);
  }, [tiles, loads]);

  return (
    <div className="relative">
      <div ref={containerRef} role="region" aria-label={label} className="h-[60dvh] min-h-[360px] w-full rounded-xl" />
      <LayerControl
        lang={lang}
        t={layers}
        background={background}
        onBackground={setBackgroundState}
        overlay={overlay}
        onOverlay={setOverlayState}
        status={status}
      />
    </div>
  );
}
