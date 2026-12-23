"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { Dictionary } from "@/lib/i18n/en";
import type { FormState, Role } from "@/lib/types";

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loginDomain() {
  return process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com";
}

type NewUser = {
  fullName: string;
  email: string;
  username: string;
  password: string;
  role: Role;
  jobTitle?: string;
};

function readNewUser(formData: FormData, role: Role): NewUser {
  return {
    fullName: String(formData.get("full_name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    username: String(formData.get("username") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
    jobTitle: String(formData.get("job_title") ?? "").trim() || undefined,
    role,
  };
}

function echo(u: NewUser) {
  return { full_name: u.fullName, email: u.email, username: u.username, job_title: u.jobTitle ?? "", role: u.role };
}

function validateNewUser(u: NewUser, t: Dictionary): Record<string, string> | null {
  const errors: Record<string, string> = {};
  if (!u.fullName) errors.full_name = t.users.nameRequired;
  if (!u.email && !u.username) errors.username = t.users.needEmailOrUsername;
  if (u.email && !EMAIL_RE.test(u.email)) errors.email = t.users.invalidEmail;
  if (u.username && !USERNAME_RE.test(u.username)) errors.username = t.users.invalidUsername;
  if (u.password.length < 8) errors.password = t.users.weakPassword;
  return Object.keys(errors).length ? errors : null;
}

/**
 * Creates an auth user plus profile (via the DB trigger). Users without an
 * email get a login address on PORTAL_LOGIN_EMAIL_DOMAIN so they can sign in
 * with username + password. Caller must already be authorized as admin.
 */
async function createUser(u: NewUser, t: Dictionary): Promise<{ id?: string; error?: string; fieldErrors?: Record<string, string> }> {
  const fieldErrors = validateNewUser(u, t);
  if (fieldErrors) return { fieldErrors, error: Object.values(fieldErrors)[0] };

  const admin = createAdminClient();
  if (u.username) {
    const { data: taken } = await admin.from("profiles").select("id").eq("username", u.username).maybeSingle();
    if (taken) return { fieldErrors: { username: t.users.usernameTaken }, error: t.users.usernameTaken };
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: u.email || `${u.username}@${loginDomain()}`,
    password: u.password,
    email_confirm: true,
    app_metadata: { role: u.role, ...(u.username ? { username: u.username } : {}) },
    user_metadata: { full_name: u.fullName },
  });

  if (error || !data.user) {
    const taken = error?.code === "email_exists" || /already/i.test(error?.message ?? "");
    if (taken) return { fieldErrors: { email: t.users.emailTaken }, error: t.users.emailTaken };
    if (error?.code === "weak_password") return { fieldErrors: { password: t.users.weakPassword }, error: t.users.weakPassword };
    console.error("createUser failed", error);
    return { error: t.common.unexpectedError };
  }

  if (u.jobTitle) {
    await admin.from("profiles").update({ job_title: u.jobTitle }).eq("id", data.user.id);
  }
  return { id: data.user.id };
}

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
