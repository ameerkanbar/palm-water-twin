"use client";

import { useRouter } from "next/navigation";
import { getDictionary, locales, pathIn, type Locale } from "@/i18n/dictionaries";

/** Every language the site has, each named in itself. */
export function LanguageSelect({
  lang,
  label,
  pathname,
  query,
  className,
}: {
  lang: Locale;
  label: string;
  pathname: string;
  query: string;
  className: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label={label}
      value={lang}
      onChange={(event) => router.push(pathIn(event.target.value as Locale, pathname, query))}
      className={className}
    >
      {locales.map((item) => (
        <option key={item} value={item} lang={item} className="text-stone-900">
          {getDictionary(item).nav.languageName}
        </option>
      ))}
    </select>
  );
}
