import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoginView } from "@/components/auth/LoginView";
import { SiteHeader } from "@/components/SiteHeader";
import { Spinner } from "@/components/ui";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export default async function LoginPage({ params }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);

  return (
    <>
      <SiteHeader lang={lang} dict={dict} />
      <main className="mx-auto w-full max-w-md flex-1 px-4 py-10">
        <h1 className="mb-4 text-2xl font-semibold text-stone-900">{dict.auth.title}</h1>
        <Suspense fallback={<Spinner label={dict.common.loading} />}>
          <LoginView lang={lang} dict={dict} />
        </Suspense>
      </main>
    </>
  );
}
