import { ar } from "./ar";
import { en, type Dictionary } from "./en";
import { ur } from "./ur";

const dictionaries = { en, ar, ur } satisfies Record<string, Dictionary>;

export type Locale = keyof typeof dictionaries;
export type { Dictionary };

export const locales: Locale[] = ["en", "ar", "ur"];

export const hasLocale = (locale: string): locale is Locale =>
  locale in dictionaries;

export const getDictionary = (locale: Locale): Dictionary =>
  dictionaries[locale];

/** Arabic and Urdu are written right to left. */
export const isRtl = (locale: Locale) => locale === "ar" || locale === "ur";

/** Latin digits in every language, as is common in the UAE. */
export const numberLocale = (locale: Locale) =>
  locale === "ar" ? "ar-AE-u-nu-latn" : locale === "ur" ? "ur-u-nu-latn" : "en-AE";

const localePrefix = new RegExp(`^/(${locales.join("|")})(?=/|$)`);

/** The same page in another language, keeping its query. */
export const pathIn = (locale: Locale, pathname: string, query: string) =>
  `/${locale}${pathname.replace(localePrefix, "")}${query ? `?${query}` : ""}`;

/** Zones are named in English and Arabic; Urdu readers read the Arabic script. */
export const zoneName = (zone: { name_en: string; name_ar: string }, locale: Locale) =>
  locale === "en" ? zone.name_en : zone.name_ar;
