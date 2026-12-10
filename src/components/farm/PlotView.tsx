"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import useSWR from "swr";
import { isRtl, type Dictionary, type Locale } from "@/i18n/dictionaries";
import { countPalms, CountError, type PalmCount } from "@/lib/closeupCount";
import { fetchPeople, fetchReadings } from "@/lib/data";
import { explain } from "@/lib/errors";
import { addDays, fill, formatDate, formatNumber, hectares } from "@/lib/format";
import type { Overlay } from "@/lib/sentinel";
import { litresPerPalm, openMeteoDays } from "@/lib/openMeteo";
import { supabase } from "@/lib/supabase";
import { ADVICE_COLOURS, PlanError, roundLitres, sceneTiles, sectionAmounts, waterPlan, type Side } from "@/lib/waterZones";
import type { Irrigation, MyPlot } from "@/lib/types";
import { buttonClass, Card, inputClass, Notice, Spinner } from "../ui";
import { DoneButton } from "./DoneButton";
import { Change } from "./PlotLitres";
import { useFarm } from "./useFarm";
import { WeatherTable } from "./WeatherTable";

const IRRIGATION: Irrigation[] = ["drip", "flood", "bubbler"];

// The same colour ramps as the tiles: brbg for moisture, rdylgn for greenness.
const RAMPS = {
  ndmi: "linear-gradient(to right, #8c510a, #d8b365, #f6e8c3, #c7eae5, #5ab4ac, #01665e)",
  ndvi: "linear-gradient(to right, #a50026, #f46d43, #fee08b, #a6d96a, #1a9850, #006837)",
};

const OwnPlotMap = dynamic(() => import("../map/OwnPlotMap"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-stone-300" />,
});

type LandCount = { state: "counting"; done: number; total: number } | ({ state: "done" } & PalmCount) | { state: "error"; reason: "too_big" | "failed" };

/** The plot alone on the close-up image, with every palm found in it ringed. */
type LandLayer = "plan" | Overlay;

const SIDE_ORDER: Side[] = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"];

const signed = (change: number) => (change > 0 ? `+${change}%` : change < 0 ? `\u2212${-change}%` : "=");

type OwnLandProps = {
  plot: MyPlot;
  /** Today's need of one palm, from the weather. */
  litres: number | null;
  palms: number | null;
  /** What the whole plot gets a day now: typed or saved. */
  nowTotal: number | null;
  draft: Draft | null;
  onDraft: (draft: Draft | null) => void;
  lang: Locale;
  dict: Dictionary;
  onSaved: () => Promise<void>;
};

