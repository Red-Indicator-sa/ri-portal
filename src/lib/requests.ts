import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Client } from "@/lib/types";

export type RequestKind = "content" | "meeting" | "other";
export type RequestStatus = "open" | "proposed" | "accepted" | "declined" | "done" | "cancelled";
export const REQUEST_KINDS: RequestKind[] = ["content", "meeting", "other"];

export type ClientRequest = {
  id: string;
  client_id: string;
  kind: RequestKind;
  title: string;
  details: string;
  preferred_at: string | null;
  alternative_at: string | null;
  meeting_mode: "online" | "in_person" | null;
  status: RequestStatus;
  scheduled_at: string | null;
  meeting_url: string | null;
  response: string | null;
  plan_item_id: string | null;
  handled_at: string | null;
  created_at: string;
  creator: { full_name: string; role: string } | null;
  handler: { full_name: string } | null;
  client: Pick<Client, "id" | "name" | "name_ar" | "logo_url" | "brand_color"> | null;
};

const SELECT =
  "*, creator:profiles!client_requests_created_by_fkey(full_name, role), handler:profiles!client_requests_handled_by_fkey(full_name), client:clients(id, name, name_ar, logo_url, brand_color)";

/** Requests the current user can see (RLS), open ones first, newest first. */
export async function listRequests(opts: { clientId?: string; statuses?: RequestStatus[]; limit?: number } = {}) {
  const supabase = await createClient();
  let q = supabase.from("client_requests").select(SELECT);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  if (opts.statuses?.length) q = q.in("status", opts.statuses);
  q = q.order("created_at", { ascending: false }).limit(opts.limit ?? 200);
  const { data, error } = await q.returns<ClientRequest[]>();
  if (error) throw error;
  const rank = (r: ClientRequest) => (r.status === "open" || r.status === "proposed" ? 0 : r.status === "accepted" ? 1 : 2);
  return (data ?? []).sort((a, b) => rank(a) - rank(b));
}

/** Accepted meetings that have not happened yet, soonest first. */
export async function upcomingMeetings(clientId?: string) {
  const supabase = await createClient();
  let q = supabase
    .from("client_requests")
    .select(SELECT)
    .eq("kind", "meeting")
    .eq("status", "accepted")
    .gte("scheduled_at", new Date(Date.now() - 2 * 3600_000).toISOString())
    .order("scheduled_at", { ascending: true })
    .limit(10);
  if (clientId) q = q.eq("client_id", clientId);
  const { data, error } = await q.returns<ClientRequest[]>();
  if (error) throw error;
  return data ?? [];
}

export async function openRequestCount() {
  const supabase = await createClient();
  const { count } = await supabase.from("client_requests").select("id", { count: "exact", head: true }).eq("status", "open");
  return count ?? 0;
}
