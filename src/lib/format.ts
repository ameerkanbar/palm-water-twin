import type { Locale } from "@/i18n/dictionaries";
import { numberLocale } from "@/i18n/dictionaries";

/** Put values into a dictionary string: fill("Plot {n}", { n: 3 }). */
export function fill(template: string, values: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in values ? String(values[key]) : match,
  );
}

export function formatNumber(value: number, lang: Locale, digits = 0) {
  return new Intl.NumberFormat(numberLocale(lang), {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(value);
}

export const hectares = (areaM2: number, lang: Locale) => formatNumber(areaM2 / 10000, lang, 2);

/** "2026-12-07" or a timestamp, shown as a short date in Gulf time. */
export function formatDate(value: string, lang: Locale, withTime = false) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00+04:00`) : new Date(value);
  return new Intl.DateTimeFormat(numberLocale(lang), {
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
    timeZone: "Asia/Dubai",
  }).format(date);
}

/** Today's date in the UAE as YYYY-MM-DD. */
export function uaeToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" }).format(now);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
