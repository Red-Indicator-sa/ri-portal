export const LOCALES = ["ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "ar";
export const LOCALE_COOKIE = "ri_locale";

export function isLocale(value: unknown): value is Locale {
  return value === "ar" || value === "en";
}

export function dirFor(locale: Locale) {
  return locale === "ar" ? "rtl" : "ltr";
}

/** Replace {placeholders} in a translated string. */
export function fmt(template: string, values: Record<string, string | number> = {}) {
  return template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? `{${key}}`));
}

// Gregorian calendar and Latin digits in both languages, so dates and money
// read the same for every client.
function intlLocale(locale: Locale) {
  return locale === "ar" ? "ar-EG-u-ca-gregory-nu-latn" : "en-GB";
}

export function formatDate(value: string | Date | null | undefined, locale: Locale, withTime = false) {
  if (!value) return "";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(d);
}

export function formatRelative(value: string | Date, locale: Locale, justNow: string) {
  const d = typeof value === "string" ? new Date(value) : value;
  const seconds = Math.round((d.getTime() - Date.now()) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return justNow;
  const rtf = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(seconds / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(seconds / 86400), "day");
  return formatDate(d, locale);
}

export function formatMoney(amount: number | string | null | undefined, currency: string, locale: Locale) {
  if (amount === null || amount === undefined || amount === "") return "";
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount));
}
