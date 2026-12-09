import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NeedLogin } from "@/components/auth/NeedLogin";
import { ZoneMapView } from "@/components/map/ZoneMapView";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

// Choosing and requesting a plot, inside the control panel. Visitors see the same map on the home page.
export default async function MapPage({ params }: PageProps<"/[lang]/map">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <NeedLogin lang={lang} dict={dict} next={`/${lang}/map`} padded>
      {/* The selected plot lives in the URL (?plot=20), read after the static shell. */}
      <Suspense fallback={<div className="h-[55dvh] w-full animate-pulse bg-stone-300 lg:h-dvh" />}>
        <ZoneMapView lang={lang} dict={dict} variant="page" />
      </Suspense>
    </NeedLogin>
  );
}
