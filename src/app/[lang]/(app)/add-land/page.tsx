import { notFound } from "next/navigation";
import { NeedLogin } from "@/components/auth/NeedLogin";
import { AddLandView } from "@/components/farm/AddLandView";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function AddLandPage({ params }: PageProps<"/[lang]/add-land">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  return (
    <div className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-6 lg:px-8">
      <div>
        <h1 className="text-2xl font-semibold text-stone-900">{dict.land.title}</h1>
        <p className="text-stone-600">{dict.land.lead}</p>
      </div>
      <NeedLogin lang={lang} dict={dict} next={`/${lang}/add-land`}>
        <AddLandView lang={lang} dict={dict} />
      </NeedLogin>
    </div>
  );
}
