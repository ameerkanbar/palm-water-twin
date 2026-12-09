"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { countPalms, CountError } from "@/lib/closeupCount";
import { fetchMyPlots, fetchMyRequests, fetchZonePlots, fetchZones } from "@/lib/data";
import { explain } from "@/lib/errors";
import { fetchRegionFarms, moistureColours, moistureOf, type RegionFarms } from "@/lib/farms";
import { fill, formatDate, formatNumber, hectares } from "@/lib/format";
import { latestMosaic, overlayTiles, type Overlay } from "@/lib/sentinel";
import { supabase } from "@/lib/supabase";
import type { Polygon } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { RequestDialog } from "../request/RequestDialog";
import { buttonClass, inputClass, Notice, plotColours, StatusPill, Swatch } from "../ui";
import { LayerControl, type OverlayStatus } from "./LayerControl";
import { AL_DHAFRA_BOUNDS, boundsOf, type Background } from "./mapSetup";
import type { MapFocus } from "./ZoneMap";

const ZoneMap = dynamic(() => import("./ZoneMap"), {
  ssr: false,
  loading: () => <div className="h-full min-h-[320px] w-full animate-pulse bg-stone-300" />,
});

type Count =
  | { target: string; state: "counting"; done: number; total: number }
  | { target: string; state: "done"; palms: Array<[number, number]>; areaM2: number }
  | { target: string; state: "error"; reason: CountError["reason"] };

/** The "Count the palms" button and what it found. */
function PalmCount({ lang, t, count, onCount }: { lang: Locale; t: Dictionary["map"]; count: Count | null; onCount: () => void }) {
  if (!count) {
    return (
      <button type="button" className={`${buttonClass.secondary} w-full`} onClick={onCount}>
        {t.countPalms}
      </button>
    );
  }
  if (count.state === "counting") {
    return (
      <p aria-live="polite" className="flex items-center gap-2 text-sm text-stone-600">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-700 border-t-transparent" aria-hidden />
        {fill(t.counting, { done: count.done, total: count.total })}
      </p>
    );
  }
  if (count.state === "error") {
    return (
      <div className="space-y-2">
        <Notice tone={count.reason === "too_big" ? "warning" : "error"}>{count.reason === "too_big" ? t.countTooBig : t.countFailed}</Notice>
        {count.reason === "failed" && (
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={onCount}>
            {t.countAgain}
          </button>
        )}
      </div>
    );
  }
  const ha = count.areaM2 / 10000;
  return (
    <div aria-live="polite" className="space-y-1.5 rounded-lg bg-amber-50 p-3">
      <p className="text-lg font-semibold text-stone-900">{fill(t.palmsFound, { count: formatNumber(count.palms.length, lang) })}</p>
      {ha > 0 && (
        <p className="text-sm text-stone-700">
          {fill(t.palmsDensity, { perHa: formatNumber(count.palms.length / ha, lang), area: formatNumber(ha, lang, 1) })}
        </p>
      )}
      <p className="text-xs text-stone-600">{t.palmsNote}</p>
      <button type="button" className="text-sm font-medium text-emerald-800 underline" onClick={onCount}>
        {t.countAgain}
      </button>
    </div>
  );
}

/**
 * The zone's plots on a satellite map. `page` fills the control panel's frame, where a signed-in
 * owner requests a plot; `section` is the same map inside the home page, where visitors look first.
 */
