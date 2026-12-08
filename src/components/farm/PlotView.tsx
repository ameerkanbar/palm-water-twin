"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchPeople, fetchReadings } from "@/lib/data";
import { explain } from "@/lib/errors";
import { addDays, fill, formatDate, formatNumber, hectares } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Irrigation, MyPlot } from "@/lib/types";
import { buttonClass, Card, inputClass, Notice, Spinner } from "../ui";
import { DoneButton } from "./DoneButton";
import { useFarm } from "./useFarm";

const IRRIGATION: Irrigation[] = ["drip", "flood", "bubbler"];

export function PlotView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.plot;
  const code = useSearchParams().get("code");
  const { today, plots, needs, logs, alerts, userId } = useFarm();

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

  const plotNeeds = (needs.data ?? []).filter((need) => need.plot_id === plot.plot_id);
  const todayNeed = plotNeeds.find((need) => need.day === today);
  const week = plotNeeds.filter((need) => need.day >= today && need.day <= addDays(today, 6));
  const plotLogs = (logs.data ?? []).filter((log) => log.plot_id === plot.plot_id);
  const todayLog = plotLogs.find((log) => log.day === today);
  const plotAlerts = (alerts.data ?? []).filter((alert) => alert.plot_id === plot.plot_id);

  const message = [
    fill(t.weekMessage, { code: plot.code, from: formatDate(today, lang), to: formatDate(addDays(today, 6), lang) }),
    ...week.map((need) => `${formatDate(need.day, lang)}: ${fill(t.todayAmount, { litres: formatNumber(need.litres_per_palm, lang) })}`),
  ].join("\n");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link href={`/${lang}/my`} className="text-sm text-emerald-800 underline">
            {lang === "ar" ? "→" : "←"} {t.back}
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-stone-900">{fill(dict.map.plot, { number: plot.number })}</h1>
          <p className="text-sm text-stone-600">
            <span dir="ltr">{plot.code}</span> · {hectares(plot.area_m2, lang)} {dict.common.hectares} · {dict.my.role[plot.role]}
          </p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="space-y-3">
          <h2 className="font-semibold">{t.today}</h2>
          <p className="text-3xl font-semibold text-emerald-900">
            {todayNeed ? fill(t.todayAmount, { litres: formatNumber(todayNeed.litres_per_palm, lang) }) : "—"}
          </p>
          {!todayNeed && <p className="text-sm text-stone-600">{t.todayNone}</p>}
          <DoneButton
            plotId={plot.plot_id}
            litres={todayNeed?.litres_per_palm ?? null}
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
                  <li key={need.day} className="flex justify-between py-1.5">
                    <span>{formatDate(need.day, lang)}</span>
                    <span className="font-medium">{fill(t.todayAmount, { litres: formatNumber(need.litres_per_palm, lang) })}</span>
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

      <DetailsForm key={plot.plot_id} plot={plot} dict={dict} onSaved={() => plots.mutate()} />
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
                    {log.litres_per_palm != null ? fill(t.todayAmount, { litres: formatNumber(log.litres_per_palm, lang) }) : "✓"}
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

function DetailsForm({ plot, dict, onSaved }: { plot: MyPlot; dict: Dictionary; onSaved: () => void }) {
  const t = dict.plot;
  const canEdit = plot.role === "owner";
  const [palms, setPalms] = useState(plot.palm_count?.toString() ?? "");
  const [irrigation, setIrrigation] = useState<Irrigation | "">(plot.irrigation_type ?? "");
  const [litres, setLitres] = useState(plot.current_litres_per_palm_day?.toString() ?? "");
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
      current_litres_per_palm_day: litres ? Number(litres) : null,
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
        <fieldset disabled={!canEdit} className="grid gap-3 sm:grid-cols-3">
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
          <label className="space-y-1">
            <span className="text-sm font-medium">{t.currentLitres}</span>
            <input type="number" min={0} max={5000} step="any" inputMode="decimal" value={litres} onChange={(e) => { setLitres(e.target.value); setState("idle"); }} className={inputClass} />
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
