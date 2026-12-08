"use client";

import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchJobStatus } from "@/lib/data";
import { explain } from "@/lib/errors";
import { formatDate, formatNumber } from "@/lib/format";
import { Card, Notice, Spinner } from "../ui";

export function JobPanel({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.admin;
  const status = useSWR("job-status", fetchJobStatus);
  if (status.isLoading) return <Spinner label={dict.common.loading} />;
  if (status.error) return <Notice tone="error">{explain(status.error, dict)}</Notice>;
  const data = status.data;
  const rows: [string, string][] = [
    [t.lastWeather, data?.lastWeather ? formatDate(data.lastWeather, lang) : t.never],
    [t.lastReading, data?.lastReading ? formatDate(data.lastReading, lang) : t.never],
    [t.plotsFollowed, formatNumber(data?.confirmedPlots ?? 0, lang)],
    [t.pendingCount, formatNumber(data?.pendingRequests ?? 0, lang)],
  ];
  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{t.jobTitle}</h2>
      <p className="text-sm text-stone-600">{t.jobHelp}</p>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-3 border-b border-stone-100 py-2">
            <dt className="text-stone-600">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