export function ZoneMapView({ lang, dict, variant }: { lang: Locale; dict: Dictionary; variant: "page" | "section" }) {
  const t = dict.map;
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const { ready, user } = useAuth();
  const [requesting, setRequesting] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [lookup, setLookup] = useState("");
  const [background, setBackground] = useState<Background>("closeup");
  const [overlay, setOverlay] = useState<Overlay>("none");
  const [focus, setFocus] = useState<MapFocus | null>(null);
  const [count, setCount] = useState<Count | null>(null);
  const counting = useRef<AbortController | null>(null);

  const zones = useSWR(supabase ? "zones" : null, fetchZones);
  const zone = useMemo(() => {
    const list = zones.data ?? [];
    return list.find((item) => item.code === search.get("zone")) ?? list[0] ?? null;
  }, [zones.data, search]);
  const plots = useSWR(zone ? ["plots", zone.id] : null, ([, id]) => fetchZonePlots(id));
  const mine = useSWR(user ? ["my-plots", user.id] : null, fetchMyPlots);
  const requests = useSWR(user ? ["my-requests", user.id] : null, ([, id]) => fetchMyRequests(id));
  const farms = useSWR<RegionFarms>("region-farms", fetchRegionFarms, { revalidateOnFocus: false });
  const mosaic = useSWR(overlay !== "none" ? "sentinel-mosaic" : null, latestMosaic, { revalidateOnFocus: false, shouldRetryOnError: false });

  const plotList = useMemo(() => plots.data ?? [], [plots.data]);
  const memberIds = useMemo(() => new Set((mine.data ?? []).map((plot) => plot.plot_id)), [mine.data]);
  const pendingIds = useMemo(
    () => new Set((requests.data ?? []).filter((r) => r.status === "pending").map((r) => r.plot_id)),
    [requests.data],
  );
  const mineList = useMemo(() => [...memberIds, ...pendingIds], [memberIds, pendingIds]);

  const selectedNumber = Number(search.get("plot")) || null;
  const selected = plotList.find((plot) => plot.number === selectedNumber) ?? null;
  const farmId = search.get("farm");
  const farm = useMemo(() => farms.data?.features.find((feature) => feature.properties.id === farmId) ?? null, [farms.data, farmId]);
  const target = selected ? `plot:${selected.id}` : farm ? `farm:${farm.properties.id}` : null;
  const shownCount = count && count.target === target ? count : null;

  // A count belongs to what is selected: changing the selection stops it.
  useEffect(() => () => counting.current?.abort(), [target]);

  const go = useCallback(
    (change: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(search.toString());
      change(params);
      setSent(null);
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, search],
  );

  const select = useCallback(
    (id: string | null) =>
      go((params) => {
        const plot = plotList.find((item) => item.id === id);
        params.delete("farm");
        if (plot) params.set("plot", String(plot.number));
        else params.delete("plot");
      }),
    [go, plotList],
  );

  const selectFarm = useCallback(
    (id: string | null) =>
      go((params) => {
        params.delete("plot");
        if (id) params.set("farm", id);
        else params.delete("farm");
      }),
    [go],
  );

  const startCount = async (key: string, polygon: Polygon) => {
    counting.current?.abort();
    const controller = new AbortController();
    counting.current = controller;
    setBackground("closeup");
    const bounds = boundsOf([polygon]);
    if (bounds) setFocus({ bounds, maxZoom: 17.5 });
    setCount({ target: key, state: "counting", done: 0, total: 1 });
    try {
      const result = await countPalms(polygon, {
        signal: controller.signal,
        onProgress: (done, total) => setCount({ target: key, state: "counting", done, total }),
      });
      if (!controller.signal.aborted) setCount({ target: key, state: "done", ...result });
    } catch (error) {
      if (!controller.signal.aborted) setCount({ target: key, state: "error", reason: error instanceof CountError ? error.reason : "failed" });
    }
  };

  const findNumber = (event: FormEvent) => {
    event.preventDefault();
    const plot = plotList.find((item) => item.number === Number(lookup));
    if (plot) select(plot.id);
  };

  const overlayStatus: OverlayStatus =
    overlay === "none"
      ? { state: "idle" }
      : mosaic.data
        ? { state: "ready", from: mosaic.data.from, to: mosaic.data.to }
        : mosaic.error
          ? { state: "error" }
          : { state: "loading" };
  const tiles = overlay !== "none" && mosaic.data ? overlayTiles(mosaic.data, overlay) : null;

  if (!supabase) {
    return (
      <div className="mx-auto max-w-xl p-6">
        <Notice tone="warning">{dict.common.notConfigured}</Notice>
      </div>
    );
  }

  const loadError = zones.error ?? plots.error;
  const zoneName = zone ? (lang === "ar" ? zone.name_ar : zone.name_en) : "";
  const loginHref = selected
    ? `/${lang}/login?next=${encodeURIComponent(`/${lang}/map?plot=${selected.number}${zone ? `&zone=${zone.code}` : ""}`)}&code=${selected.code}`
    : `/${lang}/login`;

  let action = null;
  if (selected) {
    const isMember = memberIds.has(selected.id);
    const isMyRequest = pendingIds.has(selected.id);
    if (selected.status === "available") {
      action = !ready ? null : user && variant === "section" ? (
          // On the website the plot is requested from the control panel.
          <Link href={`/${lang}/map?plot=${selected.number}${zone ? `&zone=${zone.code}` : ""}`} className={`${buttonClass.primary} w-full`}>
            {t.requestInPanel}
          </Link>
        ) : user ? (
          <button type="button" className={`${buttonClass.primary} w-full`} onClick={() => setRequesting(true)}>
            {t.request}
          </button>
        ) : (
          <Link href={loginHref} className={`${buttonClass.primary} w-full`}>
            {t.loginToRequest}
          </Link>
        );
    } else if (selected.status === "pending") {
      action = isMyRequest ? (
        <div className="space-y-2">
          <Notice tone="warning">{t.yourRequestNote}</Notice>
          <Link href={`/${lang}/my`} className={`${buttonClass.secondary} w-full`}>
            {dict.nav.myPlots}
          </Link>
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t.pendingNote}</p>
      );
    } else {
      action = isMember ? (
        <div className="space-y-2">
          <Notice tone="success">{t.yoursNote}</Notice>
          <Link href={`/${lang}/plot?code=${selected.code}`} className={`${buttonClass.primary} w-full`}>
            {t.openMine}
          </Link>
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t.takenNote}</p>
      );
    }
  }

  const Heading = variant === "section" ? "h3" : "h1";
  const farmInfo = farm?.properties;
  const moisture = farmInfo ? moistureOf(farmInfo) : null;
  const signed = (value: number) => (value > 0 ? "+" : value < 0 ? "−" : "") + formatNumber(Math.abs(value), lang, 2);

  return (
    <div
      className={
        variant === "section"
          ? "flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white md:h-[640px] md:flex-row"
          : "flex flex-1 flex-col lg:h-dvh lg:flex-row"
      }
    >
      <div className={`relative h-[55dvh] ${variant === "section" ? "md:h-auto md:flex-1" : "lg:h-auto lg:flex-1"}`}>
        <ZoneMap
          plots={plotList}
          mine={mineList}
          selectedId={selected?.id ?? null}
          onSelect={select}
          farms={farms.data ?? null}
          selectedFarmId={farm?.properties.id ?? null}
          onSelectFarm={selectFarm}
          palms={shownCount?.state === "done" ? shownCount.palms : null}
          background={background}
          overlayTiles={tiles}
          focus={focus}
          label={t.title}
        />
        <LayerControl
          lang={lang}
          t={dict.layers}
          background={background}
          onBackground={setBackground}
          overlay={overlay}
          onOverlay={setOverlay}
          status={overlayStatus}
        />
      </div>
      <aside
        className={`w-full space-y-4 border-stone-200 bg-white p-4 ${variant === "section" ? "md:w-96 md:overflow-y-auto md:border-s" : "lg:w-96 lg:overflow-y-auto lg:border-s"}`}
      >
        <div>
          <Heading className="text-xl font-semibold text-stone-900">{zoneName || t.title}</Heading>
          <p className="mt-1 text-sm text-stone-600">{t.help}</p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-700">
          <li className="flex items-center gap-2"><Swatch colour={plotColours.available} />{t.legendAvailable}</li>
          <li className="flex items-center gap-2"><Swatch colour={plotColours.pending} />{t.legendPending}</li>
          <li className="flex items-center gap-2"><Swatch colour={plotColours.taken} />{t.legendTaken}</li>
        </ul>
        {zone?.is_sample && <Notice tone="info">{t.sample}</Notice>}
        {loadError && <Notice tone="error">{`${t.loadError} ${explain(loadError, dict)}`}</Notice>}
        {plots.data && plots.data.length === 0 && <Notice tone="info">{t.noPlots}</Notice>}

        <form onSubmit={findNumber} className="flex gap-2">
          <label className="sr-only" htmlFor="plot-number">{fill(t.plot, { number: "" })}</label>
          <input
            id="plot-number"
            type="number"
            min={1}
            inputMode="numeric"
            placeholder={fill(t.plot, { number: "…" })}
            value={lookup}
            onChange={(event) => setLookup(event.target.value)}
            className={inputClass}
          />
          <button type="submit" className={buttonClass.secondary}>
            {t.find}
          </button>
        </form>

        {sent && <Notice tone="success">{sent}</Notice>}
        {selected && (
          <section aria-live="polite" className="space-y-3 rounded-xl border border-stone-200 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">{fill(t.plot, { number: selected.number })}</h2>
              <StatusPill status={selected.status} label={dict.common.status[selected.status]} />
            </div>
            <p className="text-sm text-stone-600">
              <span dir="ltr">{selected.code}</span> · {fill(t.area, { area: hectares(selected.area_m2, lang) })}
            </p>
            {action}
            <PalmCount lang={lang} t={t} count={shownCount} onCount={() => startCount(`plot:${selected.id}`, selected.geojson)} />
          </section>
        )}

        {farm && farmInfo && (
          <section aria-live="polite" className="space-y-3 rounded-xl border border-stone-200 p-4">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">{fill(t.farm, { id: farmInfo.id })}</h2>
              <button type="button" onClick={() => selectFarm(null)} className="rounded px-2 py-1 text-sm text-stone-500 hover:bg-stone-100">
                {dict.common.close}
              </button>
            </div>
            <dl className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-stone-50 p-2">
                <dt className="text-xs text-stone-500">{t.areaLabel}</dt>
                <dd className="font-semibold">{fill(t.area, { area: formatNumber(farmInfo.ha, lang, 1) })}</dd>
              </div>
              <div className="rounded-lg bg-stone-50 p-2">
                <dt className="text-xs text-stone-500">{t.greenness}</dt>
                <dd className="font-semibold" dir="ltr">{formatNumber(farmInfo.ndvi, lang, 2)}</dd>
              </div>
              <div className="rounded-lg bg-stone-50 p-2">
                <dt className="text-xs text-stone-500">{t.moisture}</dt>
                <dd className="font-semibold" dir="ltr">{farmInfo.ndmi === null ? "–" : signed(farmInfo.ndmi)}</dd>
              </div>
            </dl>
            {moisture && (
              <div className="space-y-1 text-sm">
                <p className="flex items-center gap-2 font-medium">
                  <Swatch colour={moistureColours[moisture]} />
                  {moisture === "drier" ? t.moistureDrier : moisture === "wetter" ? t.moistureWetter : t.moistureUsual}
                </p>
                <p className="text-xs text-stone-500">{fill(t.moistureRank, { pct: farmInfo.drierThan ?? 0 })}</p>
              </div>
            )}
            <PalmCount lang={lang} t={t} count={shownCount} onCount={() => startCount(`farm:${farmInfo.id}`, farm.geometry)} />
            <button
              type="button"
              className="text-sm font-medium text-emerald-800 underline"
              onClick={() => {
                const bounds = boundsOf([farm.geometry]);
                if (bounds) setFocus({ bounds, maxZoom: 17 });
              }}
            >
              {t.zoomTo}
            </button>
          </section>
        )}

        <section className="space-y-2 rounded-xl bg-stone-50 p-4">
          <h2 className="font-semibold text-stone-900">{t.farmsTitle}</h2>
          {farms.data && (
            <p className="text-sm text-stone-600">
              {fill(t.farmsLead, {
                count: formatNumber(farms.data.meta.count, lang),
                from: formatDate(farms.data.meta.imagesFrom, lang),
                to: formatDate(farms.data.meta.imagesTo, lang),
              })}
            </p>
          )}
          {farms.error && <Notice tone="error">{t.farmsLoadError}</Notice>}
          <p className="text-xs text-stone-500">{t.farmsLegend}</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-stone-700">
            <li className="flex items-center gap-2"><Swatch colour={moistureColours.drier} />{t.legendDrier}</li>
            <li className="flex items-center gap-2"><Swatch colour={moistureColours.usual} />{t.legendUsual}</li>
            <li className="flex items-center gap-2"><Swatch colour={moistureColours.wetter} />{t.legendWetter}</li>
          </ul>
          <button type="button" className={`${buttonClass.secondary} w-full`} onClick={() => setFocus({ bounds: AL_DHAFRA_BOUNDS, maxZoom: 9 })}>
            {t.showRegion}
          </button>
          <p className="text-xs text-stone-500">{farms.data?.meta.attribution}</p>
        </section>
      </aside>

      {requesting && selected && user && (
        <RequestDialog
          plot={selected}
          userId={user.id}
          dict={dict}
          onClose={() => setRequesting(false)}
          onSent={() => {
            setRequesting(false);
            setSent(fill(dict.request.sent, { number: selected.number }));
            plots.mutate();
            requests.mutate();
          }}
        />
      )}
    </div>
  );
}
