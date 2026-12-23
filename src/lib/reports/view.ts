import "server-only";
import { zonedDayKey } from "@/lib/time";
import { AD_PLATFORMS, type AdPlatform } from "@/lib/types";
import { getAdDashboard, getImportCurrency, platformsWithData } from "./data";
import type { Granularity } from "./periods";

type Search = Record<string, string | string[] | undefined>;
export type PlatformTab = AdPlatform | "all";

/** Every platform always gets a tab; "other" only once it has numbers. */
const MAIN: AdPlatform[] = ["meta", "google", "tiktok", "snapchat", "x", "linkedin"];

/** Reads ?platform=&view=month|week&period=… and loads the dashboard for one client. */
export async function loadDashboard(clientId: string, sp: Search, opts: { sharedOnly?: boolean } = {}) {
  const gran: Granularity = sp.view === "week" ? "week" : "month";
  const periodKey = typeof sp.period === "string" ? sp.period : undefined;
  const withData = await platformsWithData(clientId, opts.sharedOnly);
  const requested = typeof sp.platform === "string" ? sp.platform : undefined;
  const platform: PlatformTab =
    requested === "all" || (AD_PLATFORMS as readonly string[]).includes(requested ?? "")
      ? (requested as PlatformTab)
      : withData.length > 1
        ? "all"
        : ((withData[0] as AdPlatform | undefined) ?? "meta");
  const dbPlatform = platform === "all" ? null : platform;
  const [data, currency] = await Promise.all([
    getAdDashboard({ clientId, platform: dbPlatform, gran, periodKey, today: zonedDayKey(new Date()), sharedOnly: opts.sharedOnly }),
    getImportCurrency(clientId, dbPlatform),
  ]);
  const tabs: PlatformTab[] = ["all", ...MAIN, ...AD_PLATFORMS.filter((p) => !MAIN.includes(p) && withData.includes(p))];
  return { gran, data, currency: currency ?? "SAR", platform, tabs, withData };
}

/** Builds dashboard links that keep the other query params of the page. */
export function dashboardHref(base: string, extra: Record<string, string> = {}) {
  return (gran: Granularity, key?: string) => {
    const q = new URLSearchParams({ ...extra, view: gran, ...(key ? { period: key } : {}) });
    return `${base}${base.includes("?") ? "&" : "?"}${q.toString()}`;
  };
}

export function platformHref(base: string, extra: Record<string, string>, platform: PlatformTab, gran: Granularity, period?: string) {
  const q = new URLSearchParams({ ...extra, platform, view: gran, ...(period ? { period } : {}) });
  return `${base}${base.includes("?") ? "&" : "?"}${q.toString()}`;
}
