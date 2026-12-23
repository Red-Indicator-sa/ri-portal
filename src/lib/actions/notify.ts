"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getI18n } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n/config";
import { emailConfigured, renderMessage, sendClientUpdates, staffRecipient } from "@/lib/notify-email";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "@/lib/email";
import type { FormState } from "@/lib/types";

/** The account manager sends the client one email with everything new since the last one. */
export async function sendClientUpdatesAction(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const { t } = await getI18n();
  const clientId = String(fd.get("client_id") ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(clientId)) return { error: t.common.unexpectedError };
  if (!emailConfigured()) return { error: t.emails.notConfigured };
  const supabase = await createClient();
  const { data: canEdit } = await supabase.rpc("can_edit_client", { p_client_id: clientId });
  if (!canEdit) return { error: t.common.unexpectedError };
  try {
    const r = await sendClientUpdates(clientId);
    revalidatePath(`/clients/${clientId}`);
    if (r.sent === 0 && r.noAddress > 0) return { error: t.emails.noAddress };
    if (r.sent === 0 && r.failed > 0) return { error: t.emails.failed };
    if (r.sent === 0) return { ok: true, message: t.emails.nothingNew };
    return { ok: true, message: fmt(t.emails.sentTo, { count: r.sent }) };
  } catch (e) {
    console.error("send client updates failed", e);
    return { error: t.emails.failed };
  }
}

/** An owner emails someone on the team from the portal's address. */
export async function sendStaffMessageAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff();
  const { t, locale } = await getI18n();
  if (!me.is_owner) return { error: t.common.unexpectedError };
  if (!emailConfigured()) return { error: t.emails.notConfigured };
  const userId = String(fd.get("user_id") ?? "");
  const subject = String(fd.get("subject") ?? "").trim().slice(0, 200);
  const body = String(fd.get("body") ?? "").trim().slice(0, 20000);
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !subject || !body) return { error: t.emails.messageMissing };
  const admin = createAdminClient();
  const { data: target } = await admin.from("profiles").select("email, notify_email, role").eq("id", userId).maybeSingle();
  if (!target || target.role === "client") return { error: t.common.unexpectedError };
  const to = staffRecipient(target);
  if (!to) return { error: t.emails.noAddressStaff };
  try {
    await sendEmail({ to, ...renderMessage({ subject, body, from: me.full_name, locale }) });
    return { ok: true, message: fmt(t.emails.messageSent, { email: to }) };
  } catch (e) {
    console.error("staff message failed", e);
    return { error: t.emails.failed };
  }
}