function OwnLand({ plot, litres, palms, nowTotal, draft, onDraft, lang, dict, onSaved }: OwnLandProps) {
  const t = dict.map;
  const [count, setCount] = useState<LandCount>({ state: "counting", done: 0, total: 1 });
  const [attempt, setAttempt] = useState(0);
  const [showPalms, setShowPalms] = useState(false);
  // The watering plan first: how the land is watered is what the owner needs most.
  const [layer, setLayer] = useState<LandLayer>("plan");
  const raw = layer === "ndmi" || layer === "ndvi" ? layer : null;
  const plan = useSWR(["water-plan", plot.plot_id], () => waterPlan(plot.geojson), { revalidateOnFocus: false, shouldRetryOnError: false });
  // Moisture and greenness come from the same image as the plan: the newest clear one over this plot.
  const tiles = raw && plan.data ? sceneTiles(plan.data.scene, raw) : null;
  const p = dict.plot;
  const counted = count.state === "done" ? count.palms : null;
  const palmsKnown = palms ?? counted?.length ?? null;
  // What its palms need today, from the weather.
  const needTotal = litres != null && palmsKnown ? litres * palmsKnown : null;
  const amounts = plan.data ? sectionAmounts(plan.data.sides, { palms: counted, nowTotal, needTotal }) : null;
  const litresText = (value: number) => fill(p.litres, { litres: formatNumber(value, lang) });
  const mapSides =
    layer === "plan" && plan.data
      ? plan.data.sides.map((side, i) => {
          const next = amounts?.[i].next;
          return { shape: side.shape, advice: side.advice, label: next != null ? litresText(next) : side.advice === "more" || side.advice === "less" ? signed(side.change) : "" };
        })
      : null;
  const l = dict.layers;

  useEffect(() => {
    const controller = new AbortController();
    countPalms(plot.geojson, {
      signal: controller.signal,
      onProgress: (done, total) => setCount({ state: "counting", done, total }),
    })
      .then((result) => {
        if (!controller.signal.aborted) setCount({ state: "done", ...result });
      })
      .catch((error) => {
        if (!controller.signal.aborted) setCount({ state: "error", reason: error instanceof CountError ? error.reason : "failed" });
      });
    return () => controller.abort();
  }, [plot.geojson, attempt]);

  const again = () => {
    setCount({ state: "counting", done: 0, total: 1 });
    setAttempt((n) => n + 1);
  };

  return (
    <Card className="space-y-3">
      <h2 className="font-semibold">{dict.plot.land}</h2>
      <div className="h-[55dvh] min-h-[320px] overflow-hidden rounded-lg md:h-[480px]">
        <OwnPlotMap
          plot={plot.geojson}
          palms={count.state === "done" ? count.palms : null}
          showPalms={showPalms}
          overlayTiles={tiles}
          sides={mapSides}
          label={dict.plot.land}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label={dict.plot.landShows}>
        {([["plan", p.planLayer], ["ndmi", l.ndmi], ["ndvi", l.ndvi], ["none", p.landSatellite]] as Array<[LandLayer, string]>).map(([value, text]) => (
          <button
            key={value}
            type="button"
            aria-pressed={layer === value}
            onClick={() => setLayer(value)}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${layer === value ? "bg-emerald-800 text-white ring-emerald-800" : "bg-white text-stone-700 ring-stone-300 hover:bg-stone-50"}`}
          >
            {text}
          </button>
        ))}
      </div>
      {raw && (
        <div className="space-y-1 text-sm">
          {/* The ramp runs left to right in both languages, so its labels do too. */}
          <div dir="ltr" className="h-2 rounded-full" style={{ backgroundImage: layer === "ndmi" ? RAMPS.ndmi : RAMPS.ndvi }} />
          <div dir="ltr" className="flex justify-between text-stone-600">
            <span>{layer === "ndmi" ? l.dry : l.sand}</span>
            <span>{layer === "ndmi" ? l.wet : l.green}</span>
          </div>
          <p className="text-stone-600" aria-live="polite">
            {plan.error ? l.error : plan.data ? fill(p.layerImage, { date: formatDate(plan.data.sceneDate, lang) }) : l.loading}
          </p>
          <p className="text-stone-600">{layer === "ndmi" ? dict.plot.moistureHint : dict.plot.greennessHint}</p>
        </div>
      )}
      <section className="space-y-3 rounded-lg bg-stone-50 p-3" aria-live="polite">
        <h3 className="font-semibold text-stone-900">{p.planTitle}</h3>
        <PlanSummary nowTotal={nowTotal} needTotal={needTotal} litres={litres} palms={palmsKnown} lang={lang} dict={dict} />
        <CurrentWater plot={plot} counted={counted?.length ?? null} draft={draft} onDraft={onDraft} lang={lang} dict={dict} onSaved={onSaved} />
        {plan.isLoading && <p className="text-sm text-stone-600">{p.planLoading}</p>}
        {plan.error && <Notice tone="warning">{plan.error instanceof PlanError && plan.error.reason === "cloudy" ? p.planCloudy : p.planError}</Notice>}
        {plan.data && amounts && (
          <>
            <p className="text-sm text-stone-600">{fill(p.planLead, { date: formatDate(plan.data.sceneDate, lang) })}</p>
            <ul className="divide-y divide-stone-200 text-sm">
              {plan.data.sides
                .map((side, i) => ({ side, amount: amounts[i] }))
                .sort((x, y) => SIDE_ORDER.indexOf(x.side.side) - SIDE_ORDER.indexOf(y.side.side))
                .map(({ side, amount }) => (
                  <li key={side.side} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                    <span className="flex items-center gap-2">
                      <span aria-hidden className="inline-block h-3 w-3 rounded-sm" style={{ backgroundColor: ADVICE_COLOURS[side.advice] }} />
                      <span className="font-medium text-stone-900">{p.sides[side.side]}</span>
                      <span className="text-stone-600">{p.advice[side.advice]}</span>
                    </span>
                    <span className="shrink-0 text-stone-900">
                      {amount.next == null ? (
                        <span dir="ltr">{side.advice === "more" || side.advice === "less" ? signed(side.change) : "—"}</span>
                      ) : amount.now == null ? (
                        <span className="font-semibold">{fill(p.give, { litres: litresText(amount.next) })}</span>
                      ) : (
                        <>
                          <span className="text-stone-600">{fill(p.wasGive, { was: litresText(amount.now) })} </span>
                          <span className="font-semibold">{fill(p.give, { litres: litresText(amount.next) })}</span>
                          <Change from={amount.now} to={amount.next} lang={lang} dict={dict} />
                        </>
                      )}
                    </span>
                  </li>
                ))}
            </ul>
            {amounts.every((a) => a.next != null) && (
              <p className="text-sm font-medium text-stone-900">
                {fill(p.planNewTotal, { litres: litresText(roundLitres(amounts.reduce((sum, a) => sum + (a.next as number), 0))) })}
              </p>
            )}
            <p className="text-xs text-stone-600">{counted?.length ? p.planShareByPalms : p.planShareByArea} {p.planNote}</p>
          </>
        )}
      </section>
      {count.state === "counting" && (
        <p className="text-sm text-stone-600" aria-live="polite">{fill(t.counting, { done: count.done, total: count.total })}</p>
      )}
      {count.state === "done" && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-semibold text-stone-900">{fill(t.palmsFound, { count: formatNumber(count.palms.length, lang) })}</p>
            <button type="button" aria-pressed={showPalms} onClick={() => setShowPalms((show) => !show)} className={buttonClass.secondary}>
              {showPalms ? dict.plot.hidePalms : dict.plot.showPalms}
            </button>
          </div>
          {count.areaM2 > 0 && (
            <p className="text-sm text-stone-600">
              {fill(t.palmsDensity, { perHa: formatNumber(count.palms.length / (count.areaM2 / 10000), lang), area: formatNumber(count.areaM2 / 10000, lang, 1) })}
            </p>
          )}
          <p className="text-xs text-stone-600">{t.palmsNote}</p>
        </div>
      )}
      {count.state === "error" && (
        <div className="space-y-2">
          <Notice tone="error">{count.reason === "too_big" ? t.countTooBig : t.countFailed}</Notice>
          <button type="button" onClick={again} className={buttonClass.secondary}>{t.countAgain}</button>
        </div>
      )}
    </Card>
  );
}

export function PlotView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.plot;
  const code = useSearchParams().get("code");
  const { today, plots, needs, logs, alerts, userId } = useFarm();
  const found = plots.data?.find((item) => item.code === code);
  // What the owner is typing about today's watering, before it is saved: the whole page follows it.
  const [draft, setDraft] = useState<Draft | null>(null);
  // Live from Open-Meteo, for the days the daily job has not saved (yet).
  const weather = useSWR(found ? ["open_meteo_days", found.plot_id] : null, () => openMeteoDays(found!.geojson), {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
  });

  if (plots.isLoading) return <Spinner label={dict.common.loading} />;
  if (plots.error) return <Notice tone="error">{explain(plots.error, dict)}</Notice>;
  const plot = (plots.data ?? []).find((item) => item.code === code);
  if (!plot) {
    return (
      <div className="space-y-4">
        <Notice tone="warning">{t.notFound}</Notice>
        <Link href={`/${lang}/my`} className={buttonClass.secondary}>
          {t.back}
        </Link>
      </div>
    );
  }

  const savedNow = plot.current_litres_per_palm_day != null && plot.palm_count ? plot.current_litres_per_palm_day * plot.palm_count : null;
  const typed = draft ? readDraft(draft) : null;
  const palms = typed?.palms ?? plot.palm_count;
  const nowTotal = draft ? (typed?.total ?? null) : savedNow;

  // ET0 from the daily job where it saved the day, else live from Open-Meteo; the litres follow the palms on the page.
  const savedEt0 = new Map((needs.data ?? []).filter((need) => need.plot_id === plot.plot_id).map((need) => [need.day, need]));
  const days = new Map<string, { et0: number; isForecast: boolean; live: boolean }>();
  for (const day of weather.data ?? []) if (day.et0 != null) days.set(day.day, { et0: day.et0, isForecast: day.isForecast, live: true });
  for (const [day, need] of savedEt0) days.set(day, { et0: need.et0_mm, isForecast: need.is_forecast, live: false });
  const plotNeeds: DayNeed[] = palms
    ? [...days]
        .map(([day, d]) => {
          const perPalm = litresPerPalm(d.et0, plot.area_m2, palms);
          return { day, et0: d.et0, perPalm, total: roundLitres(perPalm * palms), isForecast: d.isForecast, live: d.live };
        })
        .sort((a, b) => a.day.localeCompare(b.day))
    : [];
  const todayNeed = plotNeeds.find((need) => need.day === today);
  const week = plotNeeds.filter((need) => need.day >= today && need.day <= addDays(today, 6));
  const amount = (litres: number) => fill(t.plotAmount, { litres: formatNumber(litres, lang) });
  const plotLogs = (logs.data ?? []).filter((log) => log.plot_id === plot.plot_id);
  const todayLog = plotLogs.find((log) => log.day === today);
  const plotAlerts = (alerts.data ?? []).filter((alert) => alert.plot_id === plot.plot_id);

  const message = [
    fill(t.weekMessage, { code: plot.code, from: formatDate(today, lang), to: formatDate(addDays(today, 6), lang) }),
    ...week.map((need) => `${formatDate(need.day, lang)}: ${amount(need.total)}`),
  ].join("\n");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/${lang}/my`} className="text-sm text-emerald-800 underline">
            {isRtl(lang) ? "→" : "←"} {t.back}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-stone-900">{fill(dict.map.plot, { number: plot.number })}</h1>
          <p className="text-sm text-stone-600">
            <span dir="ltr">{plot.code}</span> · {hectares(plot.area_m2, lang)} {dict.common.hectares} · {dict.my.role[plot.role]}
          </p>
        </div>
      </div>

      <OwnLand
        plot={plot}
        litres={todayNeed?.perPalm ?? null}
        palms={palms}
        nowTotal={nowTotal}
        draft={draft}
        onDraft={setDraft}
        lang={lang}
        dict={dict}
        onSaved={async () => {
          await plots.mutate();
          setDraft(null);
        }}
      />

      <WeatherTable plot={plot} palms={palms} nowTotal={nowTotal} days={weather.data} loading={weather.isLoading} failed={!!weather.error} today={today} lang={lang} dict={dict} />

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">{t.today}</h2>
          <p className="text-3xl font-semibold text-emerald-900">
            {todayNeed ? amount(todayNeed.total) : "—"}
          </p>
          {todayNeed && palms && <p className="text-sm text-stone-600">{fill(t.forPalms, { palms: formatNumber(palms, lang) })}</p>}
          {todayNeed && nowTotal != null && <NowVersus now={nowTotal} need={todayNeed.total} lang={lang} dict={dict} />}
          {!todayNeed && <p className="text-sm text-stone-600">{palms ? t.todayNone : t.todayNoPalms}</p>}
          {todayNeed?.live && <p className="text-xs text-stone-600">{fill(t.todayLive, { mm: formatNumber(todayNeed.et0, lang, 1) })}</p>}
          <DoneButton
            plotId={plot.plot_id}
            litres={todayNeed?.perPalm ?? null}
            log={todayLog}
            userId={userId}
            dict={dict}
            onChange={() => logs.mutate()}
          />
        </Card>

        <Card className="space-y-3">
          <h2 className="font-semibold">{t.week}</h2>
          {week.length === 0 ? (
            <p className="text-sm text-stone-600">{t.todayNone}</p>
          ) : (
            <>
              <ul className="divide-y divide-stone-100 text-sm">
                {week.map((need) => (
                  <li key={need.day} className="flex flex-wrap justify-between gap-x-3 py-1.5">
                    <span>{formatDate(need.day, lang)}</span>
                    <span>
                      <span className="font-medium">{amount(need.total)}</span>
                      {nowTotal != null && <Change from={nowTotal} to={need.total} lang={lang} dict={dict} />}
                    </span>
                  </li>
                ))}
              </ul>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(message)}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass.secondary}
              >
                {t.whatsapp}
              </a>
            </>
          )}
        </Card>
      </div>

      <DetailsForm key={`${plot.plot_id}-${plot.palm_count}`} plot={plot} dict={dict} onSaved={() => plots.mutate()} />
      <Readings plotId={plot.plot_id} lang={lang} dict={dict} />

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-2">
          <h2 className="font-semibold">{t.alerts}</h2>
          {plotAlerts.length === 0 ? (
            <p className="text-sm text-stone-600">{t.alertsNone}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {plotAlerts.map((alert) => (
                <li key={alert.id} className="flex justify-between gap-2">
                  <span>{dict.alerts[alert.kind]}</span>
                  <span className="text-stone-500">{formatDate(alert.scene_date, lang)}</span>
                </li>
              ))}
            </ul>
          )}
          <Link href={`/${lang}/alerts`} className="text-sm text-emerald-800 underline">
            {dict.nav.alerts}
          </Link>
        </Card>
        <Card className="space-y-2">
          <h2 className="font-semibold">{t.log}</h2>
          {plotLogs.length === 0 ? (
            <p className="text-sm text-stone-600">{t.logNone}</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {plotLogs.map((log) => (
                <li key={log.id} className="flex justify-between gap-2">
                  <span>{formatDate(log.day, lang)}</span>
                  <span className="text-stone-600">
                    {log.litres_per_palm != null && palms ? amount(roundLitres(log.litres_per_palm * palms)) : "✓"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {plot.role === "owner" && <Workers plotId={plot.plot_id} dict={dict} />}
    </div>
  );
}

type Draft = { total: string; palms: string };
type DayNeed = { day: string; et0: number; perPalm: number; total: number; isForecast: boolean; live: boolean };

/** The typed numbers, where they make sense. */
function readDraft(draft: Draft): { total: number | null; palms: number | null } {
  const total = draft.total.trim() === "" ? NaN : Number(draft.total);
  const palms = Math.round(Number(draft.palms));
  return { total: Number.isFinite(total) && total >= 0 ? total : null, palms: palms >= 1 && palms <= 100000 ? palms : null };
}

/** Today's need against what the plot gets now. */
function NowVersus({ now, need, lang, dict }: { now: number; need: number; lang: Locale; dict: Dictionary }) {
  const p = dict.plot;
  return (
    <p className="text-sm text-stone-700">
      {fill(p.nowGets, { litres: fill(p.litres, { litres: formatNumber(roundLitres(now), lang) }) })}
      <Change from={now} to={need} lang={lang} dict={dict} />
    </p>
  );
}


/** What the whole plot gets now against what its palms need today. */
function PlanSummary({ nowTotal, needTotal, litres, palms, lang, dict }: { nowTotal: number | null; needTotal: number | null; litres: number | null; palms: number | null; lang: Locale; dict: Dictionary }) {
  const p = dict.plot;
  const text = (value: number) => fill(p.litres, { litres: formatNumber(roundLitres(value), lang) });
  if (needTotal == null || litres == null || !palms) return <p className="text-sm text-stone-600">{p.planNoBase}</p>;
  const gap = nowTotal != null ? (nowTotal - needTotal) / needTotal : null;
  return (
    <div className="space-y-1 text-sm text-stone-700">
      {nowTotal != null && <p>{fill(p.planNow, { litres: text(nowTotal) })}</p>}
      <p>{fill(p.planNeed, { litres: text(needTotal), palms: formatNumber(palms, lang), perPalm: text(litres) })}</p>
      {gap != null && (
        <p className={`font-medium ${Math.abs(gap) <= 0.1 ? "text-emerald-800" : gap > 0 ? "text-sky-800" : "text-orange-800"}`}>
          {Math.abs(gap) <= 0.1 ? p.planRight : fill(gap > 0 ? p.planTooMuch : p.planTooLittle, { percent: formatNumber(Math.round(Math.abs(gap) * 100), lang) })}
        </p>
      )}
    </div>
  );
}

/**
 * The owner says how much the whole plot gets a day now. Every number on the
 * page follows the typing at once; Save keeps it (stored per palm, as the rest
 * of the app reads it).
 */
function CurrentWater({ plot, counted, draft, onDraft, lang, dict, onSaved }: { plot: MyPlot; counted: number | null; draft: Draft | null; onDraft: (draft: Draft | null) => void; lang: Locale; dict: Dictionary; onSaved: () => Promise<void> }) {
  const p = dict.plot;
  const canEdit = plot.role === "owner";
  const savedNow = plot.current_litres_per_palm_day != null && plot.palm_count ? plot.current_litres_per_palm_day * plot.palm_count : null;
  const shown: Draft = draft ?? { total: savedNow != null ? String(Math.round(savedNow)) : "", palms: (plot.palm_count ?? counted)?.toString() ?? "" };
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);
  if (!canEdit && savedNow == null) return null;
  // The same amount per palm, to catch a slip: a mature palm takes up about 60-190 L a day in the UAE.
  const typed = readDraft(shown);
  const perPalm = typed.total != null && typed.palms ? typed.total / typed.palms : null;
  const odd = perPalm == null ? null : perPalm < 30 ? "low" : perPalm > 600 ? "high" : null;

  const change = (field: keyof Draft, value: string) => {
    onDraft({ ...shown, [field]: value });
    setState("idle");
    setError(null);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    const { total, palms } = readDraft(shown);
    if (total == null || palms == null || total / palms > 5000) {
      setError(p.currentInvalid);
      return;
    }
    setState("saving");
    setError(null);
    const { error: failure } = await supabase.from("plot_details").upsert({
      plot_id: plot.plot_id,
      palm_count: palms,
      current_litres_per_palm_day: total / palms,
      updated_at: new Date().toISOString(),
    });
    if (failure) {
      setError(explain(failure, dict));
      setState("idle");
    } else {
      await onSaved();
      setState("saved");
    }
  };

  return (
    <form onSubmit={save} className="space-y-2 rounded-md bg-white p-3 ring-1 ring-stone-200">
      <p className="text-sm font-medium text-stone-900">{p.currentAsk}</p>
      <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm">{p.currentTotal}</span>
          <input type="number" min={0} step="any" inputMode="decimal" required value={shown.total} onChange={(e) => change("total", e.target.value)} className={inputClass} />
        </label>
        <label className="space-y-1">
          <span className="text-sm">{p.palmCount}</span>
          <input type="number" min={1} max={100000} inputMode="numeric" required value={shown.palms} onChange={(e) => change("palms", e.target.value)} className={inputClass} />
        </label>
      </fieldset>
      {perPalm != null && (
        <p className="text-sm text-stone-600">{fill(p.currentPerPalm, { litres: formatNumber(Math.round(perPalm * 10) / 10, lang, perPalm < 10 ? 1 : 0) })}</p>
      )}
      {odd && <Notice tone="warning">{odd === "low" ? p.currentTooLow : p.currentTooHigh}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={state === "saving"} className={buttonClass.secondary}>
            {state === "saving" ? dict.common.saving : dict.common.save}
          </button>
          {draft && (
            <button type="button" onClick={() => onDraft(null)} className="text-sm text-stone-600 underline">
              {p.currentReset}
            </button>
          )}
          {draft && <span className="text-sm text-amber-800">{p.currentUnsaved}</span>}
          {state === "saved" && !draft && <span role="status" className="text-sm text-emerald-800">✓ {dict.common.saved}</span>}
        </div>
      )}
    </form>
  );
}

function DetailsForm({ plot, dict, onSaved }: { plot: MyPlot; dict: Dictionary; onSaved: () => void }) {
  const t = dict.plot;
  const canEdit = plot.role === "owner";
  const [palms, setPalms] = useState(plot.palm_count?.toString() ?? "");
  const [irrigation, setIrrigation] = useState<Irrigation | "">(plot.irrigation_type ?? "");
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase) return;
    setState("saving");
    setError(null);
    const { error: failure } = await supabase.from("plot_details").upsert({
      plot_id: plot.plot_id,
      palm_count: palms ? Number(palms) : null,
      irrigation_type: irrigation || null,
      updated_at: new Date().toISOString(),
    });
    if (failure) {
      setError(explain(failure, dict));
      setState("idle");
    } else {
      setState("saved");
      onSaved();
    }
  };

  return (
    <Card>
      <form onSubmit={save} className="space-y-3">
        <div>
          <h2 className="font-semibold">{t.details}</h2>
          <p className="text-sm text-stone-600">{t.detailsHint}</p>
        </div>
        <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.palmCount}</span>
            <input type="number" min={1} max={100000} inputMode="numeric" value={palms} onChange={(e) => { setPalms(e.target.value); setState("idle"); }} className={inputClass} />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.irrigationType}</span>
            <select value={irrigation} onChange={(e) => { setIrrigation(e.target.value as Irrigation | ""); setState("idle"); }} className={inputClass}>
              <option value="">{dict.common.notSet}</option>
              {IRRIGATION.map((value) => (
                <option key={value} value={value}>
                  {dict.common.irrigation[value]}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        {error && <Notice tone="error">{error}</Notice>}
        {canEdit && (
          <div className="flex items-center gap-3">
            <button type="submit" disabled={state === "saving"} className={buttonClass.primary}>
              {state === "saving" ? dict.common.saving : dict.common.save}
            </button>
            {state === "saved" && <span role="status" className="text-sm text-emerald-800">✓ {dict.common.saved}</span>}
          </div>
        )}
      </form>
    </Card>
  );
}

function Readings({ plotId, lang, dict }: { plotId: string; lang: Locale; dict: Dictionary }) {
  const t = dict.plot;
  const readings = useSWR(["readings", plotId], ([, id]) => fetchReadings(id));
  const list = readings.data ?? [];
  const value = (n: number | null) => (n == null ? "—" : formatNumber(n, lang, 2));
  return (
    <Card className="space-y-2">
      <h2 className="font-semibold">{t.readings}</h2>
      {readings.error && <Notice tone="error">{explain(readings.error, dict)}</Notice>}
      {list.length === 0 ? (
        <p className="text-sm text-stone-600">{readings.isLoading ? dict.common.loading : t.readingsNone}</p>
      ) : (
        <>
          <p className="text-sm text-stone-600">{fill(t.lastImage, { date: formatDate(list[0].scene_date, lang) })}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-stone-500">
                  <th className="py-1 text-start font-medium">{t.imageDate}</th>
                  <th className="py-1 text-start font-medium">{t.ndvi}</th>
                  <th className="py-1 text-start font-medium">{t.ndmi}</th>
                  <th className="py-1 text-start font-medium">{t.mndwi}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((reading) => (
                  <tr key={reading.scene_id} className="border-t border-stone-100">
                    <td className="py-1.5">{formatDate(reading.scene_date, lang)}</td>
                    <td className="py-1.5">{value(reading.ndvi)}</td>
                    <td className="py-1.5">{value(reading.ndmi)}</td>
                    <td className="py-1.5">{value(reading.mndwi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

function Workers({ plotId, dict }: { plotId: string; dict: Dictionary }) {
  const t = dict.plot;
  const people = useSWR(["people", plotId], ([, id]) => fetchPeople(id));
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const workers = (people.data ?? []).filter((person) => person.role === "worker");

  const add = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !email.trim()) return;
    setBusy(true);
    const { error: failure } = await supabase.rpc("add_plot_worker", { plot: plotId, worker_email: email.trim() });
    setBusy(false);
    setError(failure ? explain(failure, dict) : null);
    if (!failure) setEmail("");
    people.mutate();
  };
  const remove = async (userId: string) => {
    if (!supabase) return;
    const { error: failure } = await supabase.rpc("remove_plot_worker", { plot: plotId, worker: userId });
    setError(failure ? explain(failure, dict) : null);
    people.mutate();
  };

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-semibold">{t.workers}</h2>
        <p className="text-sm text-stone-600">{t.workersHint}</p>
      </div>
      {workers.length === 0 ? (
        <p className="text-sm text-stone-600">{t.noWorkers}</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {workers.map((worker) => (
            <li key={worker.user_id} className="flex items-center justify-between gap-2 py-2">
              <span dir="ltr">{worker.email}</span>
              <button type="button" onClick={() => remove(worker.user_id)} className={buttonClass.danger}>
                {t.remove}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <label className="sr-only" htmlFor="worker-email">{t.workerEmail}</label>
        <input
          id="worker-email"
          type="email"
          dir="ltr"
          placeholder={t.workerEmail}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <button type="submit" disabled={busy} className={buttonClass.secondary}>
          {t.addWorker}
        </button>
      </form>
      {error && <Notice tone="error">{error}</Notice>}
    </Card>
  );
}
