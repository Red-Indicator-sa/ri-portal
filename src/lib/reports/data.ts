import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { downloadUrl } from "@/lib/storage";
import { type Granularity, type Period, resolvePeriod, shiftPeriod, trailingPeriods } from "./periods";

export type Totals = {
  spend: number;
  impressions: number;
  reach: number;
  results: number;
  link_clicks: number;
  clicks: number;
  video_views: number;
};

export type Derived = Totals & {
  cpr: number | null; // cost per result
  ctr: number | null; // link clicks / impressions, %
  cpm: number | null;
  cpc: number | null; // cost per link click
  frequency: number | null;
  /** Reach was added up from daily rows, so it overstates unique people. */
  reachApprox: boolean;
  hasData: boolean;
};

export type CampaignTotals = Derived & { platform: string; campaign: string; result_type: string | null };
export type PlatformTotals = Derived & { platform: string };

export type AdImport = {
  id: string;
  client_id: string;
  platform: string;
  file_name: string;
  storage_path: string | null;
  size_bytes: number | null;
  period_start: string;
  period_end: string;
  daily: boolean;
  currency: string | null;
  row_count: number;
  visible_to_client: boolean;
  created_at: string;
  download_url?: string | null;
};

type PeriodRow = Totals & { period_start: string; period_end: string };

const ZERO: Totals = { spend: 0, impressions: 0, reach: 0, results: 0, link_clicks: 0, clicks: 0, video_views: 0 };
const KEYS = Object.keys(ZERO) as (keyof Totals)[];

function add(a: Totals, b: Partial<Totals>): Totals {
  const out = { ...a };
  for (const k of KEYS) out[k] += Number(b[k] ?? 0);
  return out;
}

const ratio = (a: number, b: number, scale = 1) => (b > 0 ? (a / b) * scale : null);

export function derive(t: Totals, reachApprox = false, hasData = true): Derived {
  return {
    ...t,
    cpr: ratio(t.spend, t.results),
    ctr: ratio(t.link_clicks, t.impressions, 100),
    cpm: ratio(t.spend, t.impressions, 1000),
    cpc: ratio(t.spend, t.link_clicks),
    frequency: ratio(t.impressions, t.reach),
    reachApprox,
    hasData,
  };
}

function totalsOf(rows: PeriodRow[], p: Period): Derived {
  const inside = rows.filter((r) => r.period_start >= p.start && r.period_end <= p.end);
  const t = inside.reduce<Totals>((a, r) => add(a, r), { ...ZERO });
  const daily = inside.filter((r) => r.period_start === r.period_end);
  // Adding reach over several days counts the same people again.
  const approx = new Set(daily.map((r) => r.period_start)).size > 1;
  return derive(t, approx, inside.length > 0);
}

/** platform null means every platform. */
export const getLatestDataDay = cache(async (clientId: string, platform: string | null, sharedOnly = false) => {
  const supabase = await createClient();
  let q = supabase.from("ad_imports").select("period_end").eq("client_id", clientId);
  if (platform) q = q.eq("platform", platform);
  if (sharedOnly) q = q.eq("visible_to_client", true);
  const { data } = await q
    .order("period_end", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.period_end as string | undefined) ?? null;
});

