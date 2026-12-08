"use client";

import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fill, formatNumber } from "@/lib/format";
import type { MyPlot } from "@/lib/types";
import { roundLitres } from "@/lib/waterZones";

/** Litres for the whole plot from an amount per palm. */
export const plotLitres = (perPalm: number, palms: number) => roundLitres(perPalm * palms);

/** What the whole plot gets a day now, if the owner has told us. */
export const nowLitres = (plot: Pick<MyPlot, "current_litres_per_palm_day" | "palm_count">) =>
  plot.current_litres_per_palm_day != null && plot.palm_count ? plot.current_litres_per_palm_day * plot.palm_count : null;

/** "(6,000 L more)" next to a new amount: up in orange, down in blue. */
export function Change({ from, to, lang, dict }: { from: number; to: number; lang: Locale; dict: Dictionary }) {
  const diff = roundLitres(Math.abs(to - from));
  if (diff === 0) return <span className="ms-1 text-xs text-stone-500">({dict.plot.noChange})</span>;
  const text = fill(dict.plot.litres, { litres: formatNumber(diff, lang) });
  return (
    <span className={`ms-1 text-xs font-medium ${to > from ? "text-orange-700" : "text-sky-700"}`}>
      ({fill(to > from ? dict.plot.more : dict.plot.less, { litres: text })})
    </span>
  );
}

/** Today's amount for the whole plot, and the change from what it gets now. */
export function PlotAmount({ plot, perPalm, lang, dict }: { plot: Pick<MyPlot, "current_litres_per_palm_day" | "palm_count">; perPalm: number; lang: Locale; dict: Dictionary }) {
  if (!plot.palm_count) return <>{fill(dict.plot.todayAmount, { litres: formatNumber(perPalm, lang) })}</>;
  const total = plotLitres(perPalm, plot.palm_count);
  const now = nowLitres(plot);
  return (
    <>
      {fill(dict.plot.plotAmount, { litres: formatNumber(total, lang) })}
      {now != null && <Change from={now} to={total} lang={lang} dict={dict} />}
    </>
  );
}
