"use client";

import Link from "next/link";
import { useState } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchMyRequests } from "@/lib/data";
import { explain } from "@/lib/errors";
import { fill, formatDate, formatNumber, hectares } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { PlotRequest } from "@/lib/types";
import { useAuth } from "../auth/AuthProvider";
import { buttonClass, Card, Notice, plotColours, Spinner, StatusPill, Swatch } from "../ui";
import { PlotAmount } from "./PlotLitres";
import { useFarm } from "./useFarm";

export function MyPlotsView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.my;
  const { user } = useAuth();
  const { today, plots, needs, logs, alerts } = useFarm();
  const requests = useSWR(user ? ["my-requests", user.id] : null, ([, id]) => fetchMyRequests(id));
  const [error, setError] = useState<string | null>(null);

  const withdraw = async (request: PlotRequest) => {
    if (!supabase || !window.confirm(fill(t.withdrawConfirm, { number: request.plot_number }))) return;
    const { error: failure } = await supabase.rpc("withdraw_plot_request", { request_id: request.id });
    setError(failure ? explain(failure, dict) : null);
    requests.mutate();
  };

  if (plots.isLoading || requests.isLoading) return <Spinner label={dict.common.loading} />;
  const loadError = plots.error ?? requests.error;

  // Water saved: each Done against what the palms got before the schedule.
  const plotList = plots.data ?? [];
  let before = 0;
  let after = 0;
  const days = new Set<string>();
  for (const log of logs.data ?? []) {
    days.add(log.day);
    const plot = plotList.find((item) => item.plot_id === log.plot_id);
    if (!plot?.current_litres_per_palm_day || !plot.palm_count || log.litres_per_palm == null) continue;
    before += plot.current_litres_per_palm_day * plot.palm_count;
    after += log.litres_per_palm * plot.palm_count;
  }
  const savedPercent = before > 0 ? Math.round(((before - after) / before) * 100) : null;
  const newAlerts = (alerts.data ?? []).filter((alert) => !alert.seen_at).length;
  const todayNeed = (plotId: string) => (needs.data ?? []).find((need) => need.plot_id === plotId && need.day === today);

  return (
    <div className="space-y-8">
      {loadError && <Notice tone="error">{explain(loadError, dict)}</Notice>}
      {error && <Notice tone="error">{error}</Notice>}

      {plotList.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Card>
            <p className="text-sm text-stone-600">{t.savedWeek}</p>
            <p className="mt-1 text-3xl font-semibold text-emerald-800">{savedPercent == null ? "—" : `${formatNumber(savedPercent, lang)}%`}</p>
            <p className="mt-1 text-xs text-stone-500">
              {savedPercent == null ? t.savedWeekHint : `${formatNumber(Math.max(0, before - after), lang)} ${dict.common.litres} · ${t.savedWeekHint}`}
            </p>
          </Card>
          <Card>
            <p className="text-sm text-stone-600">{t.followed}</p>
            <p className="mt-1 text-3xl font-semibold text-stone-900">{formatNumber(days.size, lang)} / 7</p>
          </Card>
          <Card>
            <p className="text-sm text-stone-600">{t.openAlerts}</p>
            <p className={`mt-1 text-3xl font-semibold ${newAlerts ? "text-amber-700" : "text-stone-900"}`}>{formatNumber(newAlerts, lang)}</p>
            {newAlerts > 0 && (
              <Link href={`/${lang}/alerts`} className="text-sm text-emerald-800 underline">
                {dict.nav.alerts}
              </Link>
            )}
          </Card>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">{t.plotsTitle}</h2>
        {plotList.length === 0 ? (
          <div className="space-y-3">
            <p className="text-stone-600">{t.noPlots}</p>
            <div className="flex flex-wrap gap-2">
              <Link href={`/${lang}/map`} className={buttonClass.secondary}>
                {dict.home.cta}
              </Link>
              <Link href={`/${lang}/add-land`} className={buttonClass.secondary}>
                {dict.dashboard.addLand}
              </Link>
            </div>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {plotList.map((plot) => {
              const need = todayNeed(plot.plot_id);
              return (
                <li key={plot.plot_id}>
                  <Card className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 font-semibold">
                        <Swatch colour={plotColours.taken} />
                        {fill(dict.map.plot, { number: plot.number })}
                        <span className="text-xs font-normal text-stone-500" dir="ltr">{plot.code}</span>
                      </p>
                      <p className="mt-1 text-sm text-stone-600">
                        {t.role[plot.role]} · {hectares(plot.area_m2, lang)} {dict.common.hectares}
                        {plot.palm_count ? ` · ${formatNumber(plot.palm_count, lang)} ${dict.common.palms}` : ""}
                      </p>
                      <p className="mt-1 text-sm text-emerald-900">
                        {need ? <PlotAmount plot={plot} perPalm={need.litres_per_palm} lang={lang} dict={dict} /> : dict.today.noAmount}
                      </p>
                    </div>
                    <Link href={`/${lang}/plot?code=${plot.code}`} className={buttonClass.small}>
                      {t.open}
                    </Link>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-stone-900">{t.requestsTitle}</h2>
        {(requests.data ?? []).length === 0 ? (
          <p className="text-stone-600">{t.noRequests}</p>
        ) : (
          <ul className="space-y-2">
            {(requests.data ?? []).map((request) => (
              <li key={request.id}>
                <Card className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      <Swatch colour={request.status === "pending" ? plotColours.pending : request.status === "approved" ? plotColours.taken : plotColours.available} />
                      {fill(dict.map.plot, { number: request.plot_number })}
                      <StatusPill status={request.status} label={dict.common.requestStatus[request.status]} />
                    </p>
                    <p className="text-sm text-stone-600">{fill(t.sentOn, { date: formatDate(request.created_at, lang, true) })}</p>
                    {request.decision_reason && (
                      <p className="text-sm text-red-800">{fill(t.reason, { reason: request.decision_reason })}</p>
                    )}
                  </div>
                  {request.status === "pending" && (
                    <button type="button" onClick={() => withdraw(request)} className={buttonClass.danger}>
                      {t.withdraw}
                    </button>
                  )}
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
