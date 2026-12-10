import type { Metadata } from "next";
import { Geist, IBM_Plex_Sans_Arabic, Noto_Sans_Arabic } from "next/font/google";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { getDictionary, hasLocale, isRtl, locales } from "@/i18n/dictionaries";
import "../globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const plexArabic = IBM_Plex_Sans_Arabic({
  variable: "--font-plex-arabic",
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
});

// Urdu has letters of its own (ٹ ڈ ڑ ں ے) that Noto Sans Arabic draws.
// Only Urdu pages use it, so it is not preloaded.
const notoUrdu = Noto_Sans_Arabic({
  variable: "--font-noto-urdu",
  subsets: ["arabic"],
  weight: ["400", "500", "600"],
  preload: false,
});

export function generateStaticParams() {
  return locales.map((lang) => ({ lang }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const dict = getDictionary(hasLocale(lang) ? lang : "en");
  return { title: dict.meta.title, description: dict.meta.description };
}

export default async function RootLayout({
  children,
  params,
}: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  const locale = hasLocale(lang) ? lang : "en";

  return (
    <html
      lang={locale}
      dir={isRtl(locale) ? "rtl" : "ltr"}
      className={`${geistSans.variable} ${plexArabic.variable} ${notoUrdu.variable} h-full antialiased`}
    >
      {/* Browser extensions add attributes to <body> (such as location="localhost")
          before React loads. This only ignores attribute differences on this tag;
          mismatches inside it are still reported. */}
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
