"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { supabase } from "@/lib/supabase";
import { useAuth } from "../auth/AuthProvider";
import { buttonClass, Card, Notice, Spinner } from "../ui";
import { JobPanel } from "./JobPanel";
import { OverviewPanel } from "./OverviewPanel";
import { RequestsPanel } from "./RequestsPanel";
import { TeamPanel } from "./TeamPanel";
import { ZonePanel } from "./ZonePanel";

const ALL_TABS = ["requests", "overview", "plots", "team", "job"] as const;
type Tab = (typeof ALL_TABS)[number];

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

  // Admins review requests; super admins get every tab.
  const tabs: Tab[] = isSuperAdmin ? [...ALL_TABS] : ["requests"];
  const asked = search.get("tab") as Tab | null;
  const tab: Tab = asked && tabs.includes(asked) ? asked : "requests";
  const open = (next: Tab) => router.replace(`${pathname}?tab=${next}`, { scroll: false });

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold text-stone-900">{t.title}</h1>
      {tabs.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-2">
          {tabs.map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => open(value)}
              className={`rounded-full px-4 py-2 text-sm font-medium ${tab === value ? "bg-emerald-800 text-white" : "border border-stone-300 bg-white text-stone-700 hover:bg-stone-50"}`}
            >
              {t.tabs[value]}
            </button>
          ))}
        </div>
      )}
      {tab === "requests" && <RequestsPanel lang={lang} dict={dict} canRevoke={isSuperAdmin} />}
      {tab === "overview" && <OverviewPanel lang={lang} dict={dict} />}
      {tab === "plots" && <ZonePanel lang={lang} dict={dict} />}
      {tab === "team" && <TeamPanel dict={dict} />}
      {tab === "job" && <JobPanel lang={lang} dict={dict} />}
    </div>
  );
}
