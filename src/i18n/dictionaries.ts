import { ar } from "./ar";
import { en, type Dictionary } from "./en";

const dictionaries = { en, ar } satisfies Record<string, Dictionary>;

export type Locale = keyof typeof dictionaries;
export type { Dictionary };

export const locales: Locale[] = ["en", "ar"];

export const hasLocale = (locale: string): locale is Locale =>
  locale in dictionaries;

export const getDictionary = (locale: Locale): Dictionary =>
  dictionaries[locale];

export const isRtl = (locale: Locale) => locale === "ar";

/** Latin digits in both languages, as is common in the UAE. */
export const numberLocale = (locale: Locale) =>
  locale === "ar" ? "ar-AE-u-nu-latn" : "en-AE";
