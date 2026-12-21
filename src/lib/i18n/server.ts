import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import ar from "./ar";
import en from "./en";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./config";

export const getLocale = cache(async (): Promise<Locale> => {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

export function getDictionary(locale: Locale) {
  return locale === "ar" ? ar : en;
}

export const getI18n = cache(async () => {
  const locale = await getLocale();
  return { locale, t: getDictionary(locale) };
});
