"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { formatDate, uaeToday } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { buttonClass, Card, Notice, Spinner } from "../ui";
import { HomePanel } from "./HomePanel";
import { JobPanel } from "./JobPanel";
import { OverviewPanel } from "./OverviewPanel";
import { RequestsPanel } from "./RequestsPanel";
import { currentTab, tabsFor } from "./tabs";
import { TeamPanel } from "./TeamPanel";
import { ZonePanel } from "./ZonePanel";

export function Dashboard({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.dashboard;
  const { ready, user, canReview, isSuperAdmin } = useAuth();
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const query = search.toString();

  // Signed out (or just logged out): the website's one sign-in page brings the team back here.
  useEffect(() => {
    if (supabase && ready && !user) {
      router.replace(`/${lang}/login?next=${encodeURIComponent(`${pathname}${query ? `?${query}` : ""}`)}`);
    }
  }, [ready, user, lang, pathname, query, router]);

  if (!supabase) return <Notice tone="warning">{dict.common.notConfigured}</Notice>;
  if (!ready || !user) return <Spinner label={dict.common.loading} />;
  // Normal users and the job account have nothing here.
  if (!canReview) {
    return (
      <Card className="mx-auto max-w-md space-y-4">
        <Notice tone="warning">{t.teamOnly}</Notice>
        <Link href={`/${lang}/my`} className={buttonClass.primary}>
          {dict.home.myPlotsCta}
        </Link>
      </Card>
    );
  }

  // The menu beside the page picks the section; it lives in the URL (?tab=team).
  const tab = currentTab(search.get("tab"), tabsFor(isSuperAdmin));

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header>
        <h1 className="text-2xl font-semibold text-stone-900">{t.tabs[tab]}</h1>
        <p className="mt-1 text-sm text-stone-500">{formatDate(uaeToday(), lang)}</p>
      </header>
      {tab === "home" && <HomePanel lang={lang} dict={dict} />}
      {tab === "requests" && <RequestsPanel lang={lang} dict={dict} canRevoke={isSuperAdmin} />}
      {tab === "overview" && <OverviewPanel lang={lang} dict={dict} />}
      {tab === "plots" && <ZonePanel lang={lang} dict={dict} />}
      {tab === "team" && <TeamPanel dict={dict} />}
      {tab === "job" && <JobPanel lang={lang} dict={dict} />}
    </div>
  );
}
