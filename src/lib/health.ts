import "server-only";
import { createClient } from "@/lib/supabase/server";
import { clientsMonthSummary, getLatestDataDay, type Derived } from "@/lib/reports/data";
import { monthPeriod, type Period } from "@/lib/reports/periods";
import type { Client } from "@/lib/types";
import { resultKey } from "@/lib/reports/result-types";

type CampaignLike = { result_type: string | null; results: number; spend: number };

/** Results and their cost for the kind of result the goal counts. Null when the goal counts all results. */
export function countedResults(type: string | null, campaigns: CampaignLike[] | null) {
  if (!type || !campaigns) return null;
  const hit = campaigns.filter((c) => resultKey(c.result_type) === type);
  const results = hit.reduce((a, c) => a + Number(c.results || 0), 0);
  const spend = hit.reduce((a, c) => a + Number(c.spend || 0), 0);
  return { results, cpr: results > 0 ? spend / results : null };
}

export type Pacing = {
  budget: number;
  spend: number;
  /** Spend divided by what should have been spent by the latest day with numbers (1 = on pace). */
  pace: number | null;
  /** Spend projected to the end of the month at the current daily rate. */
  projected: number | null;
  /** Last day the numbers cover, within the month. */
  asOf: string | null;
};

export type Goals = {
  pacing: Pacing | null;
  results: { target: number; actual: number; projected: number | null } | null;
  cpr: { target: number; actual: number | null } | null;
};

const daysIn = (p: Period) => Number(p.end.slice(8));

/** Budget pacing and goal progress for one client and month. */
export function goalsOf(
  client: Pick<Client, "monthly_budget" | "target_results" | "target_cpr" | "target_result_type">,
  totals: Derived,
  period: Period,
  latest: string | null,
  campaigns: CampaignLike[] | null = null,
): Goals {
  const counted = countedResults(client.target_result_type, campaigns);
  const actualResults = counted ? counted.results : totals.results;
  const actualCpr = counted ? counted.cpr : totals.cpr;
  const asOf = latest && latest >= period.start ? (latest > period.end ? period.end : latest) : null;
  const elapsed = asOf ? Number(asOf.slice(8)) : 0;
  const frac = elapsed > 0 ? elapsed / daysIn(period) : 0;
  const project = (n: number) => (frac > 0 ? n / frac : null);
  const budget = client.monthly_budget ? Number(client.monthly_budget) : 0;
  return {
    pacing:
      budget > 0
        ? { budget, spend: totals.spend, pace: frac > 0 ? totals.spend / (budget * frac) : null, projected: project(totals.spend), asOf }
        : null,
    results: client.target_results ? { target: client.target_results, actual: actualResults, projected: project(actualResults) } : null,
    cpr: client.target_cpr ? { target: Number(client.target_cpr), actual: actualCpr } : null,
  };
}

export type PaceTone = "good" | "warn" | "bad" | "none";
/** Within 15% of plan is on track, within 30% needs a look, beyond that is off. */
export function paceTone(pace: number | null): PaceTone {
  if (pace === null) return "none";
  const off = Math.abs(pace - 1);
  return off <= 0.15 ? "good" : off <= 0.3 ? "warn" : "bad";
}

export type AccountHealth = {
  clientId: string;
  totals: Derived | null;
  goals: Goals;
  onUs: number;
  onClient: number;
  oldestOnClient: string | null;
  lastActivity: string | null;
  level: "good" | "watch" | "risk";
  reasons: ("idle" | "pace" | "results" | "waitingUs" | "waitingClient")[];
};

const DAY = 86_400_000;

/** One row per client: what is waiting on whom, spend against budget, and how lively the account is. */
export async function accountHealth(clients: Client[], today: string): Promise<AccountHealth[]> {
  if (clients.length === 0) return [];
  const supabase = await createClient();
  const ids = clients.map((c) => c.id);
  const period = monthPeriod(today.slice(0, 7));
  const [summary, latest, requests, posts, plan, activity, campaigns] = await Promise.all([
    clientsMonthSummary(ids, period),
    Promise.all(ids.map(async (id) => [id, await getLatestDataDay(id, null)] as const)).then(Object.fromEntries) as Promise<Record<string, string | null>>,
    supabase.from("client_requests").select("client_id, status, created_at").in("client_id", ids).in("status", ["open", "proposed"]),
    supabase.from("content_posts").select("client_id, status, updated_at").in("client_id", ids).in("status", ["pending_review", "changes_requested"]),
    supabase.from("content_plan_items").select("client_id, status, post_id, updated_at").in("client_id", ids).in("status", ["pending_review", "changes_requested", "approved"]),
    Promise.all(
      ids.map(async (id) => {
        const { data } = await supabase.from("activity_log").select("created_at").eq("client_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();
        return [id, (data?.created_at as string | undefined) ?? null] as const;
      }),
    ).then(Object.fromEntries) as Promise<Record<string, string | null>>,
    Promise.all(
      clients
        .filter((c) => c.target_result_type)
        .map(async (c) => {
          const { data } = await supabase.rpc("ad_totals_by_campaign", { p_client_id: c.id, p_platform: null, p_from: period.start, p_to: period.end });
          return [c.id, (data ?? []) as CampaignLike[]] as const;
        }),
    ).then(Object.fromEntries) as Promise<Record<string, CampaignLike[]>>,
  ]);

  const now = Date.now();
  return clients.map((c) => {
    let onUs = 0;
    let onClient = 0;
    let oldest: string | null = null;
    const waitClient = (at: string) => {
      onClient++;
      if (!oldest || at < oldest) oldest = at;
    };
    for (const r of requests.data ?? []) {
      if (r.client_id !== c.id) continue;
      if (r.status === "open") onUs++;
      else waitClient(r.created_at);
    }
    for (const p of posts.data ?? []) {
      if (p.client_id !== c.id) continue;
      if (p.status === "changes_requested") onUs++;
      else waitClient(p.updated_at);
    }
    for (const i of plan.data ?? []) {
      if (i.client_id !== c.id) continue;
      if (i.status === "pending_review") waitClient(i.updated_at);
      else if (i.status === "changes_requested" || (i.status === "approved" && !i.post_id)) onUs++;
    }
    const totals = summary[c.id] ?? null;
    const goals = totals ? goalsOf(c, totals, period, latest[c.id] ?? null, campaigns[c.id] ?? null) : { pacing: null, results: null, cpr: null };
    const reasons: AccountHealth["reasons"] = [];
    const last = activity[c.id] ?? null;
    if (c.status === "active" && (!last || now - new Date(last).getTime() > 14 * DAY)) reasons.push("idle");
    if (paceTone(goals.pacing?.pace ?? null) === "bad") reasons.push("pace");
    const resPace = goals.results?.projected != null ? goals.results.projected / goals.results.target : null;
    if (resPace !== null && resPace < 0.7) reasons.push("results");
    if (onUs >= 3) reasons.push("waitingUs");
    if (oldest && now - new Date(oldest).getTime() > 3 * DAY) reasons.push("waitingClient");
    const level = reasons.some((r) => r === "idle" || r === "pace" || r === "results") ? "risk" : reasons.length > 0 ? "watch" : "good";
    return { clientId: c.id, totals, goals, onUs, onClient, oldestOnClient: oldest, lastActivity: last, level, reasons };
  });
}
