/**
 * Calendar periods for the reports dashboard, on plain YYYY-MM-DD dates.
 * Weeks start on Sunday, as in Saudi Arabia.
 */

export type Granularity = "month" | "week";
export type Period = { key: string; start: string; end: string };

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fromIso = (s: string) => new Date(`${s}T00:00:00Z`);

export function addDays(iso: string, days: number) {
  const d = fromIso(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return toIso(d);
}

export function monthPeriod(key: string): Period {
  const [y, m] = key.split("-").map(Number);
  const start = `${y}-${pad(m)}-01`;
  const end = toIso(new Date(Date.UTC(y, m, 0)));
  return { key: `${y}-${pad(m)}`, start, end };
}

export function weekPeriod(anyDay: string): Period {
  const d = fromIso(anyDay);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  const start = toIso(d);
  return { key: start, start, end: addDays(start, 6) };
}

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** Parses a period key from the URL, falling back to the period containing `today`. */
export function resolvePeriod(gran: Granularity, key: string | undefined, today: string): Period {
  if (gran === "month") return monthPeriod(key && MONTH_KEY.test(key) ? key : today.slice(0, 7));
  return weekPeriod(key && DAY_KEY.test(key) && !Number.isNaN(fromIso(key).getTime()) ? key : today);
}

export function shiftPeriod(gran: Granularity, p: Period, steps: number): Period {
  if (gran === "week") return weekPeriod(addDays(p.start, steps * 7));
  const [y, m] = p.key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + steps, 1));
  return monthPeriod(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`);
}

/** The `count` periods ending with `p`, oldest first. */
export function trailingPeriods(gran: Granularity, p: Period, count: number): Period[] {
  return Array.from({ length: count }, (_, i) => shiftPeriod(gran, p, i - count + 1));
}

/** The period of each granularity that contains `day`. */
export function periodOf(gran: Granularity, day: string): Period {
  return gran === "month" ? monthPeriod(day.slice(0, 7)) : weekPeriod(day);
}
