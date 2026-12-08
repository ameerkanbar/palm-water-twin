"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fill } from "@/lib/format";
import { useAuth } from "../auth/AuthProvider";
import { PalmIcon } from "../PalmIcon";

/** The control panel's own frame. People sign in on the website's one sign-in page. */
export function DashboardShell({ lang, dict, children }: { lang: Locale; dict: Dictionary; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-stone-100">
      <header className="sticky top-0 z-30 bg-[#0e3a2c] text-emerald-50">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4">
          <Link href={`/${lang}/dashboard`} className="flex min-w-0 items-center gap-2 font-semibold">
            <PalmIcon className="h-6 w-6 shrink-0 text-amber-300" />
            <span className="truncate">{dict.meta.title}</span>
            <span className="hidden rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-medium sm:inline">{dict.dashboard.title}</span>
          </Link>
          <Suspense fallback={<div className="h-9 w-24" aria-hidden />}>
            <ShellActions lang={lang} dict={dict} />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}

function ShellActions({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const { user, teamRole, signOut } = useAuth();
  const other: Locale = lang === "en" ? "ar" : "en";
  const query = search.toString();
  const switchHref = `/${other}${pathname.replace(/^\/(en|ar)(?=\/|$)/, "")}${query ? `?${query}` : ""}`;

  return (
    <div className="flex items-center gap-2 text-sm">
      {user && (
        <span className="hidden max-w-[16rem] truncate text-emerald-100 md:inline" dir="ltr" title={fill(dict.dashboard.signedInAs, { email: user.email ?? "" })}>
          {user.email}
        </span>
      )}
      {teamRole && teamRole !== "job" && (
        <span className="rounded-full bg-amber-300 px-2.5 py-0.5 text-xs font-semibold text-[#0e3a2c]">{dict.dashboard.roles[teamRole]}</span>
      )}
      <Link href={`/${lang}/map`} className="hidden rounded-md px-3 py-1.5 hover:bg-white/10 sm:inline-block">
        {dict.nav.map}
      </Link>
      <Link href={switchHref} hrefLang={other} lang={other} className="rounded-full border border-white/30 px-3 py-1.5 hover:bg-white/10">
        {dict.nav.switchTo}
      </Link>
      {user && (
        // The page then sends the signed-out visitor to the sign-in page.
        <button type="button" onClick={() => signOut()} className="rounded-md px-3 py-1.5 hover:bg-white/10">
          {dict.nav.logout}
        </button>
      )}
    </div>
  );
}
