import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { getI18n } from "@/lib/i18n/server";
import { dirFor } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/client";

const montserrat = localFont({
  variable: "--font-montserrat",
  display: "swap",
  src: [
    { path: "../fonts/Montserrat-Regular.woff2", weight: "400" },
    { path: "../fonts/Montserrat-Medium.woff2", weight: "500" },
    { path: "../fonts/Montserrat-SemiBold.woff2", weight: "600" },
    { path: "../fonts/Montserrat-Bold.woff2", weight: "700" },
  ],
});

const tajawal = localFont({
  variable: "--font-tajawal",
  display: "swap",
  src: [
    { path: "../fonts/Tajawal-Regular.woff2", weight: "400" },
    { path: "../fonts/Tajawal-Medium.woff2", weight: "500" },
    { path: "../fonts/Tajawal-Bold.woff2", weight: "700" },
    { path: "../fonts/Tajawal-ExtraBold.woff2", weight: "800" },
  ],
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: `${t.brand.portal} | ${t.brand.name}`, template: `%s | ${t.brand.name}` },
    robots: { index: false, follow: false },
    icons: { icon: "/brand/ri-mark-light.svg" },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} dir={dirFor(locale)} className={`${montserrat.variable} ${tajawal.variable} h-full`}>
      <body className="min-h-full">
        <I18nProvider value={{ locale, t }}>{children}</I18nProvider>
      </body>
    </html>
  );
}
