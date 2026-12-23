"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { FormState } from "@/lib/types";
import { createUser, echo, readNewUser } from "@/lib/users-core";

// ----------------------------------------------------------------------------
// Team (agency staff)
// ----------------------------------------------------------------------------
export async function createStaffUser(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireAdmin();
  const { t } = await getI18n();
  // Admin is reserved for the owners; everyone added here joins as team.
  const input = readNewUser(formData, "team");
  const result = await createUser(input, t);
  if (!result.id) return { error: result.error, fieldErrors: result.fieldErrors, values: echo(input) };
  revalidatePath("/team");
  return { ok: true, message: t.users.created };
}

/** Owners can't be disabled, reset or deleted from the app (the database enforces it too). */
async function isOwner(userId: string) {
  const admin = createAdminClient();
  const { data } = await admin.from("profiles").select("is_owner").eq("id", userId).maybeSingle();
  return Boolean(data?.is_owner);
}

export async function deleteUserAction(formData: FormData) {
  const me = await requireAdmin();
  const userId = String(formData.get("user_id") ?? "");
  if (!userId || userId === me.id || (await isOwner(userId))) return;
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (error) console.error("deleteUser failed", error);
  revalidatePath("/team");
  const clientId = formData.get("client_id");
  if (typeof clientId === "string" && clientId) revalidatePath(`/clients/${clientId}`);
}

// ----------------------------------------------------------------------------
// Any user: enable / disable, reset password
// ----------------------------------------------------------------------------
export async function setUserActive(formData: FormData) {
  const me = await requireAdmin();
  const userId = String(formData.get("user_id") ?? "");
  const active = formData.get("active") === "true";
  if (!userId || userId === me.id || (await isOwner(userId))) return;

  const admin = createAdminClient();
  // A ban blocks new sign-ins and token refreshes; is_active makes RLS deny
  // everything immediately, even for a session that is still open.
  await admin.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  await admin.from("profiles").update({ is_active: active }).eq("id", userId);

  revalidatePath("/team");
  const clientId = formData.get("client_id");
  if (typeof clientId === "string" && clientId) revalidatePath(`/clients/${clientId}`);
}

export async function resetUserPassword(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const { t } = await getI18n();
  const userId = String(formData.get("user_id") ?? "");
  const password = String(formData.get("password") ?? "");
  if (userId !== me.id && (await isOwner(userId))) return { error: t.common.unexpectedError };
  if (password.length < 8) return { error: t.users.weakPassword };
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) return { error: error.code === "weak_password" ? t.users.weakPassword : t.common.unexpectedError };
  return { ok: true, message: t.clientPage.passwordReset };
}

// ----------------------------------------------------------------------------
// Client logins
// ----------------------------------------------------------------------------
export async function createClientLogin(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const { t } = await getI18n();
  const clientId = String(formData.get("client_id") ?? "");

  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("id").eq("id", clientId).maybeSingle();
  if (!client) return { error: t.common.unexpectedError };

  const input = readNewUser(formData, "client");
  const result = await createUser(input, t);
  if (!result.id) return { error: result.error, fieldErrors: result.fieldErrors, values: echo(input) };

  const { error } = await supabase
    .from("client_members")
    .insert({ client_id: clientId, user_id: result.id, added_by: me.id });
  if (error) {
    console.error("link client login failed", error);
    return { error: t.common.unexpectedError };
  }

  revalidatePath(`/clients/${clientId}`);
  return { ok: true, message: t.users.created };
}
