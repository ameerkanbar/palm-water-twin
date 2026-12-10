"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import useSWR from "swr";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { fetchLandRequests, fetchOverview, fetchRequests, fetchTeam } from "@/lib/data";
import { fill, formatNumber } from "@/lib/format";
import { useAuth } from "../auth/AuthProvider";
import { useAlertSound, useNewAlerts } from "../farm/AlertBell";
import { LanguageSelect } from "../LanguageSelect";
import { PalmIcon } from "../PalmIcon";
import { currentTab, tabsFor, type Tab } from "./tabs";

/**
 * The frame of every signed-in page: a menu down the start side (the right
 * in Arabic, the left in English) and the open page beside it. Everyone gets
 * their farm's pages; admins also get plot requests and super admins every
 * management section. On a phone the menu becomes a bar across the top.
 */
export function DashboardShell({ lang, dict, children }: { lang: Locale; dict: Dictionary; children: ReactNode }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-[#faf7f0] lg:flex-row">
      <Suspense fallback={<div className="bg-emerald-950 lg:w-64" aria-hidden />}>
        <Menu lang={lang} dict={dict} />
      </Suspense>
      <main className="flex min-w-0 flex-1 flex-col">{children}</main>
    </div>
  );
}

type FarmPage = "my" | "today" | "alerts" | "map" | "addLand";

