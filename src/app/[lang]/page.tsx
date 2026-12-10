import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SignedIn, SignedOut } from "@/components/auth/ForAccount";
import { LiveImpact } from "@/components/LiveImpact";
import { LiwaPhoto } from "@/components/LiwaPhoto";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { ZoneMapView } from "@/components/map/ZoneMapView";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";
import type { PhotoId } from "@/lib/liwaPhotos";

const LANDMARKS: PhotoId[] = ["moreeb", "mezairaa", "dates", "sarab", "road"];

const heroSecondary =
  "rounded-lg border border-white/60 bg-white/10 px-5 py-3 font-medium text-white backdrop-blur-sm hover:bg-white/20";

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const { home } = dict;

  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="flex-1">
        {/* Hero: the oasis below the dunes. */}
        <section className="relative isolate flex min-h-[560px] items-end overflow-hidden bg-stone-900 sm:min-h-[76vh]">
          <LiwaPhoto id="oasis" alt={home.heroAlt} credit={home.photoBy} width={1920} priority />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/45 to-black/10" />
          <div className="relative mx-auto w-full max-w-6xl px-4 pt-24 pb-14 sm:pb-20">
            <p className="text-sm font-medium tracking-wide text-amber-300">{home.eyebrow}</p>
            <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white sm:text-6xl">
              {home.title}
            </h1>
            <p className="mt-4 max-w-2xl text-lg text-white/90 sm:text-xl">{home.lead}</p>
            <p className="mt-3 max-w-2xl text-white/75">{home.body}</p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              {/* A plain link: the browser scrolls to the map on this same page. */}
              <a
                href="#map"
                className="rounded-lg bg-emerald-800 px-5 py-3 font-medium text-white hover:bg-emerald-900"
              >
                {home.cta}
              </a>
              <SignedIn>
                <Link href={`/${lang}/my`} className={heroSecondary}>
                  {home.myPlotsCta}
                </Link>
              </SignedIn>
              <SignedOut>
                <Link href={`/${lang}/login`} className={heroSecondary}>
                  {dict.nav.login}
                </Link>
              </SignedOut>
            </div>
          </div>
        </section>

        {/* Facts, each with its source. */}
        <section className="bg-emerald-900 text-white">
          <dl className="mx-auto grid max-w-6xl gap-8 px-4 py-12 sm:grid-cols-2 lg:grid-cols-4">
            {home.stats.map((stat) => (
              <div key={stat.value} className="border-s-2 border-amber-400/70 ps-4">
                <dt className="text-3xl font-semibold tabular-nums text-amber-300">{stat.value}</dt>
                <dd className="mt-2 text-sm text-white/85">{stat.label}</dd>
                {stat.source && <dd className="mt-1 text-xs text-white/55">{stat.source}</dd>}
              </div>
            ))}
          </dl>
        </section>

        {/* What the farms using the app have saved so far, live from the database. */}
        <LiveImpact lang={lang} dict={dict} />

        {/* The zone map: anyone can look; requesting a plot happens in the control panel. */}
        <section id="map" aria-labelledby="map-title" className="scroll-mt-16 bg-[#faf7f0]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <h2 id="map-title" className="text-3xl font-semibold tracking-tight text-stone-900">{home.mapTitle}</h2>
            <p className="mt-3 max-w-2xl text-stone-600">{home.mapLead}</p>
            <div className="mt-8">
              {/* The selected plot lives in the URL (?plot=20), read after the static page. */}
              <Suspense fallback={<div className="h-[55dvh] animate-pulse rounded-2xl bg-stone-300 md:h-[640px]" />}>
                <ZoneMapView lang={lang} dict={dict} variant="section" />
              </Suspense>
            </div>
          </div>
        </section>

        {/* The problem. */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:py-20 lg:grid-cols-[1fr_1.1fr] lg:items-center">
          <div>
            <h2 className="text-3xl font-semibold tracking-tight text-stone-900">{home.problemTitle}</h2>
            {home.problemBody.map((text) => (
              <p key={text} className="mt-4 text-lg text-stone-700">
                {text}
              </p>
            ))}
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-stone-200 shadow-sm">
            <LiwaPhoto id="road" alt={home.landmarks.road.title} credit={home.photoBy} />
          </div>
        </section>

        {/* Our idea. */}
        <section className="border-y border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <h2 className="text-3xl font-semibold tracking-tight text-stone-900">{home.ideaTitle}</h2>
            <p className="mt-3 max-w-2xl text-lg text-stone-600">{home.ideaLead}</p>
            <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {home.idea.map((item, index) => (
                <li
                  key={item.title}
                  className={`rounded-2xl border p-5 ${
                    index === home.idea.length - 1
                      ? "border-emerald-800 bg-emerald-50"
                      : "border-stone-200 bg-stone-50"
                  }`}
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-800 text-sm font-semibold text-white">
                    {index + 1}
                  </span>
                  <h3 className="mt-4 font-semibold text-stone-900">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-stone-600">{item.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* How it works. */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-stone-900">{home.stepsTitle}</h2>
          <ol className="mt-10 grid gap-6 sm:grid-cols-3">
            {home.steps.map((step, index) => (
              <li key={step.title} className="relative border-t-2 border-amber-600 pt-5">
                <span className="text-4xl font-semibold tabular-nums text-amber-700/80">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="mt-2 text-lg font-semibold text-stone-900">{step.title}</h3>
                <p className="mt-2 text-stone-600">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* What it changes. */}
        <section className="bg-stone-100">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
            <h2 className="text-3xl font-semibold tracking-tight text-stone-900">{home.helpTitle}</h2>
            <ul className="mt-10 grid gap-5 sm:grid-cols-2">
              {home.help.map((item) => (
                <li key={item.title} className="rounded-2xl bg-white p-6 shadow-sm">
                  <h3 className="text-lg font-semibold text-emerald-900">{item.title}</h3>
                  <p className="mt-2 text-stone-600">{item.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Liwa landmarks. */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-20">
          <h2 className="text-3xl font-semibold tracking-tight text-stone-900">{home.landmarksTitle}</h2>
          <p className="mt-3 max-w-2xl text-lg text-stone-600">{home.landmarksLead}</p>
          <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 lg:grid-rows-2">
            {LANDMARKS.map((id, index) => {
              const landmark = home.landmarks[id as keyof typeof home.landmarks];
              const big = index === 0;
              return (
                <li
                  key={id}
                  className={`relative isolate flex min-h-64 items-end overflow-hidden rounded-2xl bg-stone-300 ${
                    big ? "sm:col-span-2 lg:col-span-1 lg:row-span-2 lg:min-h-[34rem]" : ""
                  }`}
                >
                  <LiwaPhoto
                    id={id}
                    alt={landmark.title}
                    credit={home.photoBy}
                    width={big ? 1280 : 960}
                    className="-z-10"
                  />
                  <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
                  <div className="p-5">
                    <h3 className="text-xl font-semibold text-white">{landmark.title}</h3>
                    <p className="mt-1 text-sm leading-6 text-white/85">{landmark.body}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Last call. */}
        <section className="relative isolate overflow-hidden bg-stone-900">
          <LiwaPhoto id="sunset" alt="" credit={home.photoBy} width={1920} className="-z-10" />
          <div className="absolute inset-0 -z-10 bg-emerald-950/70" />
          <div className="mx-auto max-w-6xl px-4 py-20 text-center sm:py-24">
            <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">{home.ctaTitle}</h2>
            <p className="mx-auto mt-4 max-w-xl text-lg text-white/85">{home.ctaBody}</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              {/* A plain link: the browser scrolls to the map on this same page. */}
              <a
                href="#map"
                className="rounded-lg bg-white px-5 py-3 font-medium text-emerald-900 hover:bg-stone-100"
              >
                {home.cta}
              </a>
              <SignedIn>
                <Link href={`/${lang}/my`} className={heroSecondary}>
                  {home.myPlotsCta}
                </Link>
              </SignedIn>
              <SignedOut>
                <Link href={`/${lang}/login`} className={heroSecondary}>
                  {dict.nav.login}
                </Link>
              </SignedOut>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter dict={dict} />
    </>
  );
}
