import { notFound } from "next/navigation";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { getDictionary, hasLocale } from "@/i18n/dictionaries";

// Every signed-in page shares the control panel's frame, apart from the public website.
export default async function AccountLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  return (
    <DashboardShell lang={lang} dict={getDictionary(lang)}>
      {children}
    </DashboardShell>
  );
}
