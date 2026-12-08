import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ZoneMapView } from "@/components/map/ZoneMapView";
import { SiteHeader } from "@/components/SiteHeader";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function MapPage({ params }: PageProps<"/[lang]/map">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="flex flex-1 flex-col">
        {/* The selected plot lives in the URL (?plot=20), read after the static shell. */}
        <Suspense fallback={<div className="h-[55dvh] w-full animate-pulse bg-stone-300 md:h-[calc(100dvh-4rem)]" />}>
          <ZoneMapView lang={lang} dict={dict} />
        </Suspense>
      </main>
    </>
  );
}
