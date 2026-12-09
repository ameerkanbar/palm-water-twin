"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { supabase } from "@/lib/supabase";
import { buttonClass, Notice, Spinner } from "../ui";
import { useAuth } from "./AuthProvider";

/**
 * Shows its children only to a signed-in user; otherwise a way to log in.
 * `padded` is for a page whose children fill the frame edge to edge, like the map.
 */
export function NeedLogin({
  lang,
  dict,
  next,
  padded = false,
  children,
}: {
  lang: Locale;
  dict: Dictionary;
  next: string;
  padded?: boolean;
  children: ReactNode;
}) {
  const { ready, user } = useAuth();
  const pad = padded ? "px-4 py-6 lg:px-8" : "";
  if (!supabase) return <div className={pad}><Notice tone="warning">{dict.common.notConfigured}</Notice></div>;
  if (!ready) return <div className={pad}><Spinner label={dict.common.loading} /></div>;
  if (!user) {
    return (
      <div className={`space-y-4 ${pad}`}>
        <p className="text-stone-600">{dict.auth.lead}</p>
        <Link href={`/${lang}/login?next=${encodeURIComponent(next)}`} className={buttonClass.primary}>
          {dict.nav.login}
        </Link>
      </div>
    );
  }
  return <>{children}</>;
}