const ICONS: Record<Tab | FarmPage | "site", ReactNode> = {
  my: <path d="M12 21V11M12 11c-2-3-5-4-8-3 1 3 4 4 8 3zM12 11c2-3 5-4 8-3-1 3-4 4-8 3zM12 8c0-3 1-5 3-6M12 8c0-3-1-5-3-6" />,
  today: <path d="M12 3s-6 7-6 11a6 6 0 0012 0c0-4-6-11-6-11z" />,
  alerts: <path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4" />,
  home: <path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z" />,
  requests: <path d="M9 5h11M9 12h11M9 19h11M4 5h.01M4 12h.01M4 19h.01" />,
  land: <path d="M4 7l5-3 6 3 5-3v13l-5 3-6-3-5 3zM12 10v6M9 13h6" />,
  addLand: <path d="M4 20V8l8-4 8 4v12zM12 10v6M9 13h6" />,
  overview: <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15" />,
  plots: <path d="M4 4h16v16H4zM4 12h16M12 4v16" />,
  team: <path d="M3 20a6 6 0 0112 0M9 11a4 4 0 100-8 4 4 0 000 8zM17 11a3 3 0 100-6M21 20a5 5 0 00-4-4.9" />,
  job: <path d="M12 3a9 9 0 110 18 9 9 0 010-18zM12 7v5l3 2" />,
  map: <path d="M12 21s-7-6.2-7-11a7 7 0 0114 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z" />,
  site: <path d="M3 11l9-7 9 7M5 10v10h14V10" />,
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5 shrink-0" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

function Menu({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard;
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const { ready, user, teamRole, canReview, isSuperAdmin, signOut } = useAuth();
  const tabs = canReview ? tabsFor(isSuperAdmin) : [];
  const onDashboard = pathname.endsWith("/dashboard");
  const tab = onDashboard ? currentTab(search.get("tab"), tabs) : null;

  // Counts beside the menu items, from the same lists the sections load.
  const pending = useSWR(canReview ? ["requests", true] : null, ([, onlyPending]) => fetchRequests(onlyPending));
  const overview = useSWR(isSuperAdmin ? "overview" : null, fetchOverview);
  const team = useSWR(isSuperAdmin ? "team" : null, fetchTeam);
  const land = useSWR(isSuperAdmin ? ["land-requests", true] : null, ([, onlyPending]) => fetchLandRequests(onlyPending));
  const newAlerts = useNewAlerts();
  const [soundOn, setSoundOn] = useAlertSound();
  const soundLabel = soundOn ? dict.nav.soundOn : dict.nav.soundOff;
  const bell = (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0" aria-hidden>
      <path d="M6 16V11a6 6 0 0112 0v5l2 2H4zM10 21h4" />
      {!soundOn && <path d="M3 3l18 18" />}
    </svg>
  );
  const counts: Partial<Record<Tab, number | undefined>> = {
    requests: pending.data?.length,
    land: land.data?.length,
    overview: overview.data?.length,
    team: team.data?.length,
  };

  const farm: Array<{ page: FarmPage; href: string; label: string; active: boolean }> = user
    ? [
        // A plot's own page belongs to My plots.
        { page: "my", href: `/${lang}/my`, label: dict.nav.myPlots, active: /\/(my|plot)$/.test(pathname) },
        { page: "today", href: `/${lang}/today`, label: dict.nav.today, active: pathname.endsWith("/today") },
        { page: "alerts", href: `/${lang}/alerts`, label: dict.nav.alerts, active: pathname.endsWith("/alerts") },
        { page: "map", href: `/${lang}/map`, label: t.pickPlot, active: pathname.endsWith("/map") },
        { page: "addLand", href: `/${lang}/add-land`, label: t.addLand, active: pathname.endsWith("/add-land") },
      ]
    : [];

  const query = search.toString();
  const item = (active: boolean) =>
    `flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] ${active ? "bg-emerald-800 font-semibold text-white" : "text-emerald-100 hover:bg-emerald-900"}`;
  const group = "hidden px-3 pt-2 pb-1 text-xs font-medium text-emerald-300/80 lg:block";
  const logOut = async () => {
    await signOut();
    router.push(`/${lang}`);
  };

  return (
    <aside className="sticky top-0 z-30 flex shrink-0 flex-col bg-emerald-950 text-emerald-50 lg:h-dvh lg:w-64">
      <div className="flex items-center justify-between gap-3 px-4 py-4 lg:px-5 lg:py-5">
        <Link href={`/${lang}/${canReview ? "dashboard" : "my"}`} className="flex min-w-0 items-center gap-2 text-lg font-semibold">
          <PalmIcon className="h-7 w-7 shrink-0 text-emerald-300" />
          <span className="truncate">{dict.meta.title}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-2 text-sm lg:hidden">
          <LanguageSelect
            lang={lang}
            label={dict.nav.language}
            pathname={pathname}
            query={query}
            className="rounded-full border border-emerald-700 bg-emerald-950 px-2 py-1"
          />
          {user && (
            <button
              type="button"
              onClick={() => setSoundOn(!soundOn)}
              aria-pressed={soundOn}
              aria-label={soundLabel}
              title={soundLabel}
              className="rounded-full border border-emerald-700 p-1.5"
            >
              {bell}
            </button>
          )}
          {user && (
            <button type="button" onClick={logOut} className="rounded-full border border-emerald-700 px-3 py-1">
              {dict.nav.logout}
            </button>
          )}
        </div>
      </div>

      <nav aria-label={t.menu} className="flex gap-1 overflow-x-auto px-3 pb-3 lg:flex-1 lg:flex-col lg:overflow-y-auto lg:pb-0">
        {tabs.length > 0 && <p className={group}>{t.groupTeam}</p>}
        {tabs.map((value) => (
          <Link
            key={value}
            href={`/${lang}/dashboard?tab=${value}`}
            scroll={false}
            aria-current={tab === value ? "page" : undefined}
            className={item(tab === value)}
          >
            <Icon name={value} />
            {t.tabs[value]}
            {counts[value] != null && (
              <span className={`ms-auto rounded-full px-2 py-0.5 text-xs tabular-nums ${tab === value ? "bg-emerald-950/40" : "bg-emerald-800"}`}>
                {formatNumber(counts[value] as number, lang)}
              </span>
            )}
          </Link>
        ))}
        {farm.length > 0 && <p className={`${group} ${tabs.length ? "lg:mt-3" : ""}`}>{t.groupFarm}</p>}
        {farm.map((link) => (
          <Link key={link.page} href={link.href} aria-current={link.active ? "page" : undefined} className={item(link.active)}>
            <Icon name={link.page} />
            {link.label}
            {link.page === "alerts" && newAlerts > 0 && (
              <span
                className="ms-auto rounded-full bg-amber-400 px-2 py-0.5 text-xs font-semibold tabular-nums text-emerald-950"
                aria-label={fill(dict.nav.newAlerts, { count: formatNumber(newAlerts, lang) })}
              >
                {formatNumber(newAlerts, lang)}
              </span>
            )}
          </Link>
        ))}
        {ready && <div className="mx-1 hidden border-t border-emerald-800/70 lg:my-3 lg:block" />}
        <Link href={`/${lang}`} className={item(false)}>
          <Icon name="site" />
          {t.site}
        </Link>
      </nav>

      {user && (
        <div className="m-3 hidden rounded-xl bg-emerald-900/70 p-3 lg:block">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-400 font-bold uppercase text-emerald-950">
              {(user.email ?? "?").slice(0, 1)}
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold" dir="ltr">{user.email}</p>
              {teamRole && teamRole !== "job" && <p className="text-xs text-emerald-300">{t.roles[teamRole]}</p>}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            aria-pressed={soundOn}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-md border border-emerald-700 py-1.5 text-xs hover:bg-emerald-800"
          >
            {bell}
            {soundLabel}
          </button>
          <div className="mt-2 flex gap-2 text-xs">
            <LanguageSelect
              lang={lang}
              label={dict.nav.language}
              pathname={pathname}
              query={query}
              className="flex-1 rounded-md border border-emerald-700 bg-emerald-950 px-2 py-1.5 text-center hover:bg-emerald-800"
            />
            <button type="button" onClick={logOut} className="flex-1 rounded-md border border-emerald-700 py-1.5 hover:bg-emerald-800">
              {dict.nav.logout}
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
