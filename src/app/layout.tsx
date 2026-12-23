import type { Metadata } from "next";
import { Montserrat, Tajawal } from "next/font/google";
import "./globals.css";
import { getI18n } from "@/lib/i18n/server";
import { dirFor } from "@/lib/i18n/config";
import { I18nProvider } from "@/lib/i18n/client";

const montserrat = Montserrat({
  variable: "--font-montserrat",
  display: "swap",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const tajawal = Tajawal({
  variable: "--font-tajawal",
  display: "swap",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "700", "800"],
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
