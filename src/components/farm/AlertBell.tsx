"use client";

import { useEffect, useSyncExternalStore } from "react";
import useSWR from "swr";
import { fetchAlerts, fetchMyPlots } from "@/lib/data";
import { playAlertSound } from "@/lib/alertSound";
import { useAuth } from "../auth/AuthProvider";

const SOUND_KEY = "alert-sound";
const HEARD_KEY = "alert-sound-heard";
const CHANGED = "alert-sound-changed";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

/** Whether the alert sound is on for this device. It is on until turned off. */
export function useAlertSound() {
  const on = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(SOUND_KEY) !== "off",
    () => true,
  );
  const setOn = (value: boolean) => {
    window.localStorage.setItem(SOUND_KEY, value ? "on" : "off");
    window.dispatchEvent(new Event(CHANGED));
    if (value) void playAlertSound();
  };
  return [on, setOn] as const;
}

function heardIds(): string[] {
  try {
    const value = JSON.parse(window.localStorage.getItem(HEARD_KEY) ?? "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

/**
 * The signed-in person's unseen alerts, checked every minute. Each new one
 * plays the app's alert sound once on this device, so a worker or owner
 * knows the sound came from Palm Water Twin.
 */
export function useNewAlerts() {
  const { user } = useAuth();
  const [soundOn] = useAlertSound();
  // The same keys as the farm pages, so marking an alert seen there updates the count here.
  const plots = useSWR(user ? ["my-plots", user.id] : null, fetchMyPlots, { refreshInterval: 5 * 60_000 });
  const ids = (plots.data ?? []).map((plot) => plot.plot_id);
  const key = ids.join(",");
  const alerts = useSWR(key ? ["alerts", key] : null, () => fetchAlerts(ids), { refreshInterval: 60_000 });
  const unseen = (alerts.data ?? []).filter((alert) => !alert.seen_at).map((alert) => alert.id);
  const unseenKey = unseen.join(",");

  useEffect(() => {
    if (!soundOn || !unseenKey) return;
    const heard = heardIds();
    const fresh = unseenKey.split(",").filter((id) => !heard.includes(id));
    if (!fresh.length) return;
    // Count them as heard now, so another page or tab does not play them again.
    window.localStorage.setItem(HEARD_KEY, JSON.stringify([...fresh, ...heard].slice(0, 200)));
    void playAlertSound();
  }, [soundOn, unseenKey]);

  return unseen.length;
}
