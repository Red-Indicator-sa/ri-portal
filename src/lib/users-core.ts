import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Dictionary } from "@/lib/i18n/en";
import type { Role } from "@/lib/types";

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function loginDomain() {
  return process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com";
}

export type NewUser = {
  fullName: string;
  email: string;
  username: string;
  password: string;
  role: Role;
  jobTitle?: string;
};

export function readNewUser(formData: FormData, role: Role): NewUser {
  return {
    fullName: String(formData.get("full_name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim().toLowerCase(),
    username: String(formData.get("username") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
    jobTitle: String(formData.get("job_title") ?? "").trim() || undefined,
    role,
  };
}

export function echo(u: NewUser) {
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
export async function createUser(u: NewUser, t: Dictionary): Promise<{ id?: string; error?: string; fieldErrors?: Record<string, string> }> {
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

