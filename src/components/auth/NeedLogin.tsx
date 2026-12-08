"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { supabase } from "@/lib/supabase";
import { buttonClass, Notice, Spinner } from "../ui";
import { useAuth } from "./AuthProvider";

/** Shows its children only to a signed-in user; otherwise a way to log in. */
export function NeedLogin({ lang, dict, next, children }: { lang: Locale; dict: Dictionary; next: string; children: ReactNode }) {
  const { ready, user } = useAuth();
  if (!supabase) return <Notice tone="warning">{dict.common.notConfigured}</Notice>;
  if (!ready) return <Spinner label={dict.common.loading} />;
  if (!user) {
    return (
      <div className="space-y-4">
        <p className="text-stone-600">{dict.auth.lead}</p>
        <Link href={`/${lang}/login?next=${encodeURIComponent(next)}`} className={buttonClass.primary}>
          {dict.nav.login}
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
