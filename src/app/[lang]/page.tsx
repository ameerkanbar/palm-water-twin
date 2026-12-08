import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function HomePage({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  const { home } = dict;

  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 py-16 sm:py-24">
          <p className="text-sm font-medium text-emerald-800">{home.eyebrow}</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
            {home.title}
          </h1>
          <p className="mt-4 max-w-2xl text-xl text-stone-700">{home.lead}</p>
          <p className="mt-4 max-w-2xl text-stone-600">{home.body}</p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link
              href={`/${lang}/map`}
              className="rounded-lg bg-emerald-800 px-5 py-3 font-medium text-white hover:bg-emerald-900"
            >
              {home.cta}
            </Link>
            <Link
              href={`/${lang}/my`}
              className="rounded-lg border border-stone-300 bg-white px-5 py-3 font-medium text-stone-800 hover:bg-stone-50"
            >
              {home.myPlotsCta}
            </Link>
          </div>
        </section>

        <section className="border-t border-stone-200 bg-white">
          <div className="mx-auto max-w-6xl px-4 py-14">
            <h2 className="text-2xl font-semibold text-stone-900">
              {home.stepsTitle}
            </h2>
            <ol className="mt-8 grid gap-6 sm:grid-cols-3">
              {home.steps.map((step, index) => (
                <li key={step.title} className="rounded-xl border border-stone-200 p-5">
                  <span className="text-sm font-semibold text-amber-700">
                    {index + 1}
                  </span>
                  <h3 className="mt-2 font-semibold text-stone-900">{step.title}</h3>
                  <p className="mt-2 text-sm text-stone-600">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </main>
      <SiteFooter dict={dict} />
    </>
  );
}
