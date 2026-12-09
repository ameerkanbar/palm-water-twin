import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoginView } from "@/components/auth/LoginView";
import { LiwaPhoto } from "@/components/LiwaPhoto";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { Spinner } from "@/components/ui";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const t = dict.auth;

  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="flex-1 px-4 py-8 sm:py-14">
        <div className="mx-auto grid max-w-5xl overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-sm lg:grid-cols-2">
          {/* The oasis, with what an account gives. */}
          <aside className="relative isolate hidden min-h-[560px] flex-col justify-end bg-stone-900 lg:flex">
            <LiwaPhoto id="mezairaa" alt="" credit={dict.home.photoBy} width={1280} className="-z-10" />
            <div className="absolute inset-0 -z-10 bg-gradient-to-t from-emerald-950/90 via-emerald-950/50 to-transparent" />
            <div className="p-8">
              <h2 className="text-2xl font-semibold text-white">{t.asideTitle}</h2>
              <ul className="mt-4 space-y-2">
                {t.asidePoints.map((point) => (
                  <li key={point} className="flex gap-2 text-white/90">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          </aside>

          <div className="px-6 py-8 sm:px-10 sm:py-12">
            <h1 className="mb-4 text-3xl font-semibold tracking-tight text-stone-900">{t.title}</h1>
            <Suspense fallback={<Spinner label={dict.common.loading} />}>
              <LoginView lang={lang} dict={dict} />
            </Suspense>
          </div>
        </div>
      </main>
      <SiteFooter dict={dict} />
    </>
  );
}
