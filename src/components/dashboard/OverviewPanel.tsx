"use client";

import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchOverview } from "@/lib/data";
import { explain } from "@/lib/errors";
import { fill, formatDate, formatNumber } from "@/lib/format";
import { plotLitres } from "../farm/PlotLitres";
import { Card, Notice, Spinner } from "../ui";

export function OverviewPanel({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard.overview;
  const rows = useSWR("overview", fetchOverview);
  if (rows.isLoading) return <Spinner label={dict.common.loading} />;
  if (rows.error) return <Notice tone="error">{explain(rows.error, dict)}</Notice>;
  const list = rows.data ?? [];
  const headings = [dict.admin.plot, t.owner, t.palms, t.irrigation, t.today, t.lastDone, t.alerts, t.lastImage];

  return (
    <Card className="space-y-3">
      <h2 className="text-lg font-semibold">{dict.dashboard.tabs.overview}</h2>
      <p className="text-sm text-stone-600">{t.lead}</p>
      {list.length === 0 ? (
        <p className="text-stone-600">{t.none}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-stone-500">
                {headings.map((heading) => (
                  <th key={heading} className="px-2 py-2 text-start font-medium">
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr key={row.plot_id} className="border-b border-stone-100">
                  <td className="px-2 py-2 font-semibold" dir="ltr">{row.code}</td>
                  <td className="px-2 py-2">
                    <span className="block" dir="auto">{row.owner_name ?? "—"}</span>
                    <span className="block text-xs text-stone-500" dir="ltr">{row.owner_email}</span>
                  </td>
                  <td className="px-2 py-2">{row.palm_count ? formatNumber(row.palm_count, lang) : "—"}</td>
                  <td className="px-2 py-2">{row.irrigation_type ? dict.common.irrigation[row.irrigation_type] : "—"}</td>
                  <td className="px-2 py-2">
                    {row.today_litres == null
                      ? "—"
                      : row.palm_count
                        ? fill(dict.plot.plotAmount, { litres: formatNumber(plotLitres(row.today_litres, row.palm_count), lang) })
                        : fill(dict.plot.todayAmount, { litres: formatNumber(row.today_litres, lang) })}
                  </td>
                  <td className="px-2 py-2">{row.last_done ? formatDate(row.last_done, lang) : "—"}</td>
                  <td className={`px-2 py-2 ${row.new_alerts ? "font-semibold text-amber-700" : ""}`}>{formatNumber(row.new_alerts, lang)}</td>
                  <td className="px-2 py-2">{row.last_image ? formatDate(row.last_image, lang) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
