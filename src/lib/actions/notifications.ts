"use server";

import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { unreadNotificationCount } from "@/lib/notifications";
import { pendingFor } from "@/lib/pending";

/** Badge data for the menu: unread notifications and actions waiting on the user. */
export async function navStatusAction() {
  const me = await requireUser();
  const [unread, pending] = await Promise.all([unreadNotificationCount(), pendingFor(me.role)]);
  return { unread, pending };
}

export async function markNotificationsReadAction() {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_notifications_read", { p_ids: null });
  if (error) console.error("mark notifications read failed", error);
}
