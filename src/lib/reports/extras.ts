import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Period } from "./periods";

/** Riyadh is UTC+3 all year, so calendar days map to fixed UTC bounds. */
const bounds = (p: Period) => ({ from: `${p.start}T00:00:00+03:00`, to: `${p.end}T23:59:59.999+03:00` });

export type ReportExtras = {
  posts: { published: number; approved: number; inReview: number };
  plan: { total: number; approved: number } | null;
  meetings: number;
};

/** Content and meeting counts for the report, limited to what the client can see. */
export async function loadReportExtras(clientId: string, period: Period, monthly: boolean): Promise<ReportExtras> {
  const supabase = await createClient();
  const { from, to } = bounds(period);
  const [posts, plan, meetings] = await Promise.all([
    supabase
      .from("content_posts")
      .select("status")
      .eq("client_id", clientId)
      .gte("scheduled_at", from)
      .lte("scheduled_at", to)
      .in("status", ["pending_review", "changes_requested", "approved", "published"]),
    monthly
      ? supabase.from("content_plan_items").select("status").eq("client_id", clientId).eq("month", period.start).neq("status", "draft")
      : Promise.resolve({ data: null }),
    supabase
      .from("client_requests")
      .select("id", { count: "exact", head: true })
      .eq("client_id", clientId)
      .eq("kind", "meeting")
      .in("status", ["accepted", "done"])
      .gte("scheduled_at", from)
      .lte("scheduled_at", to),
  ]);
  const s = (posts.data ?? []).map((r) => r.status as string);
  const items = plan.data as { status: string }[] | null;
  return {
    posts: {
      published: s.filter((x) => x === "published").length,
      approved: s.filter((x) => x === "approved").length,
      inReview: s.filter((x) => x === "pending_review" || x === "changes_requested").length,
    },
    plan: items ? { total: items.length, approved: items.filter((i) => i.status === "approved").length } : null,
    meetings: meetings.count ?? 0,
  };
}
