import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

// The control panel has its own frame, separate from the public website.
export default async function DashboardLayout({ children, params }: LayoutProps<"/[lang]/dashboard">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <DashboardShell lang={lang} dict={getDictionary(lang)}>
      {children}
    </DashboardShell>
  );
}