export async function getAdDashboard(opts: {
  clientId: string;
  platform: string | null;
  gran: Granularity;
  periodKey?: string;
  today: string;
  sharedOnly?: boolean;
}) {
  const { clientId, platform, gran } = opts;
  const shared = opts.sharedOnly ?? false;
  const latest = await getLatestDataDay(clientId, platform, shared);
  // With no period chosen, open on the latest period that has numbers.
  const period = resolvePeriod(gran, opts.periodKey, opts.periodKey ? opts.today : latest ?? opts.today);
  const trend = trailingPeriods(gran, period, gran === "month" ? 6 : 8);
  const previous = shiftPeriod(gran, period, -1);

  const supabase = await createClient();
  // Whole-range uploads that overlap this period can't be split into weeks.
  let coarseQuery = supabase
    .from("ad_imports")
    .select("id", { count: "exact", head: true })
    .eq("client_id", clientId)
    .eq("daily", false)
    .lte("period_start", period.end)
    .gte("period_end", period.start);
  if (shared) coarseQuery = coarseQuery.eq("visible_to_client", true);
  if (platform) coarseQuery = coarseQuery.eq("platform", platform);
  const [byPeriod, byCampaign, coarseRes, byPlatformRes] = await Promise.all([
    supabase.rpc("ad_totals_by_period", { p_client_id: clientId, p_platform: platform, p_from: trend[0].start, p_to: period.end, p_shared_only: shared }),
    supabase.rpc("ad_totals_by_campaign", { p_client_id: clientId, p_platform: platform, p_from: period.start, p_to: period.end, p_shared_only: shared }),
    coarseQuery,
    platform
      ? Promise.resolve({ data: [] as unknown[], error: null })
      : supabase.rpc("ad_totals_by_platform", { p_client_id: clientId, p_from: period.start, p_to: period.end, p_shared_only: shared }),
  ]);
  const byPlatform: PlatformTotals[] = ((byPlatformRes.data ?? []) as (Totals & { platform: string })[]).map((r) => ({
    ...derive(add({ ...ZERO }, r)),
    platform: r.platform,
  }));
  const coarse = (coarseRes.count ?? 0) > 0;
  if (byPeriod.error) throw byPeriod.error;
  if (byCampaign.error) throw byCampaign.error;
  const rows = (byPeriod.data ?? []) as PeriodRow[];

  const current = totalsOf(rows, period);
  const prev = totalsOf(rows, previous);
  const trendPoints = trend.map((p) => ({ period: p, totals: totalsOf(rows, p) }));

  // Day-by-day series for the chosen period, when the data is daily.
  const days = rows
    .filter((r) => r.period_start === r.period_end && r.period_start >= period.start && r.period_end <= period.end)
    .map((r) => ({ day: r.period_start, totals: derive(add({ ...ZERO }, r)) }));


  const campaigns: CampaignTotals[] = ((byCampaign.data ?? []) as (Totals & { platform: string; campaign: string; result_type: string | null })[]).map(
    (c) => ({ ...derive(add({ ...ZERO }, c), current.reachApprox), platform: c.platform, campaign: c.campaign, result_type: c.result_type }),
  );

  // Results of different kinds (clicks, leads, reach) can't be added together.
  const byType = new Map<string, { results: number; spend: number }>();
  for (const c of campaigns) {
    if (!c.results) continue;
    const key = c.result_type ?? "";
    const cur = byType.get(key) ?? { results: 0, spend: 0 };
    byType.set(key, { results: cur.results + c.results, spend: cur.spend + c.spend });
  }
  const resultsByType = [...byType.entries()]
    .map(([type, v]) => ({ type, results: v.results, cpr: v.results > 0 ? v.spend / v.results : null }))
    .sort((a, b) => b.results - a.results);

  // Only offer "next" up to the latest numbers (or today, whichever is later).
  const next = shiftPeriod(gran, period, 1);
  const limit = latest && latest > opts.today ? latest : opts.today;
  const nextKey = next.start <= limit ? next.key : null;

  return { period, previous, current, prev, trend: trendPoints, days, campaigns, resultsByType, byPlatform, latest, coarse, nextKey };
}

export async function listImports(clientId: string, opts: { withDownloads?: boolean } = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("ad_imports")
    .select("id, client_id, platform, file_name, storage_path, size_bytes, period_start, period_end, daily, currency, row_count, visible_to_client, created_at")
    .eq("client_id", clientId)
    .order("period_start", { ascending: false })
    .order("created_at", { ascending: false })
    .returns<AdImport[]>();
  if (error) throw error;
  const list = data ?? [];
  if (opts.withDownloads) {
    await Promise.all(
      list.map(async (i) => {
        i.download_url = i.storage_path ? await downloadUrl(i.storage_path, i.file_name) : null;
      }),
    );
  }
  return list;
}

export async function getImportCurrency(clientId: string, platform: string | null) {
  const supabase = await createClient();
  let q = supabase.from("ad_imports").select("currency").eq("client_id", clientId);
  if (platform) q = q.eq("platform", platform);
  const { data } = await q
    .not("currency", "is", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data?.currency as string | undefined) ?? null;
}

/** Spend and results this month for every client the user can see (staff overview). */
export async function clientsMonthSummary(clientIds: string[], period: Period, platform: string | null = null) {
  const supabase = await createClient();
  const out: Record<string, Derived> = {};
  await Promise.all(
    clientIds.map(async (id) => {
      const { data } = await supabase.rpc("ad_totals_by_period", { p_client_id: id, p_platform: platform, p_from: period.start, p_to: period.end });
      const rows = (data ?? []) as PeriodRow[];
      out[id] = totalsOf(rows, period);
    }),
  );
  return out;
}

/** Platforms this client has uploads for, most recent first. */
export async function platformsWithData(clientId: string, sharedOnly = false) {
  const supabase = await createClient();
  let q = supabase.from("ad_imports").select("platform").eq("client_id", clientId);
  if (sharedOnly) q = q.eq("visible_to_client", true);
  const { data } = await q.order("created_at", { ascending: false });
  return [...new Set((data ?? []).map((r) => r.platform as string))];
}
