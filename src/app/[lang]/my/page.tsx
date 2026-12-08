import { notFound } from "next/navigation";
import { NeedLogin } from "@/components/auth/NeedLogin";
import { MyPlotsView } from "@/components/farm/MyPlotsView";
import { SiteHeader } from "@/components/SiteHeader";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function MyPlotsPage({ params }: PageProps<"/[lang]/my">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8">
        <div>
          <h1 className="text-2xl font-semibold text-stone-900">{dict.my.title}</h1>
          <p className="text-stone-600">{dict.my.lead}</p>
        </div>
        <NeedLogin lang={lang} dict={dict} next={`/${lang}/my`}>
          <MyPlotsView lang={lang} dict={dict} />
        </NeedLogin>
      </main>
    </>
  );
}
