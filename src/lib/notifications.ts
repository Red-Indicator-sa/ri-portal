import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { ActivityEntry, Role } from "@/lib/types";

export type Notification = { id: number; created_at: string; read_at: string | null; activity: ActivityEntry | null };

export async function listNotifications(limit = 60) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select(
      "id, created_at, read_at, activity:activity_log(id, client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client, created_at, actor:profiles!activity_log_actor_id_fkey(full_name), client:clients(id, name, name_ar))",
    )
    .order("created_at", { ascending: false })
    .limit(limit)
    .returns<Notification[]>();
  if (error) throw error;
  return data ?? [];
}

export async function unreadNotificationCount() {
  const supabase = await createClient();
  const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null);
  return count ?? 0;
}

/** Where a notification takes you. */
export function notificationHref(a: ActivityEntry, role: Role) {
  const client = role === "client";
  const c = a.client_id;
  switch (a.entity_type) {
    case "post":
      return a.entity_id ? (client ? `/portal/content/${a.entity_id}` : `/content/${a.entity_id}`) : null;
    case "request":
      return client ? "/portal/requests" : `/clients/${c}?tab=requests`;
    case "plan":
    case "plan_item":
      return client ? "/portal/plan" : `/clients/${c}?tab=plan`;
    case "contract":
      return client ? "/portal/files" : `/clients/${c}`;
    case "ad_import":
      return client ? "/portal/reports" : `/clients/${c}?tab=reports`;
    case "file":
      return client ? "/portal/files" : `/clients/${c}?tab=files`;
    default:
      return client ? "/portal" : c ? `/clients/${c}?tab=activity` : null;
  }
}
