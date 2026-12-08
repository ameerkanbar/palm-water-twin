"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchZonePlots, fetchZones } from "@/lib/data";
import { explain } from "@/lib/errors";
import { fill, formatNumber } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Polygon } from "@/lib/types";
import { buttonClass, Card, inputClass, Notice, Spinner } from "../ui";
import { NewZoneForm } from "./NewZoneForm";

const PlotsEditor = dynamic(() => import("./PlotsEditor"), {
  ssr: false,
  loading: () => <div className="h-[60dvh] min-h-[360px] w-full animate-pulse rounded-xl bg-stone-300" />,
});

export function ZonePanel({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.admin;
  const zones = useSWR("zones", fetchZones);
  const [zoneId, setZoneId] = useState<string | null>(null);
  const zone = useMemo(() => (zones.data ?? []).find((item) => item.id === zoneId) ?? zones.data?.[0] ?? null, [zones.data, zoneId]);
  const plots = useSWR(zone ? ["plots", zone.id] : null, ([, id]) => fetchZonePlots(id));
  const [drawing, setDrawing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const selected = (plots.data ?? []).find((plot) => plot.id === selectedId) ?? null;
  const { mutate } = plots;

  const onDrawn = useCallback(
    async (shape: Polygon) => {
      if (!supabase || !zone) return;
      const { data, error } = await supabase.rpc("create_plot", { zone: zone.id, shape_geojson: shape });
      const fresh = await mutate();
      if (error) {
        setMessage({ tone: "error", text: explain(error, dict) });
        return;
      }
      const made = fresh?.find((plot) => plot.id === data);
      setMessage({ tone: "success", text: fill(t.created, { number: made?.number ?? "" }) });
    },
    [zone, mutate, dict, t.created],
  );

  const renumber = async () => {
    if (!supabase || !zone || !window.confirm(t.renumberConfirm)) return;
    const { data, error } = await supabase.rpc("renumber_zone", { zone: zone.id });
    setMessage(error ? { tone: "error", text: explain(error, dict) } : { tone: "success", text: fill(t.renumbered, { count: data ?? 0 }) });
    mutate();
  };

  const remove = async () => {
    if (!supabase || !selected || !window.confirm(fill(t.deleteConfirm, { number: selected.number }))) return;
    const { error } = await supabase.rpc("delete_plot", { plot: selected.id });
    setMessage(error ? { tone: "error", text: explain(error, dict) } : null);
    if (!error) setSelectedId(null);
    mutate();
  };

  if (zones.isLoading) return <Spinner label={dict.common.loading} />;
  return (
    <div className="space-y-4">
    <NewZoneForm
      dict={dict}
      onCreated={async (id) => {
        await zones.mutate();
        setZoneId(id);
      }}
    />
    <Card className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="space-y-1">
          <span className="text-sm font-medium">{t.zone}</span>
          <select value={zone?.id ?? ""} onChange={(event) => setZoneId(event.target.value)} className={inputClass}>
            {(zones.data ?? []).map((item) => (
              <option key={item.id} value={item.id}>
                {item.code} · {lang === "ar" ? item.name_ar : item.name_en}
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-stone-600">{fill(t.plotsCount, { count: formatNumber(plots.data?.length ?? 0, lang) })}</p>
      </div>
      <p className="text-sm text-stone-600">{drawing ? t.drawHelp : t.selectHint}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setDrawing((value) => !value)} className={drawing ? buttonClass.secondary : buttonClass.primary} aria-pressed={drawing}>
          {drawing ? t.stopDrawing : t.draw}
        </button>
        <button type="button" onClick={renumber} className={buttonClass.secondary}>
          {t.renumber}
        </button>
        {selected && (
          <button type="button" onClick={remove} className={buttonClass.danger}>
            {fill(t.deletePlot, { number: selected.number })}
          </button>
        )}
      </div>
      {message && <Notice tone={message.tone}>{message.text}</Notice>}
      <PlotsEditor plots={plots.data ?? []} drawing={drawing} selectedId={selectedId} onSelect={setSelectedId} onDrawn={onDrawn} label={t.tabs.plots} lang={lang} layers={dict.layers} />
    </Card>
    </div>
  );
}
