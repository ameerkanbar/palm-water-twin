import Link from "next/link";
import { Suspense } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { HeaderNav } from "./HeaderNav";
import { PalmIcon } from "./PalmIcon";

export function SiteHeader({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-stone-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link href={`/${lang}`} className="flex min-w-0 items-center gap-2 font-semibold text-emerald-900">
          <PalmIcon className="h-6 w-6 shrink-0" />
          <span className="truncate">{dict.meta.title}</span>
        </Link>
        {/* The menu reads the URL, so it streams in after the static shell. */}
        <Suspense fallback={<div className="h-9 w-24" aria-hidden />}>
          <HeaderNav lang={lang} nav={dict.nav} />
        </Suspense>
      </div>
    </header>
  );
}
