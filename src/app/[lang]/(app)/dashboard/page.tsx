import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Dashboard } from "@/components/dashboard/Dashboard";
import { Spinner } from "@/components/ui";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

export const metadata = { robots: { index: false, follow: false } };

export default async function DashboardPage({ params }: PageProps<"/[lang]/dashboard">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const dict = getDictionary(lang);
  return (
    // The open tab lives in the URL (?tab=team).
    <div className="flex-1 px-4 py-6 lg:px-8">
      <Suspense fallback={<Spinner label={dict.common.loading} />}>
        <Dashboard lang={lang} dict={dict} />
      </Suspense>
    </div>
  );
}
