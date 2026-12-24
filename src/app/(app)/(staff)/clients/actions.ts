"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClientLogin } from "@/lib/actions/users";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireAdmin, requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { RESULT_KEYS } from "@/lib/reports/result-types";
import { CLIENT_STATUSES, type FormState } from "@/lib/types";

const optionalText = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v));

const clientSchema = z.object({
  name: z.string().trim().min(1),
  name_ar: optionalText,
  industry: optionalText,
  website: optionalText,
  logo_url: optionalText.refine((v) => v === null || /^https:\/\//.test(v), "https"),
  brand_color: optionalText.refine((v) => v === null || /^#[0-9a-fA-F]{6}$/.test(v), "color"),
  status: z.enum(CLIENT_STATUSES as [string, ...string[]]),
  contract_start: optionalText,
  monthly_budget: optionalText.transform((v) => (v === null ? null : Number(v))).refine((v) => v === null || (Number.isFinite(v) && v >= 0)),
  target_results: optionalText.transform((v) => (v === null ? null : Math.round(Number(v)))).refine((v) => v === null || (Number.isFinite(v) && v > 0)),
  target_cpr: optionalText.transform((v) => (v === null ? null : Number(v))).refine((v) => v === null || (Number.isFinite(v) && v > 0)),
  target_label: optionalText.refine((v) => v === null || v.length <= 60),
  target_result_type: optionalText.refine((v) => v === null || (RESULT_KEYS as readonly string[]).includes(v)),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/),
  contact_name: optionalText,
  contact_email: optionalText,
  contact_phone: optionalText,
});

function parseClient(formData: FormData) {
  const raw: Record<string, string> = {};
  for (const key of Object.keys(clientSchema.shape)) raw[key] = String(formData.get(key) ?? "");
  if (!raw.currency) raw.currency = "SAR";
  if (!raw.status) raw.status = "onboarding";
  return clientSchema.safeParse(raw);
}

export async function createClientAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const { t } = await getI18n();
  const parsed = parseClient(formData);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return { error: field === "name" ? t.clients.nameRequired : t.common.unexpectedError, fieldErrors: { [field]: " " } };
  }

  // Optional login, made together with the client. Checked before anything is saved.
  const loginUsername = String(formData.get("login_username") ?? "").trim().toLowerCase();
  const loginPassword = String(formData.get("login_password") ?? "");
  const wantsLogin = Boolean(loginUsername || loginPassword);
  if (wantsLogin) {
    const values = { login_username: loginUsername };
    if (!/^[a-z0-9._-]{3,32}$/.test(loginUsername)) {
      return { error: t.users.invalidUsername, fieldErrors: { login_username: t.users.invalidUsername }, values };
    }
    if (loginPassword.length < 8) {
      return { error: t.users.weakPassword, fieldErrors: { login_password: t.users.weakPassword }, values };
    }
    const { data: taken } = await createAdminClient().from("profiles").select("id").eq("username", loginUsername).maybeSingle();
    if (taken) return { error: t.users.usernameTaken, fieldErrors: { login_username: t.users.usernameTaken }, values };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("clients")
    .insert({ ...parsed.data, created_by: me.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("create client failed", error);
    return { error: t.common.unexpectedError };
  }

  // Whoever creates the client is assigned as its account manager by default.
  await supabase.from("client_members").insert({ client_id: data.id, user_id: me.id, is_lead: true, added_by: me.id });

  let loginFailed = false;
  if (wantsLogin) {
    const fd = new FormData();
    fd.set("client_id", data.id);
    fd.set("full_name", parsed.data.contact_name || parsed.data.name);
    fd.set("username", loginUsername);
    fd.set("password", loginPassword);
    const res = await createClientLogin(null, fd);
    loginFailed = !res?.ok;
  }

  revalidatePath("/clients");
  revalidatePath("/dashboard");
  redirect(`/clients/${data.id}?tab=access${loginFailed ? "&login=failed" : ""}`);
}

export async function updateClientAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const { t } = await getI18n();
  const id = String(formData.get("id") ?? "");
  const parsed = parseClient(formData);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    return { error: field === "name" ? t.clients.nameRequired : t.common.unexpectedError, fieldErrors: { [field]: " " } };
  }

  const supabase = await createClient();
  // RLS limits this to admins and team members assigned to the client.
  const { data, error } = await supabase.from("clients").update(parsed.data).eq("id", id).select("id");
  if (error || !data?.length) return { error: t.common.unexpectedError };

  revalidatePath(`/clients/${id}`);
  revalidatePath("/clients");
  redirect(`/clients/${id}`);
}

export async function deleteClientAction(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const supabase = await createClient();
  await supabase.from("clients").delete().eq("id", id);
  revalidatePath("/clients");
  revalidatePath("/dashboard");
  redirect("/clients");
}

export async function saveInternalNotes(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const { t } = await getI18n();
  const clientId = String(formData.get("client_id") ?? "");
  const notes = String(formData.get("notes") ?? "").slice(0, 20000);

  const supabase = await createClient();
  const { error } = await supabase
    .from("client_internal_notes")
    .upsert({ client_id: clientId, notes, updated_by: me.id }, { onConflict: "client_id" });
  if (error) return { error: t.common.unexpectedError };

  await supabase.from("activity_log").insert({
    client_id: clientId,
    actor_id: me.id,
    action: "notes.updated",
    entity_type: "client",
    entity_id: clientId,
    visible_to_client: false,
  });
  revalidatePath(`/clients/${clientId}`);
  return { ok: true, message: t.common.saved };
}

export async function assignTeamMember(formData: FormData) {
  const me = await requireAdmin();
  const clientId = String(formData.get("client_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  if (!clientId || !userId) return;
  const supabase = await createClient();
  const { data: profile } = await supabase.from("profiles").select("role").eq("id", userId).single();
  if (!profile || profile.role === "client") return;
  await supabase.from("client_members").insert({ client_id: clientId, user_id: userId, added_by: me.id });
  revalidatePath(`/clients/${clientId}`);
}

export async function removeMember(formData: FormData) {
  await requireAdmin();
  const clientId = String(formData.get("client_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const supabase = await createClient();
  await supabase.from("client_members").delete().eq("client_id", clientId).eq("user_id", userId);
  revalidatePath(`/clients/${clientId}`);
}

export async function toggleLead(formData: FormData) {
  await requireAdmin();
  const clientId = String(formData.get("client_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  const lead = formData.get("lead") === "true";
  const supabase = await createClient();
  await supabase.from("client_members").update({ is_lead: lead }).eq("client_id", clientId).eq("user_id", userId);
  revalidatePath(`/clients/${clientId}`);
}
