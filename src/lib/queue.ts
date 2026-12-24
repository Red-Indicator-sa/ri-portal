import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";

type ClientRef = Pick<Client, "id" | "name" | "name_ar" | "logo_url" | "brand_color">;
export type QueueItem = {
  key: string;
  kind: "request" | "changes" | "ideaChanges" | "ideaProduce" | "post" | "idea" | "meeting";
  title: string;
  at: string;
  href: string;
  client: ClientRef | null;
};

const CLIENT = "client:clients(id, name, name_ar, logo_url, brand_color)";
const monthOf = (d: string) => d.slice(0, 7);

/** Everything waiting on the agency across the accounts this user can see (RLS), oldest first. */
export async function staffQueue(limit = 12): Promise<{ items: QueueItem[]; total: number }> {
  const supabase = await createClient();
  const [req, posts, ideas] = await Promise.all([
    supabase.from("client_requests").select(`id, client_id, title, created_at, ${CLIENT}`).eq("status", "open").returns<{ id: string; client_id: string; title: string; created_at: string; client: ClientRef | null }[]>(),
    supabase.from("content_posts").select(`id, client_id, title, updated_at, ${CLIENT}`).eq("status", "changes_requested").returns<{ id: string; client_id: string; title: string; updated_at: string; client: ClientRef | null }[]>(),
    supabase
      .from("content_plan_items")
      .select(`id, client_id, title, status, post_id, month, updated_at, ${CLIENT}`)
      .or("status.eq.changes_requested,and(status.eq.approved,post_id.is.null)")
      .returns<{ id: string; client_id: string; title: string; status: string; post_id: string | null; month: string; updated_at: string; client: ClientRef | null }[]>(),
  ]);
  const items: QueueItem[] = [
    ...(req.data ?? []).map((r) => ({ key: `r${r.id}`, kind: "request" as const, title: r.title, at: r.created_at, href: `/clients/${r.client_id}?tab=requests`, client: r.client })),
    ...(posts.data ?? []).map((p) => ({ key: `p${p.id}`, kind: "changes" as const, title: p.title, at: p.updated_at, href: `/content/${p.id}`, client: p.client })),
    ...(ideas.data ?? []).map((i) => ({
      key: `i${i.id}`,
      kind: i.status === "changes_requested" ? ("ideaChanges" as const) : ("ideaProduce" as const),
      title: i.title,
      at: i.updated_at,
      href: `/clients/${i.client_id}?tab=plan&month=${monthOf(i.month)}`,
      client: i.client,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  return { items: items.slice(0, limit), total: items.length };
}

/** What the client needs to answer, for the portal home. */
export async function clientWaiting(clientId: string, link: (path: string) => string): Promise<QueueItem[]> {
  const supabase = await createClient();
  const [posts, ideas, meetings] = await Promise.all([
    supabase.from("content_posts").select("id, title, updated_at").eq("client_id", clientId).eq("status", "pending_review"),
    supabase.from("content_plan_items").select("id, title, month, updated_at").eq("client_id", clientId).eq("status", "pending_review"),
    supabase.from("client_requests").select("id, title, created_at").eq("client_id", clientId).eq("status", "proposed"),
  ]);
  return [
    ...(posts.data ?? []).map((p) => ({ key: `p${p.id}`, kind: "post" as const, title: p.title, at: p.updated_at, href: link(`/portal/content/${p.id}`), client: null })),
    ...(ideas.data ?? []).map((i) => ({ key: `i${i.id}`, kind: "idea" as const, title: i.title, at: i.updated_at, href: link(`/portal/plan?month=${monthOf(i.month)}`), client: null })),
    ...(meetings.data ?? []).map((m) => ({ key: `m${m.id}`, kind: "meeting" as const, title: m.title, at: m.created_at, href: link("/portal/requests"), client: null })),
  ].sort((a, b) => a.at.localeCompare(b.at));
}
