"use client";

import Link from "next/link";
import { useState } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { explain } from "@/lib/errors";
import { fill, formatDate } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { buttonClass, Card, Notice, Spinner } from "../ui";
import { useFarm } from "./useFarm";

export function AlertsView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.alerts;
  const { plots, alerts } = useFarm();
  const [error, setError] = useState<string | null>(null);

  if (plots.isLoading || alerts.isLoading) return <Spinner label={dict.common.loading} />;
  const loadError = plots.error ?? alerts.error;
  if (loadError) return <Notice tone="error">{explain(loadError, dict)}</Notice>;
  const list = alerts.data ?? [];
  if (list.length === 0) return <p className="text-stone-600">{t.none}</p>;

  const markSeen = async (id: string) => {
    if (!supabase) return;
    const { error: failure } = await supabase.rpc("mark_alert_seen", { alert_id: id });
    setError(failure ? explain(failure, dict) : null);
    alerts.mutate();
  };

  return (
    <div className="space-y-3">
      {error && <Notice tone="error">{error}</Notice>}
      <ul className="space-y-3">
        {list.map((alert) => {
          const plot = (plots.data ?? []).find((item) => item.plot_id === alert.plot_id);
          const date = formatDate(alert.scene_date, lang);
          return (
            <li key={alert.id}>
              <Card className={alert.seen_at ? "opacity-70" : "border-sky-300 bg-sky-50"}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-semibold text-sky-950">{t[alert.kind]}</p>
                    {plot && (
                      <Link href={`/${lang}/plot?code=${plot.code}`} className="text-sm text-emerald-800 underline">
                        {fill(dict.map.plot, { number: plot.number })}
                      </Link>
                    )}
                    <p className="text-sm text-stone-700">
                      {fill(alert.kind === "over_watering" ? t.overWateringBody : t.drySoilBody, { date })}
                    </p>
                  </div>
                  {alert.seen_at ? (
                    <span className="text-sm text-stone-500">{t.seen}</span>
                  ) : (
                    <button type="button" onClick={() => markSeen(alert.id)} className={buttonClass.small}>
                      {t.markSeen}
                    </button>
                  )}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
