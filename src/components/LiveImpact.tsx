"use client";

import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchWaterImpact } from "@/lib/data";
import { fill, formatDate, formatNumber } from "@/lib/format";

/** The water saved so far on the farms that use the app, from the database's totals. */
export function LiveImpact({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.home.impact;
  const { data } = useSWR("water-impact", fetchWaterImpact, { revalidateOnFocus: false });
  if (!data || data.waterings === 0) return null;

  const before = Number(data.litres_before);
  const saved = Math.max(0, before - Number(data.litres_given));
  const percent = before > 0 ? Math.round((saved / before) * 100) : 0;
  const items = [
    { value: `${formatNumber(saved, lang)} ${dict.common.litres}`, label: t.saved },
    { value: `${formatNumber(percent, lang)}%`, label: t.less },
    { value: formatNumber(data.waterings, lang), label: t.waterings },
    { value: formatNumber(data.palms, lang), label: fill(t.palms, { plots: formatNumber(data.plots, lang) }) },
  ];

  return (
    <section aria-labelledby="impact-title" className="border-b border-emerald-800 bg-emerald-950 text-white">
      <div className="mx-auto max-w-6xl px-4 py-10">
        <h2 id="impact-title" className="flex items-center gap-2 text-sm font-medium text-emerald-200">
          <span className="relative flex size-2.5" aria-hidden>
            <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex size-2.5 rounded-full bg-emerald-400" />
          </span>
          {data.since ? fill(t.title, { date: formatDate(data.since, lang) }) : t.titleNoDate}
        </h2>
        <dl className="mt-6 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((item) => (
            <div key={item.label} className="border-s-2 border-emerald-400/70 ps-4">
              <dt className="sr-only">{item.label}</dt>
              <dd className="text-3xl font-semibold tabular-nums text-emerald-300">{item.value}</dd>
              <dd className="mt-2 text-sm text-white/85">{item.label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-6 text-xs text-white/55">{t.how}</p>
      </div>
    </section>
  );
}
