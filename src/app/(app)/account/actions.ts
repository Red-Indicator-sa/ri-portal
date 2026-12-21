"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import type { FormState } from "@/lib/types";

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
