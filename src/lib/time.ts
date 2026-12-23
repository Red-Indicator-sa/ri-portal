// The agency works on Saudi time. Every date the portal shows or accepts is in
// this zone, whatever the server's or the visitor's own clock says.
export const APP_TIMEZONE = "Asia/Riyadh";

function partsIn(date: Date, timeZone = APP_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

/** Offset of the zone from UTC at that moment, in minutes. */
function offsetMinutes(date: Date) {
  const p = partsIn(date);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asUtc - date.getTime()) / 60000);
}

/** Wall-clock time in the app zone ("2026-12-25T18:30") to a UTC Date. */
export function zonedToUtc(local: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(local.trim());
  if (!m) return null;
  const [, y, mo, d, h = "00", mi = "00"] = m;
  const guess = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi));
  if (Number.isNaN(guess.getTime())) return null;
  return new Date(guess.getTime() - offsetMinutes(guess) * 60000);
}

/** UTC timestamp to the value a datetime-local input expects, in the app zone. */
export function utcToZonedInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const p = partsIn(new Date(iso));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The calendar day ("2026-12-25") of a timestamp, in the app zone. */
export function zonedDayKey(iso: string | Date): string {
  const p = partsIn(typeof iso === "string" ? new Date(iso) : iso);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** "2026-12" for the current month in the app zone, or the given month if valid. */
export function monthKey(value?: string | null): string {
  if (value && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)) return value;
  return zonedDayKey(new Date()).slice(0, 7);
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** UTC range covering a whole month in the app zone, padded a week each side for the grid. */
export function monthRange(month: string) {
  const start = zonedToUtc(`${month}-01T00:00`)!;
  const end = zonedToUtc(`${shiftMonth(month, 1)}-01T00:00`)!;
  return {
    from: new Date(start.getTime() - 7 * 86400000).toISOString(),
    to: new Date(end.getTime() + 7 * 86400000).toISOString(),
  };
}

/** Day keys for a month grid that starts on Sunday, 5 or 6 weeks long. */
export function monthGrid(month: string): string[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const start = new Date(first.getTime() - first.getUTCDay() * 86400000);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Math.ceil((first.getUTCDay() + daysInMonth) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10));
}
