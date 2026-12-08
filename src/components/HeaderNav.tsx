"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import type { Dictionary, Locale } from "@/i18n/dictionaries";
import { useAuth } from "./auth/AuthProvider";

export function HeaderNav({ lang, nav }: { lang: Locale; nav: Dictionary["nav"] }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const router = useRouter();
  const { ready, user, canReview, signOut } = useAuth();
  const [open, setOpen] = useState(false);

  // Close the phone menu after moving to another page.
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const other: Locale = lang === "en" ? "ar" : "en";
  const rest = pathname.replace(/^\/(en|ar)(?=\/|$)/, "");
  const query = search.toString();
  const switchHref = `/${other}${rest}${query ? `?${query}` : ""}`;

  const links = [
    { href: `/${lang}/map`, label: nav.map },
    ...(user
      ? [
          { href: `/${lang}/my`, label: nav.myPlots },
          { href: `/${lang}/today`, label: nav.today },
          { href: `/${lang}/alerts`, label: nav.alerts },
        ]
      : []),
    // Only admins and super admins see the control panel.
    ...(canReview ? [{ href: `/${lang}/dashboard`, label: nav.dashboard }] : []),
  ];
  const linkClass = (href: string) =>
    `block rounded-md px-3 py-2 ${pathname === href ? "bg-emerald-50 font-semibold text-emerald-900" : "text-stone-700 hover:bg-stone-100"}`;

  const logOut = async () => {
    await signOut();
    router.push(`/${lang}/map`);
  };
  const account = !ready ? null : user ? (
    <button type="button" onClick={logOut} className="block w-full rounded-md px-3 py-2 text-start text-stone-700 hover:bg-stone-100">
      {nav.logout}
    </button>
  ) : (
    <Link href={`/${lang}/login`} className={linkClass(`/${lang}/login`)}>
      {nav.login}
    </Link>
  );

  return (
    <nav aria-label={nav.menu} className="flex items-center gap-2 text-sm">
      <ul className="hidden items-center gap-1 md:flex">
        {links.map((link) => (
          <li key={link.href}>
            <Link href={link.href} className={linkClass(link.href)} aria-current={pathname === link.href ? "page" : undefined}>
              {link.label}
            </Link>
          </li>
        ))}
        <li>{account}</li>
      </ul>
      <Link
        href={switchHref}
        hrefLang={other}
        lang={other}
        className="rounded-full border border-stone-300 px-3 py-1.5 text-stone-700 hover:bg-stone-100"
      >
        {nav.switchTo}
      </Link>
      <button
        type="button"
        className="rounded-md border border-stone-300 px-3 py-1.5 text-stone-700 md:hidden"
        aria-expanded={open}
        aria-controls="phone-menu"
        onClick={() => setOpen((value) => !value)}
      >
        {nav.menu}
      </button>
      {open && (
        <ul id="phone-menu" className="absolute inset-x-0 top-16 space-y-1 border-b border-stone-200 bg-white p-3 shadow-lg md:hidden">
          {links.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={linkClass(link.href)} aria-current={pathname === link.href ? "page" : undefined}>
                {link.label}
              </Link>
            </li>
          ))}
          <li>{account}</li>
        </ul>
      )}
    </nav>
  );
}
