import "server-only";
import { zonedDayKey } from "@/lib/time";
import { getAdDashboard, getImportCurrency } from "./data";
import type { Granularity } from "./periods";

type Search = Record<string, string | string[] | undefined>;

/** Reads ?view=month|week&period=… and loads the dashboard for one client. */
export async function loadDashboard(clientId: string, sp: Search, opts: { sharedOnly?: boolean } = {}) {
  const gran: Granularity = sp.view === "week" ? "week" : "month";
  const periodKey = typeof sp.period === "string" ? sp.period : undefined;
  const platform = "meta";
  const [data, currency] = await Promise.all([
    getAdDashboard({ clientId, platform, gran, periodKey, today: zonedDayKey(new Date()), sharedOnly: opts.sharedOnly }),
    getImportCurrency(clientId, platform),
  ]);
  return { gran, data, currency: currency ?? "SAR" };
}

/** Builds dashboard links that keep the other query params of the page. */
export function dashboardHref(base: string, extra: Record<string, string> = {}) {
  return (gran: Granularity, key?: string) => {
    const q = new URLSearchParams({ ...extra, view: gran, ...(key ? { period: key } : {}) });
    return `${base}${base.includes("?") ? "&" : "?"}${q.toString()}`;
  };
}
