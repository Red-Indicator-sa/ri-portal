import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { ActivityEntry, Client, ClientStatus, Profile, Role } from "@/lib/types";

export type MemberRow = {
  user_id: string;
  is_lead: boolean;
  created_at: string;
  profile: Pick<Profile, "id" | "full_name" | "role" | "email" | "username" | "job_title" | "is_active" | "avatar_url"> | null;
};

export type ClientWithMembers = Client & { client_members: MemberRow[] };

const MEMBER_SELECT =
  "user_id, is_lead, created_at, profile:profiles!client_members_user_id_fkey(id, full_name, role, email, username, job_title, is_active, avatar_url)";

export async function listClients(filters: { q?: string; status?: ClientStatus | "" } = {}) {
  const supabase = await createClient();
  let query = supabase
    .from("clients")
    .select(`*, client_members(${MEMBER_SELECT})`)
    .order("status", { ascending: true })
    .order("name", { ascending: true });

  if (filters.status) query = query.eq("status", filters.status);
  if (filters.q) {
    const q = filters.q.replace(/[%,()]/g, " ").trim();
    if (q) query = query.or(`name.ilike.%${q}%,name_ar.ilike.%${q}%,industry.ilike.%${q}%`);
  }
  const { data, error } = await query.returns<ClientWithMembers[]>();
  if (error) throw error;
  return data ?? [];
}

export const getClient = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase
    .from("clients")
    .select(`*, client_members(${MEMBER_SELECT})`)
    .eq("id", id)
    .maybeSingle<ClientWithMembers>();
  return data;
});

export async function getInternalNotes(clientId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("client_internal_notes")
    .select("notes, updated_at")
    .eq("client_id", clientId)
    .maybeSingle<{ notes: string; updated_at: string }>();
  return data;
}

const ACTIVITY_SELECT =
  "id, client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client, created_at, actor:profiles!activity_log_actor_id_fkey(full_name), client:clients(id, name, name_ar)";

export async function getActivity({
  clientId,
  limit = 30,
  clientVisibleOnly = false,
}: {
  clientId?: string;
  limit?: number;
  clientVisibleOnly?: boolean;
}) {
  const supabase = await createClient();
  let query = supabase.from("activity_log").select(ACTIVITY_SELECT).order("created_at", { ascending: false }).limit(limit);
  if (clientId) query = query.eq("client_id", clientId);
  if (clientVisibleOnly) query = query.eq("visible_to_client", true);
  const { data, error } = await query.returns<ActivityEntry[]>();
  if (error) throw error;
  return data ?? [];
}

export async function getDashboardStats() {
  const supabase = await createClient();
  const [clients, staff, clientUsers] = await Promise.all([
    supabase.from("clients").select("status"),
    supabase.from("profiles").select("id", { count: "exact", head: true }).in("role", ["admin", "team"]).eq("is_active", true),
    supabase.from("profiles").select("id", { count: "exact", head: true }).eq("role", "client").eq("is_active", true),
  ]);
  const statuses = (clients.data ?? []) as { status: ClientStatus }[];
  return {
    active: statuses.filter((c) => c.status === "active").length,
    onboarding: statuses.filter((c) => c.status === "onboarding").length,
    total: statuses.length,
    staff: staff.count ?? 0,
    clientUsers: clientUsers.count ?? 0,
  };
}

export async function listStaff() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email, username, role, job_title, phone, avatar_url, locale, is_active, is_owner, created_at, client_members!client_members_user_id_fkey(client_id)")
    .in("role", ["admin", "team"])
    .order("is_owner", { ascending: false })
    .order("role")
    .order("full_name")
    .returns<(Profile & { client_members: { client_id: string }[] })[]>();
  if (error) throw error;
  return data ?? [];
}

/** Last sign-in per user id. Admin only: reads from Supabase Auth. */
export async function getLastSignIns(): Promise<Record<string, string | null>> {
  try {
    const admin = createAdminClient();
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    return Object.fromEntries((data?.users ?? []).map((u) => [u.id, u.last_sign_in_at ?? null]));
  } catch {
    return {};
  }
}

/** Clients that the current client user can see (normally exactly one). */
export async function listMyClients() {
  const supabase = await createClient();
  const { data } = await supabase.from("clients").select("*").order("name").returns<Client[]>();
  return data ?? [];
}

export function teamOf(client: ClientWithMembers) {
  return client.client_members
    .filter((m) => m.profile && m.profile.role !== "client")
    .sort((a, b) => Number(b.is_lead) - Number(a.is_lead));
}

export function loginsOf(client: ClientWithMembers) {
  return client.client_members.filter((m) => m.profile?.role === "client");
}

export function isPlaceholderEmail(email: string | null | undefined) {
  const domain = process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com";
  return !email || email.toLowerCase().endsWith(`@${domain.toLowerCase()}`);
}

export type { Role };
