"use client";

import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fill, formatDate, formatNumber } from "@/lib/format";
import { litresPerPalm, type WeatherDay } from "@/lib/openMeteo";
import type { MyPlot } from "@/lib/types";
import { roundLitres } from "@/lib/waterZones";
import { Card } from "../ui";

type Props = {
  plot: MyPlot;
  /** Palms on the page: typed or saved. */
  palms: number | null;
  /** What the whole plot gets a day now: typed or saved. */
  nowTotal: number | null;
  days: WeatherDay[] | undefined;
  loading: boolean;
  failed: boolean;
  today: string;
  lang: Locale;
  dict: Dictionary;
};

const number = (value: number | null, lang: Locale, digits = 1) => (value == null ? "—" : formatNumber(value, lang, digits));

/** Open-Meteo at the plot, day by day: the last week, today and the week ahead. */
export function WeatherTable({ plot, palms, nowTotal, days, loading, failed, today, lang, dict }: Props) {
  const t = dict.weather;
  const now = days?.find((d) => d.day === today);
  const past = (days ?? []).filter((d) => d.day < today && d.et0 != null).map((d) => d.et0 as number);
  const weekMean = past.length ? past.reduce((sum, v) => sum + v, 0) / past.length : null;
  const need = (et0: number | null) => (palms && et0 != null ? roundLitres(litresPerPalm(et0, plot.area_m2, palms) * palms) : null);

  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-semibold">{t.title}</h2>
        <p className="text-sm text-stone-600">{t.lead}</p>
      </div>

      {loading && <p className="text-sm text-stone-500">{t.loading}</p>}
      {failed && <p className="text-sm text-red-700">{t.failed}</p>}

      {now && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <dt className="text-xs text-stone-500">{t.et0Today}</dt>
            <dd className="text-xl font-semibold text-stone-900" dir="ltr">{fill(t.mm, { value: number(now.et0, lang) })}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">{t.et0Week}</dt>
            <dd className="text-xl font-semibold text-stone-900" dir="ltr">{fill(t.mm, { value: number(weekMean, lang) })}</dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">{t.heat}</dt>
            <dd className="text-xl font-semibold text-stone-900" dir="ltr">
              {fill(t.range, { low: number(now.tmin, lang), high: number(now.tmax, lang) })}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-stone-500">{t.rain}</dt>
            <dd className="text-xl font-semibold text-stone-900" dir="ltr">{fill(t.mm, { value: number(now.rain, lang) })}</dd>
          </div>
        </dl>
      )}

      {days && days.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs text-stone-500">
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colDay}</th>
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colEt0}</th>
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colHigh}</th>
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colLow}</th>
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colRain}</th>
                <th scope="col" className="pb-2 pe-3 text-start font-medium">{t.colPlot}</th>
                {nowTotal != null && <th scope="col" className="pb-2 text-start font-medium">{t.colVersusNow}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {days.map((d) => {
                const isToday = d.day === today;
                const litres = need(d.et0);
                const diff = litres != null && nowTotal != null ? roundLitres(litres - nowTotal) : null;
                return (
                  <tr key={d.day} className={isToday ? "bg-emerald-50 font-medium" : d.isForecast ? "" : "text-stone-500"}>
                    <th scope="row" className="py-1.5 pe-3 text-start font-normal whitespace-nowrap">
                      {formatDate(d.day, lang)}
                      {isToday ? ` · ${t.today}` : d.isForecast ? ` · ${t.forecast}` : ""}
                    </th>
                    <td className="py-1.5 pe-3" dir="ltr">{number(d.et0, lang)}</td>
                    <td className="py-1.5 pe-3" dir="ltr">{number(d.tmax, lang)}</td>
                    <td className="py-1.5 pe-3" dir="ltr">{number(d.tmin, lang)}</td>
                    <td className="py-1.5 pe-3" dir="ltr">{number(d.rain, lang)}</td>
                    <td className="py-1.5 pe-3" dir="ltr">{litres == null ? "—" : formatNumber(litres, lang)}</td>
                    {nowTotal != null && (
                      <td className="py-1.5" dir="ltr">
                        {diff == null ? "—" : (
                          <span className={diff > 0 ? "text-orange-700" : diff < 0 ? "text-sky-700" : ""}>
                            {diff > 0 ? "+" : diff < 0 ? "−" : ""}
                            {formatNumber(Math.abs(diff), lang)}
                          </span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-stone-600">{palms ? t.note : t.noPalms}</p>
    </Card>
  );
}
