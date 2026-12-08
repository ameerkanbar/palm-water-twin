import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NeedLogin } from "@/components/auth/NeedLogin";
import { PlotView } from "@/components/farm/PlotView";
import { SiteHeader } from "@/components/SiteHeader";
import { Spinner } from "@/components/ui";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function PlotPage({ params }: PageProps<"/[lang]/plot">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">
        <NeedLogin lang={lang} dict={dict} next={`/${lang}/my`}>
          {/* The plot code comes from the URL (?code=LW1-020). */}
          <Suspense fallback={<Spinner label={dict.common.loading} />}>
            <PlotView lang={lang} dict={dict} />
          </Suspense>
        </NeedLogin>
      </main>
    </>
  );
}
