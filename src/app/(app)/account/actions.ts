"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { FormState } from "@/lib/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUser, echo, readNewUser } from "@/lib/users-core";
import { MAX_CLIENT_TEAMMATES, listClientTeammates } from "@/lib/client-team";

export async function updateProfile(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const full_name = String(formData.get("full_name") ?? "").trim();
  if (!full_name) return { error: t.users.nameRequired, fieldErrors: { full_name: t.users.nameRequired } };
  const supabase = await createClient();
  const { error } = await supabase
    .from("profiles")
    .update({
      full_name,
      job_title: String(formData.get("job_title") ?? "").trim() || null,
      phone: String(formData.get("phone") ?? "").trim() || null,
    })
    .eq("id", me.id);
  if (error) return { error: t.common.unexpectedError };
  revalidatePath("/", "layout");
  return { ok: true, message: t.common.saved };
}

export async function changePassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (next.length < 8) return { error: t.users.weakPassword, fieldErrors: { new_password: t.users.weakPassword } };
  if (next !== confirm) return { error: t.account.mismatch, fieldErrors: { confirm_password: t.account.mismatch } };

  const supabase = await createClient();
  // Re-check the current password before allowing the change.
  const { data: userData } = await supabase.auth.getUser();
  const email = userData.user?.email ?? me.email;
  if (!email) return { error: t.common.unexpectedError };
  const { error: signInError } = await supabase.auth.signInWithPassword({ email, password: current });
  if (signInError) return { error: t.account.wrongPassword, fieldErrors: { current_password: t.account.wrongPassword } };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: error.code === "weak_password" ? t.users.weakPassword : t.common.unexpectedError };
  return { ok: true, message: t.account.passwordChanged };
}

// ----------------------------------------------------------------------------
// Profile picture
// ----------------------------------------------------------------------------
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export async function updateAvatarAction(dataUrl: string | null): Promise<{ ok: boolean; error?: string }> {
  const me = await requireUser();
  const { t } = await getI18n();
  if (dataUrl !== null && (!AVATAR_RE.test(dataUrl) || dataUrl.length > 200000)) return { ok: false, error: t.account.photoInvalid };
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ avatar_url: dataUrl }).eq("id", me.id);
  if (error) return { ok: false, error: t.common.unexpectedError };
  revalidatePath("/", "layout");
  return { ok: true };
}

// ----------------------------------------------------------------------------
// Client teammates: a client can give up to 2 colleagues their own login.
// ----------------------------------------------------------------------------
async function myClientAccount() {
  const me = await requireUser();
  if (me.role !== "client") return null;
  const supabase = await createClient();
  const { data } = await supabase.from("client_members").select("client_id").eq("user_id", me.id).limit(1).maybeSingle();
  return data ? { me, clientId: data.client_id as string } : null;
}

export async function addTeammateAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const ctx = await myClientAccount();
  if (!ctx) return { error: t.common.unexpectedError };
  const admin = createAdminClient();

  const team = await listClientTeammates(ctx.clientId);
  if (team.filter((m) => m.addedByClient).length >= MAX_CLIENT_TEAMMATES) return { error: t.account.teamFull };

  const input = readNewUser(formData, "client");
  input.email = "";
  const result = await createUser(input, t);
  if (!result.id) return { error: result.error, fieldErrors: result.fieldErrors, values: echo(input) };

  const { error } = await admin.from("client_members").insert({ client_id: ctx.clientId, user_id: result.id, added_by: ctx.me.id });
  if (error) {
    // Over the limit (checked again by the database) or another failure: undo the login.
    await admin.auth.admin.deleteUser(result.id);
    return { error: error.code === "23514" ? t.account.teamFull : t.common.unexpectedError };
  }
  revalidatePath("/account");
  return { ok: true, message: t.users.created };
}

export async function removeTeammateAction(formData: FormData) {
  const ctx = await myClientAccount();
  const userId = String(formData.get("user_id") ?? "");
  if (!ctx || !userId || userId === ctx.me.id) return;
  const team = await listClientTeammates(ctx.clientId);
  // Clients can only remove teammates that a client added, never the agency's logins.
  if (!team.some((m) => m.id === userId && m.addedByClient)) return;
  await createAdminClient().auth.admin.deleteUser(userId);
  revalidatePath("/account");
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function updateNotifyAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const email = String(formData.get("notify_email") ?? "").trim().toLowerCase();
  const on = formData.get("email_notifications") === "on";
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) {
    return { error: t.account.notifyEmailInvalid, fieldErrors: { notify_email: t.account.notifyEmailInvalid } };
  }
  const supabase = await createClient();
  const { error } = await supabase.from("profiles").update({ notify_email: email || null, email_notifications: on }).eq("id", me.id);
  if (error) {
    console.error("update notify failed", error);
    return { error: t.common.unexpectedError };
  }
  revalidatePath("/account");
  return { ok: true, message: t.common.saved };
}
