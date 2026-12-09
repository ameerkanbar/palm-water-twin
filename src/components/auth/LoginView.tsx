"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { DEMO_ACCOUNTS, type DemoAccount, type DemoKind } from "@/lib/demoAccounts";
import { explain } from "@/lib/errors";
import { fill } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { buttonClass, inputClass, Notice, Spinner } from "../ui";
import { useAuth, type TeamRole } from "./AuthProvider";

/**
 * Where an account goes after signing in: the page it asked for (?next=, this site and language only),
 * else the control panel for admins and super admins and My plots for everyone else.
 */
function landingPath(lang: Locale, next: string | null, role: TeamRole | null) {
  const team = role === "super_admin" || role === "admin";
  const home = team ? `/${lang}/dashboard` : `/${lang}/my`;
  if (!next?.startsWith(`/${lang}/`) || next.startsWith(`/${lang}/login`)) return home;
  // Normal users have nothing in the control panel.
  if (!team && next.startsWith(`/${lang}/dashboard`)) return home;
  return next;
}

/** The one sign-in page for farmers and the team alike: the account's role decides where it opens. */
export function LoginView({ lang, dict }: { lang: Locale; dict: Dictionary }) {
  const t = dict.auth;
  const router = useRouter();
  const search = useSearchParams();
  const { ready, user, teamRole, signIn } = useAuth();
  const [mode, setMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState<DemoKind | null>(null);

  const next = search.get("next");
  const plotCode = search.get("code");

  // Signed in, now or earlier: open this account's page.
  useEffect(() => {
    if (ready && user) router.replace(landingPath(lang, next, teamRole));
  }, [ready, user, teamRole, lang, next, router]);

  const client = supabase;
  if (!client) return <Notice tone="warning">{dict.common.notConfigured}</Notice>;
  if (ready && user) return <Spinner label={dict.common.loading} />;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "signIn") {
        await signIn(email.trim(), password);
        // The page stays alive in the background, so a later visitor must not find these filled in.
        setEmail("");
        setPassword("");
      } else {
        if (password.length < 8) throw { code: "weak_password" };
        const { data, error: failure } = await client.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${window.location.origin}/${lang}/login` },
        });
        if (failure) throw failure;
        // Supabase returns a user without identities when the email is taken.
        if (data.user && data.user.identities?.length === 0) throw { code: "user_already_exists" };
        setPassword("");
        // With a session the page moves on by itself; otherwise the email needs confirming first.
        if (!data.session) setInfo(t.checkEmail);
      }
    } catch (failure) {
      setError(explain(failure, dict));
    } finally {
      setBusy(false);
    }
  };

  // A ready-made account for trying the system: one tap signs in, then the page moves on by itself.
  const signInAs = async (demo: DemoAccount) => {
    setDemoBusy(demo.kind);
    setError(null);
    setInfo(null);
    try {
      await signIn(demo.email, demo.password);
    } catch (failure) {
      setError(explain(failure, dict));
    } finally {
      setDemoBusy(null);
    }
  };

  return (
    <div className="space-y-8">
      <form onSubmit={submit} className="space-y-4" noValidate={false}>
        <p className="text-stone-600">{plotCode ? fill(t.leadFor, { code: plotCode }) : t.lead}</p>
        <div className="grid grid-cols-2 rounded-lg bg-stone-100 p-1 text-sm" role="tablist">
          {(["signIn", "signUp"] as const).map((value) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => {
                setMode(value);
                setError(null);
                setInfo(null);
              }}
              className={`rounded-md px-3 py-2 font-medium ${mode === value ? "bg-white text-emerald-900 shadow-sm" : "text-stone-600"}`}
            >
              {value === "signIn" ? t.haveAccount : t.newHere}
            </button>
          ))}
        </div>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-stone-700">{t.email}</span>
          <input
            type="email"
            required
            autoComplete="email"
            inputMode="email"
            dir="ltr"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium text-stone-700">{t.password}</span>
          <input
            type="password"
            required
            minLength={mode === "signUp" ? 8 : undefined}
            autoComplete={mode === "signUp" ? "new-password" : "current-password"}
            dir="ltr"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
          {mode === "signUp" && <span className="text-sm text-stone-500">{t.passwordHint}</span>}
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice tone="success">{info}</Notice>}
        <button type="submit" disabled={busy} className={`${buttonClass.primary} w-full`}>
          {mode === "signIn" ? (busy ? t.signingIn : t.signIn) : busy ? t.signingUp : t.signUp}
        </button>
        <Link href={`/${lang}/map`} className="block text-center text-sm text-emerald-800 underline">
          {t.browseWithout}
        </Link>
      </form>
      {DEMO_ACCOUNTS.length > 0 && (
        <section aria-labelledby="demo-title" className="border-t border-stone-200 pt-6">
          <h2 id="demo-title" className="font-semibold text-stone-900">{t.demoTitle}</h2>
          <p className="mt-1 text-sm text-stone-600">{t.demoLead}</p>
          <ul className="mt-4 grid gap-2 sm:grid-cols-3">
            {DEMO_ACCOUNTS.map((demo) => (
              <li key={demo.kind}>
                <button
                  type="button"
                  disabled={busy || demoBusy !== null}
                  onClick={() => signInAs(demo)}
                  className="flex h-full w-full flex-col items-start gap-1 rounded-xl border border-stone-300 bg-white p-3 text-start hover:border-emerald-700 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="font-semibold text-emerald-900">
                    {demoBusy === demo.kind ? t.demoSigningIn : t.demo[demo.kind].label}
                  </span>
                  <span className="text-xs text-stone-600">{t.demo[demo.kind].hint}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
