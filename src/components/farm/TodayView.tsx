"use client";

import Link from "next/link";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { explain } from "@/lib/errors";
import { fill, formatNumber } from "@/lib/format";
import { Card, Notice, Spinner } from "../ui";
import { DoneButton } from "./DoneButton";
import { PlotAmount } from "./PlotLitres";
import { useFarm } from "./useFarm";
import { WorkerMessage } from "./WorkerMessage";

export function TodayView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const { today, plots, needs, logs, userId } = useFarm();
  if (plots.isLoading) return <Spinner label={dict.common.loading} />;
  if (plots.error) return <Notice tone="error">{explain(plots.error, dict)}</Notice>;
  const list = plots.data ?? [];
  if (list.length === 0) return <p className="text-stone-600">{dict.today.none}</p>;

  return (
    <ul className="space-y-3">
      {list.map((plot) => {
        const need = (needs.data ?? []).find((item) => item.plot_id === plot.plot_id && item.day === today);
        const log = (logs.data ?? []).find((item) => item.plot_id === plot.plot_id && item.day === today);
        return (
          <li key={plot.plot_id}>
            <Card className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <Link href={`/${lang}/plot?code=${plot.code}`} className="font-semibold text-stone-900 underline-offset-2 hover:underline">
                  {fill(dict.map.plot, { number: plot.number })}
                </Link>
                <p className="mt-1 text-lg font-semibold text-emerald-900">
                  {need ? <PlotAmount plot={plot} perPalm={need.litres_per_palm} lang={lang} dict={dict} /> : dict.today.noAmount}
                </p>
                <p className="text-sm text-stone-600">
                  {plot.irrigation_type ? dict.common.irrigation[plot.irrigation_type] : dict.common.notSet}
                  {plot.palm_count ? ` · ${formatNumber(plot.palm_count, lang)} ${dict.common.palms}` : ""}
                </p>
              </div>
              <DoneButton
                plotId={plot.plot_id}
                litres={need?.litres_per_palm ?? null}
                log={log}
                userId={userId}
                dict={dict}
                onChange={() => logs.mutate()}
              />
              {need && (
                <div className="w-full border-t border-stone-100 pt-3">
                  <WorkerMessage number={plot.number} perPalm={need.litres_per_palm} palms={plot.palm_count} day={today} lang={lang} dict={dict} />
                </div>
              )}
            </Card>
          </li>
        );
      })}
    </ul>
  );
}
