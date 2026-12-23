import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Role } from "@/lib/types";

export type Pending = Partial<Record<"requests" | "content" | "plan" | "clients", number>>;

/** Things waiting on this user, per menu item. RLS scopes every count to their accounts. */
export async function pendingFor(role: Role): Promise<Pending> {
  const supabase = await createClient();
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  if (role === "client") {
    const [requests, plan, content] = await Promise.all([
      count(supabase.from("client_requests").select("id", { count: "exact", head: true }).eq("status", "proposed")),
      count(supabase.from("content_plan_items").select("id", { count: "exact", head: true }).eq("status", "pending_review")),
      count(supabase.from("content_posts").select("id", { count: "exact", head: true }).eq("status", "pending_review")),
    ]);
    return { requests, plan, content };
  }
  const [requests, content, ideas, changes] = await Promise.all([
    count(supabase.from("client_requests").select("id", { count: "exact", head: true }).eq("status", "open")),
    count(supabase.from("content_posts").select("id", { count: "exact", head: true }).eq("status", "changes_requested")),
    count(supabase.from("content_plan_items").select("id", { count: "exact", head: true }).eq("status", "approved").is("post_id", null)),
    count(supabase.from("content_plan_items").select("id", { count: "exact", head: true }).eq("status", "changes_requested")),
  ]);
  return { requests, content, clients: ideas + changes };
}
