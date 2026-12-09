"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchDashboardSummary, fetchJobStatus, fetchOverview, fetchRequests, fetchZones, type Et0Day } from "@/lib/data";
import { explain } from "@/lib/errors";
import { addDays, fill, formatDate, formatNumber, hectares, uaeToday } from "@/lib/format";
import type { Alert, OverviewRow } from "@/lib/types";
import { nowLitres, plotLitres } from "../farm/PlotLitres";
import { Notice, Spinner } from "../ui";

type Row = OverviewRow & {
  need: number | null;
  now: number | null;
  doneToday: boolean;
  alert: Pick<Alert, "kind" | "scene_date"> | null;
};
type Filter = "all" | "notWatered" | "alerts";

const box = "rounded-2xl border border-stone-200 bg-white p-5";

/** The control panel's first page: the state of every plot and the water it needs, at a glance. */
export function HomePanel({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard.home;
  const today = uaeToday();
  const overview = useSWR("overview", fetchOverview);
  const summary = useSWR(["dashboard-summary", today], ([, day]) => fetchDashboardSummary(day, addDays(day, -6), addDays(day, 6)));
  const pending = useSWR(["requests", true], ([, onlyPending]) => fetchRequests(onlyPending));
  const zones = useSWR("zones", fetchZones);
  const job = useSWR("job-status", fetchJobStatus);

  const failure = overview.error ?? summary.error ?? pending.error ?? zones.error ?? job.error;
  if (failure) return <Notice tone="error">{explain(failure, dict)}</Notice>;
  if (!overview.data || !summary.data || !pending.data || !zones.data) return <Spinner label={dict.common.loading} />;
  const info = summary.data;

  const n = (value: number, digits = 0) => formatNumber(value, lang, digits);
  const rows: Row[] = overview.data.map((row) => ({
    ...row,
    need: row.palm_count && row.today_litres != null ? plotLitres(row.today_litres, row.palm_count) : null,
    now: nowLitres(row),
    doneToday: row.last_done === today,
    alert: info.alerts.find((alert) => alert.plot_id === row.plot_id) ?? null,
  }));
  const codeOf = new Map(rows.map((row) => [row.plot_id, row.code]));

  // Water for the plots whose need and current amount are both known.
  const known = rows.filter((row) => row.need != null && row.now != null);
  const needSum = known.reduce((sum, row) => sum + (row.need as number), 0);
  const nowSum = known.reduce((sum, row) => sum + (row.now as number), 0);
  const saving = nowSum - needSum;
  const done = rows.filter((row) => row.doneToday).length;
  const free = info.plots.filter((plot) => plot.status === "available").length;

  const plotAlerts = info.alerts.filter((alert) => codeOf.has(alert.plot_id));
  const attention: ReactNode[] = [
    ...plotAlerts.map((alert) =>
        fill(alert.kind === "over_watering" ? t.overWatering : t.drySoil, {
          code: codeOf.get(alert.plot_id) as string,
          date: formatDate(alert.scene_date, lang),
        }),
      ),
    ...rows
      .filter((row) => row.need != null && row.now != null && (row.now as number) > (row.need as number) * 1.5)
      .map((row) => fill(t.tooMuch, { code: row.code, percent: n(Math.round(((row.now as number) / (row.need as number) - 1) * 100)) })),
  ];
  const noPalms = rows.filter((row) => !row.palm_count).length;
  if (noPalms) attention.push(fill(t.noPalms, { count: n(noPalms) }));

  const et0Today = info.et0.find((day) => day.day === today)?.et0 ?? null;
  const past = info.et0.filter((day) => day.day < today);
  const et0Week = past.length ? past.reduce((sum, day) => sum + day.et0, 0) / past.length : null;

  return (
    <div className="space-y-5">
      {/* The four numbers that matter most. */}
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className={box}>
          <p className="text-sm text-stone-500">{t.confirmed}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {n(rows.length)} <span className="text-base font-normal text-stone-400">{fill(t.ofTotal, { total: n(info.plots.length) })}</span>
          </p>
          <Bar value={rows.length} max={info.plots.length} />
          <p className="mt-2 text-xs text-stone-500">{fill(t.free, { count: n(free) })}</p>
        </div>

        <div className={box}>
          <p className="text-sm text-stone-500">{t.pending}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{n(pending.data.length)}</p>
          {pending.data.length ? (
            <RequestsLink dict={dict} />
          ) : (
            <p className="mt-3 inline-flex rounded-full bg-emerald-50 px-2 py-1 text-xs font-medium text-emerald-800">✓ {t.allReviewed}</p>
          )}
        </div>

        <div className="rounded-2xl border border-emerald-800 bg-emerald-900 p-5 text-white">
          {known.length === 0 ? (
            <>
              <p className="text-sm text-emerald-200">{t.needAll}</p>
              <p className="mt-3 text-sm text-emerald-100">{t.noAmounts}</p>
            </>
          ) : saving > 0 ? (
            <>
              <p className="text-sm text-emerald-200">{t.saving}</p>
              <p className="mt-2 text-3xl font-semibold tabular-nums">
                {n(saving)} <span className="text-base font-normal text-emerald-200">{dict.common.litres}</span>
              </p>
              <p className="mt-3 text-xs leading-5 text-emerald-100">
                {fill(t.savingBody, { need: n(needSum), now: n(nowSum), count: n(known.length), percent: n(Math.round((saving / nowSum) * 100)) })}
              </p>
            </>
          ) : (
            <>
              <p className="text-sm text-emerald-200">{t.needAll}</p>
              <p className="mt-2 text-3xl font-semibold tabular-nums">
                {n(needSum)} <span className="text-base font-normal text-emerald-200">{dict.common.litres}</span>
              </p>
              <p className="mt-3 text-xs text-emerald-100">{fill(t.needAllBody, { count: n(known.length) })}</p>
            </>
          )}
        </div>

        <div className={box}>
          <p className="text-sm text-stone-500">{t.done}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">
            {n(done)} <span className="text-base font-normal text-stone-400">{fill(t.doneOf, { total: n(rows.length) })}</span>
          </p>
          <Bar value={done} max={rows.length} />
          <p className="mt-2 text-xs text-stone-500">
            {rows.length - done ? fill(t.notDone, { count: n(rows.length - done) }) : t.allDone}
          </p>
        </div>
      </section>

      {/* Weather, zones and what needs a look. */}
      <section className="grid gap-4 xl:grid-cols-3">
        <div className={`${box} xl:col-span-2`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold">{t.chartTitle}</h2>
              <p className="mt-1 text-xs text-stone-500">{t.chartLead}</p>
            </div>
            <div className="flex gap-3 text-xs text-stone-600">
              <Legend color="bg-emerald-700" label={t.chartPast} />
              <Legend color="bg-amber-500" label={t.chartToday} />
              <Legend color="bg-emerald-200" label={t.chartForecast} />
            </div>
          </div>
          {info.et0.length ? (
            <Et0Chart days={info.et0} today={today} todayLabel={t.chartToday} lang={lang} />
          ) : (
            <p className="mt-6 text-sm text-stone-500">{t.chartNone}</p>
          )}
        </div>

        <div className="space-y-4">
          <div className={box}>
            <h2 className="font-semibold">{t.zones}</h2>
            <ul className="mt-4 space-y-4 text-sm">
              {zones.data.map((zone) => {
                const inZone = info.plots.filter((plot) => plot.zone_id === zone.id);
                const taken = inZone.filter((plot) => plot.status === "taken").length;
                return (
                  <li key={zone.id}>
                    <div className="flex justify-between gap-2">
                      <span>
                        <bdi className="font-semibold">{zone.code}</bdi> · {lang === "ar" ? zone.name_ar : zone.name_en}
                      </span>
                      <span className="tabular-nums text-stone-500">
                        {n(taken)} / {n(inZone.length)}
                      </span>
                    </div>
                    <Bar value={taken} max={inZone.length} />
                  </li>
                );
              })}
            </ul>
          </div>

          <div className={attention.length ? "rounded-2xl border border-amber-300 bg-amber-50 p-5" : box}>
            <h2 className={`font-semibold ${attention.length ? "text-amber-900" : ""}`}>{t.attention}</h2>
            {attention.length ? (
              <ul className="mt-3 space-y-2.5 text-sm text-stone-700">
                {attention.slice(0, 5).map((text, index) => (
                  <li key={index} className="flex gap-2">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${index < plotAlerts.length ? "bg-red-600" : "bg-amber-500"}`} />
                    <span>{text}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-stone-600">✓ {t.allGood}</p>
            )}
          </div>
        </div>
      </section>

      <PlotsTable rows={rows} lang={lang} dict={dict} />

      {/* Where the numbers come from, and how fresh they are. */}
      <section className="grid gap-4 text-sm md:grid-cols-3">
        <div className={`${box} flex items-center gap-3 p-4`}>
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${job.data?.lastWeather ? "bg-emerald-500" : "bg-stone-300"}`} />
          <div>
            <p className="font-semibold">{t.job}</p>
            <p className="text-xs text-stone-500">
              {job.data?.lastWeather ? fill(t.jobLast, { date: formatDate(job.data.lastWeather, lang) }) : t.jobNever}
            </p>
          </div>
        </div>
        <div className={`${box} flex items-center gap-3 p-4`}>
          <Source name="Open-Meteo" className="bg-sky-50 text-sky-800" />
          <div>
            <p className="font-semibold">{et0Today != null ? fill(t.et0Today, { mm: n(et0Today, 1) }) : "—"}</p>
            {et0Week != null && <p className="text-xs text-stone-500">{fill(t.et0Week, { mm: n(et0Week, 1) })}</p>}
          </div>
        </div>
        <div className={`${box} flex items-center gap-3 p-4`}>
          <Source name="Sentinel-2" className="bg-emerald-50 text-emerald-800" />
          <p className="font-semibold">
            {job.data?.lastReading ? fill(t.lastImage, { date: formatDate(job.data.lastReading, lang) }) : t.noImage}
          </p>
        </div>
      </section>
    </div>
  );
}

function RequestsLink({ dict }: { dict: Dictionary }) {
  const pathname = usePathname();
  return (
    <Link href={`${pathname}?tab=requests`} replace scroll={false} className="mt-3 inline-flex rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200">
      {dict.dashboard.home.reviewNow}
    </Link>
  );
}

function Bar({ value, max }: { value: number; max: number }) {
  const width = max ? Math.max((value / max) * 100, value ? 3 : 0) : 0;
  return (
    <div className="mt-3 h-2 rounded-full bg-stone-100">
      <div className="h-2 rounded-full bg-emerald-700" style={{ width: `${width}%` }} />
    </div>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className={`h-2.5 w-2.5 rounded-sm ${color}`} />
      {label}
    </span>
  );
}

function Source({ name, className }: { name: string; className: string }) {
  return (
    <span dir="ltr" className={`shrink-0 rounded-md px-2 py-1 text-xs font-semibold ${className}`}>
      {name}
    </span>
  );
}

/** One bar a day, oldest first, left to right in both languages like any time axis. */
function Et0Chart({ days, today, todayLabel, lang }: { days: Et0Day[]; today: string; todayLabel: string; lang: Locale }) {
  const top = Math.max(...days.map((day) => day.et0), 1) * 1.15;
  return (
    <div dir="ltr" className="mt-5">
      <div className="flex h-48 items-end gap-1.5 sm:gap-2">
        {days.map((day) => {
          const color = day.day === today ? "bg-amber-500" : day.forecast ? "bg-emerald-200" : "bg-emerald-700";
          return (
            <div key={day.day} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] font-medium tabular-nums text-stone-600">{formatNumber(day.et0, lang, 1)}</span>
              <div className={`w-full rounded-t-md ${color}`} style={{ height: `${(day.et0 / top) * 100}%` }} />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-1.5 text-center text-[11px] text-stone-500 sm:gap-2">
        {days.map((day) => (
          <span key={day.day} className={`flex-1 tabular-nums ${day.day === today ? "font-semibold text-amber-700" : ""}`}>
            {day.day === today ? todayLabel : `${Number(day.day.slice(8))}/${Number(day.day.slice(5, 7))}`}
          </span>
        ))}
      </div>
    </div>
  );
}

function PlotsTable({ rows, lang, dict }: { rows: Row[]; lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard.home;
  const [filter, setFilter] = useState<Filter>("all");
  const [text, setText] = useState("");
  const n = (value: number) => formatNumber(value, lang);
  const litres = (value: number) => fill(dict.plot.litres, { litres: n(value) });

  const counts: Record<Filter, number> = {
    all: rows.length,
    notWatered: rows.filter((row) => !row.doneToday).length,
    alerts: rows.filter((row) => row.alert).length,
  };
  const wanted = text.trim().toLowerCase();
  const shown = rows
    .filter((row) => (filter === "notWatered" ? !row.doneToday : filter === "alerts" ? row.alert : true))
    .filter((row) => !wanted || [row.code, row.owner_name ?? "", row.owner_email ?? ""].some((value) => value.toLowerCase().includes(wanted)))
    // Plots with an alert first, then those with an amount, then the rest.
    .sort((a, b) => Number(!!b.alert) - Number(!!a.alert) || Number(b.need != null) - Number(a.need != null) || a.code.localeCompare(b.code));

  const headings = [t.colPlot, t.colOwner, t.colPalms, t.colIrrigation, t.colNow, t.colNeed, t.colDiff, t.colDone, t.colStatus];

  return (
    <section className="rounded-2xl border border-stone-200 bg-white">
      <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-5">
        <div>
          <h2 className="font-semibold">{t.plotsTitle}</h2>
          <p className="mt-1 text-xs text-stone-500">{t.plotsLead}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={t.search}
            aria-label={t.search}
            className="w-56 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-sm"
          />
          {(["all", "notWatered", "alerts"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full px-3 py-1.5 font-medium ${filter === value ? "bg-emerald-800 text-white" : "border border-stone-300 text-stone-600 hover:bg-stone-50"}`}
            >
              {value === "all" ? t.filterAll : value === "notWatered" ? t.filterNotWatered : t.filterAlerts} {n(counts[value])}
            </button>
          ))}
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-stone-600">{t.none}</p>
      ) : shown.length === 0 ? (
        <p className="px-5 py-6 text-sm text-stone-600">{t.noMatch}</p>
      ) : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="border-y border-stone-200 bg-stone-50 text-xs text-stone-500">
              <tr>
                {headings.map((heading) => (
                  <th key={heading} className="px-3 py-2.5 text-start font-medium first:ps-5 last:pe-5">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {shown.map((row) => (
                <tr key={row.plot_id} className={row.alert ? "bg-red-50/40" : ""}>
                  <td className="px-3 py-3 ps-5">
                    <bdi className="font-semibold">{row.code}</bdi>
                    <p className="text-xs text-stone-500">
                      {hectares(row.area_m2, lang)} {dict.common.hectares}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    <span className="block" dir="auto">{row.owner_name ?? "—"}</span>
                    <span className="block text-xs text-stone-500" dir="ltr">{row.owner_email}</span>
                  </td>
                  <td className="px-3 py-3 tabular-nums">{row.palm_count ? n(row.palm_count) : "—"}</td>
                  <td className="px-3 py-3">{row.irrigation_type ? dict.common.irrigation[row.irrigation_type] : "—"}</td>
                  {row.need == null ? (
                    <td colSpan={3} className="px-3 py-3 text-stone-400">{t.missing}</td>
                  ) : (
                    <>
                      <td className="px-3 py-3 tabular-nums">{row.now != null ? litres(row.now) : "—"}</td>
                      <td className="px-3 py-3 font-semibold tabular-nums">{litres(row.need)}</td>
                      <td className="px-3 py-3">
                        {row.now != null && row.now > 0 ? <Diff from={row.now} to={row.need} lang={lang} /> : "—"}
                      </td>
                    </>
                  )}
                  <td className={`px-3 py-3 ${row.doneToday ? "text-emerald-800" : ""}`}>
                    {row.doneToday ? t.today2 : row.last_done ? formatDate(row.last_done, lang) : <span className="text-stone-400">—</span>}
                  </td>
                  <td className="px-3 py-3 pe-5">
                    <Status row={row} dict={dict} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** +12% in orange when the plot needs more than it gets, −66% in blue when less. */
function Diff({ from, to, lang }: { from: number; to: number; lang: Locale }) {
  const percent = Math.round((to / from - 1) * 100);
  if (percent === 0) return <span className="text-stone-500">0%</span>;
  return (
    <span dir="ltr" className={`rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${percent > 0 ? "bg-orange-100 text-orange-800" : "bg-sky-100 text-sky-800"}`}>
      {percent > 0 ? "+" : "−"}
      {formatNumber(Math.abs(percent), lang)}%
    </span>
  );
}

function Status({ row, dict }: { row: Row; dict: Dictionary }) {
  const t = dict.dashboard.home;
  const [text, style] = row.alert
    ? [dict.alerts[row.alert.kind], "bg-red-100 text-red-800"]
    : row.doneToday
      ? [t.watered, "bg-emerald-50 text-emerald-800"]
      : row.need == null
        ? [t.missingData, "bg-stone-100 text-stone-600"]
        : [t.notWatered, "bg-amber-100 text-amber-800"];
  return <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${style}`}>{text}</span>;
}
