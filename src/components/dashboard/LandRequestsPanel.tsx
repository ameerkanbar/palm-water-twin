"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { countPalms } from "@/lib/closeupCount";
import { fetchLandRequests, fetchZonePlots, fetchZones } from "@/lib/data";
import { openDocument } from "@/lib/documents";
import { explain } from "@/lib/errors";
import { fill, formatDate, formatNumber } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { LandRequest, LandStatus, Polygon, Zone } from "@/lib/types";
import { areaM2 } from "../map/mapSetup";
import { buttonClass, Card, Notice, Spinner } from "../ui";
import { CornersEditor } from "./CornersEditor";

const PlotsEditor = dynamic(() => import("./PlotsEditor"), {
  ssr: false,
  loading: () => <div className="h-[60dvh] min-h-[360px] w-full animate-pulse rounded-xl bg-stone-300" />,
});

const statusStyle: Record<LandStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  approved: "bg-emerald-100 text-emerald-900",
  rejected: "bg-red-100 text-red-800",
  withdrawn: "bg-stone-100 text-stone-600",
};

/** Super admins add land that owners drew to a zone, as the owner's plot, or turn it down. */
export function LandRequestsPanel({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.landAdmin;
  const [onlyPending, setOnlyPending] = useState(true);
  const requests = useSWR(["land-requests", onlyPending], ([, pending]) => fetchLandRequests(pending));
  const zones = useSWR("zones", fetchZones);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const list = requests.data ?? [];
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{dict.dashboard.tabs.land}</h2>
          <p className="mt-1 max-w-2xl text-sm text-stone-600">{t.lead}</p>
        </div>
        <div className="flex gap-2 text-sm">
          {([true, false] as const).map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={onlyPending === value}
              onClick={() => setOnlyPending(value)}
              className={`rounded-md px-3 py-1.5 ${onlyPending === value ? "bg-stone-800 text-white" : "border border-stone-300"}`}
            >
              {value ? dict.admin.filter.pending : dict.admin.filter.all}
            </button>
          ))}
        </div>
      </div>
      {error && <Notice tone="error">{error}</Notice>}
      {done && <Notice tone="success">{done}</Notice>}
      {requests.error && <Notice tone="error">{explain(requests.error, dict)}</Notice>}
      {requests.isLoading ? (
        <Spinner label={dict.common.loading} />
      ) : list.length === 0 ? (
        <p className="text-stone-600">{onlyPending ? t.none : t.noneAll}</p>
      ) : (
        <ul className="space-y-4">
          {list.map((request, index) => (
            <LandRequestCard
              key={request.id}
              request={request}
              zones={zones.data ?? []}
              openAtStart={index === 0 && request.status === "pending"}
              lang={lang}
              dict={dict}
              onError={setError}
              onDecided={(message) => {
                setError(null);
                setDone(message);
                requests.mutate();
              }}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

function LandRequestCard({
  request,
  zones,
  openAtStart,
  lang,
  dict,
  onError,
  onDecided,
}: {
  request: LandRequest;
  zones: Zone[];
  openAtStart: boolean;
  lang: Locale;
  dict: Dictionary;
  onError: (message: string | null) => void;
  onDecided: (message: string) => void;
}) {
  const t = dict.landAdmin;
  const [showMap, setShowMap] = useState(openAtStart);
  const [zoneId, setZoneId] = useState<string>(request.nearest_zone_id ?? zones[0]?.id ?? "");
  const zone = zoneId || zones[0]?.id || "";
  const plots = useSWR(showMap && zone ? ["plots", zone] : null, ([, id]) => fetchZonePlots(id));
  const [busy, setBusy] = useState(false);
  const [counting, setCounting] = useState(false);
  // The outline being corrected, until it is saved or dropped.
  const [shape, setShape] = useState<Polygon | null>(null);
  const editing = shape !== null && request.status === "pending";

  const saveShape = async () => {
    if (!supabase || !shape) return;
    setBusy(true);
    onError(null);
    const { error } = await supabase.rpc("update_land_request_shape", { request_id: request.id, shape_geojson: shape });
    setBusy(false);
    if (error) return onError(explain(error, dict));
    setShape(null);
    onDecided(t.outlineSaved);
  };

  const decide = async (approve: boolean) => {
    if (!supabase) return;
    let reason: string | null = null;
    if (!approve) {
      reason = window.prompt(t.reasonPrompt);
      if (reason === null) return;
      if (!reason.trim()) return onError(dict.errors.reasonNeeded);
    }
    setBusy(true);
    onError(null);
    const { data, error } = await supabase.rpc("decide_land_request", {
      request_id: request.id,
      approve,
      zone: approve ? zone : null,
      reason,
    });
    if (error) {
      setBusy(false);
      return onError(explain(error, dict));
    }
    if (approve && data) {
      // The new plot's code, from the refreshed list.
      const fresh = await supabase.from("land_request_list").select("plot_code, plot_id").eq("id", request.id).single();
      const added = fill(t.added, { code: fresh.data?.plot_code ?? "" });
      // Count the palms on the close-up image, so the daily job can give the
      // plot its water from tomorrow. The owner can correct the number.
      let palms = 0;
      if (fresh.data?.plot_id) {
        setCounting(true);
        try {
          palms = (await countPalms(request.geojson)).palms.length;
          if (palms > 0) {
            const saved = await supabase.from("plot_details").upsert({ plot_id: fresh.data.plot_id, palm_count: palms }, { onConflict: "plot_id" });
            if (saved.error) palms = 0;
          }
        } catch {
          palms = 0;
        }
        setCounting(false);
      }
      setBusy(false);
      onDecided(`${added} ${palms > 0 ? fill(t.palmsCounted, { count: formatNumber(palms, lang) }) : t.palmsLater}`);
    } else {
      setBusy(false);
      onDecided(dict.land.status.rejected);
    }
  };

  return (
    <li className="space-y-3 rounded-xl border border-stone-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 text-sm">
          <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
            <span dir="auto">{request.full_name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle[request.status]}`}>{dict.land.status[request.status]}</span>
          </p>
          <p className="text-stone-600" dir="ltr">{request.email}</p>
          <p className="text-stone-700" dir="auto">{fill(t.registry, { number: request.registry_number })}</p>
          {request.note && <p className="text-stone-700" dir="auto">{fill(t.where, { note: request.note })}</p>}
          <p className="text-stone-500">
            {fill(t.size, { area: formatNumber(request.area_m2 / 10000, lang, 2) })} ·{" "}
            {fill(t.sent, { date: formatDate(request.created_at, lang, true) })}
          </p>
          {request.decision_reason && <p className="text-red-800" dir="auto">{fill(dict.land.reason, { reason: request.decision_reason })}</p>}
          {request.plot_code && <p className="font-medium text-emerald-800">{fill(t.added, { code: request.plot_code })}</p>}
          {request.edited_at && <p className="text-amber-800">{t.edited}</p>}
        </div>
        <div className="flex flex-wrap gap-3 text-sm">
          <button
            type="button"
            onClick={async () => {
              const failure = await openDocument(request.document_path);
              if (failure) onError(explain(failure, dict));
            }}
            className="text-sky-800 underline"
          >
            {dict.admin.openDocument}
          </button>
          {!editing && (
            <button type="button" onClick={() => setShowMap((value) => !value)} className="text-emerald-800 underline" aria-expanded={showMap}>
              {showMap ? t.hideMap : t.showMap}
            </button>
          )}
          {request.status === "pending" && !editing && (
            <button
              type="button"
              onClick={() => {
                onError(null);
                setShowMap(true);
                setShape(request.geojson);
              }}
              className="text-amber-800 underline"
            >
              {t.editOutline}
            </button>
          )}
        </div>
      </div>

      {editing && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{t.editLead}</p>}

      {(showMap || editing) && (
        <PlotsEditor
          plots={plots.data ?? []}
          drawing={false}
          selectedId={null}
          onSelect={() => {}}
          onDrawn={async () => {}}
          draft={shape ?? request.geojson}
          editDraft={editing}
          onDraftChange={setShape}
          ghost={request.drawn_geojson ?? (editing ? request.geojson : null)}
          label={t.mapLabel}
          lang={lang}
          layers={dict.layers}
        />
      )}

      {editing && shape && (
        <>
          <CornersEditor shape={shape} onShape={setShape} dict={dict} />
          <div className="flex flex-wrap items-center gap-3 border-t border-stone-100 pt-3">
            <p className="text-sm font-medium">
              {fill(t.sizeNow, { area: formatNumber(areaM2(shape) / 10000, lang, 2) })}
            </p>
            <button type="button" disabled={busy} onClick={saveShape} className={buttonClass.primary}>
              {busy ? dict.common.saving : t.saveOutline}
            </button>
            {request.drawn_geojson && (
              <button type="button" disabled={busy} onClick={() => setShape(request.drawn_geojson)} className={buttonClass.secondary}>
                {t.ownerDrawing}
              </button>
            )}
            <button type="button" disabled={busy} onClick={() => setShape(null)} className={buttonClass.secondary}>
              {dict.common.cancel}
            </button>
          </div>
        </>
      )}

      {request.status === "pending" && !editing && (
        <div className="flex flex-wrap items-end gap-3 border-t border-stone-100 pt-3">
          <label className="space-y-1 text-sm">
            <span className="block font-medium">{t.zone}</span>
            <select value={zone} onChange={(event) => setZoneId(event.target.value)} className="rounded-lg border border-stone-300 bg-white px-3 py-2">
              {zones.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.code} · {lang === "ar" ? item.name_ar : item.name_en}
                </option>
              ))}
            </select>
          </label>
          <button type="button" disabled={busy || !zone} onClick={() => decide(true)} className={buttonClass.primary}>
            {counting ? t.countingPalms : busy ? t.adding : t.approve}
          </button>
          <button type="button" disabled={busy} onClick={() => decide(false)} className={buttonClass.danger}>
            {t.turnDown}
          </button>
        </div>
      )}
    </li>
  );
}
