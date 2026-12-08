"use client";

import useSWR from "swr";
import { fetchAlerts, fetchLogs, fetchMyPlots, fetchWaterNeeds } from "@/lib/data";
import { addDays, uaeToday } from "@/lib/format";
import { useAuth } from "../auth/AuthProvider";

/** The signed-in user's plots with this week's needs, logs and alerts. */
export function useFarm() {
  const { user } = useAuth();
  const today = uaeToday();
  const plots = useSWR(user ? ["my-plots", user.id] : null, fetchMyPlots);
  const ids = (plots.data ?? []).map((plot) => plot.plot_id);
  const key = ids.join(",");
  const needs = useSWR(key ? ["needs", key, today] : null, () => fetchWaterNeeds(ids, addDays(today, -7), addDays(today, 7)));
  const logs = useSWR(key ? ["logs", key, today] : null, () => fetchLogs(ids, addDays(today, -6)));
  const alerts = useSWR(key ? ["alerts", key] : null, () => fetchAlerts(ids));
  return { today, plots, needs, logs, alerts, userId: user?.id ?? null };
}
