import { APP_TIMEZONE } from "@/lib/time";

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
    timeZone: APP_TIMEZONE,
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

export function formatTime(value: string | Date, locale: Locale) {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: APP_TIMEZONE, hour: "numeric", minute: "2-digit" }).format(d);
}

/** Full date with weekday, e.g. "Thursday, 25 Dec 2026, 6:30 PM". */
export function formatLongDate(value: string | Date, locale: Locale, withTime = true) {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}),
  }).format(d);
}

/** "December 2026" for a "2026-12" month key. */
export function formatMonth(month: string, locale: Locale) {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", month: "long", year: "numeric" }).format(new Date(Date.UTC(y, m - 1, 15)));
}

/** Short weekday names starting on Sunday. */
export function weekdayNames(locale: Locale) {
  const f = new Intl.DateTimeFormat(intlLocale(locale), { timeZone: "UTC", weekday: "short" });
  return Array.from({ length: 7 }, (_, i) => f.format(new Date(Date.UTC(2026, 0, 4 + i))));
}

export function formatBytes(bytes: number, locale: Locale) {
  const units = locale === "ar" ? ["بايت", "ك.ب", "م.ب", "ج.ب"] : ["B", "KB", "MB", "GB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  const num = new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: i === 0 ? 0 : 1 }).format(n);
  return `${num} ${units[i]}`;
}

export function formatNumber(n: number | null | undefined, locale: Locale, digits = 0) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(intlLocale(locale), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
}

export function formatCompact(n: number, locale: Locale) {
  return new Intl.NumberFormat(intlLocale(locale), { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

/** Money with decimals for small amounts (cost per result, CPC). */
export function formatMoneyExact(n: number | null | undefined, currency: string, locale: Locale) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "–";
  return new Intl.NumberFormat(intlLocale(locale), {
    style: "currency",
    currency,
    maximumFractionDigits: n < 100 ? 2 : 0,
    minimumFractionDigits: n < 100 ? 2 : 0,
  }).format(n);
}

/** A calendar day (YYYY-MM-DD), shown without time-zone shifts. */
export function formatDay(day: string, locale: Locale, withYear = false) {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  }).format(new Date(`${day}T00:00:00Z`));
}
