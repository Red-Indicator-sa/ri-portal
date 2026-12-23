"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getI18n } from "@/lib/i18n/server";
import { LOCALE_COOKIE } from "@/lib/i18n/config";
import { homeFor } from "@/lib/auth";
import type { FormState, Role } from "@/lib/types";

/** Accept a safe, same-site path only (no open redirects). */
function safeNext(value: FormDataEntryValue | null) {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : null;
}

export async function signIn(_prev: FormState, formData: FormData): Promise<FormState> {
  const { t } = await getI18n();
  const identifier = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!identifier || !password) return { error: t.login.invalid };

  // Usernames are resolved to the account email on the server only, so the
  // username -> email mapping is never exposed to the browser.
  let email = identifier;
  if (!identifier.includes("@")) {
    const admin = createAdminClient();
    const { data } = await admin.from("profiles").select("email").eq("username", identifier).maybeSingle();
    if (!data?.email) return { error: t.login.invalid };
    email = data.email;
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: t.login.invalid };

  const { data: profile } = await supabase
    .from("profiles")
    .select("role, is_active, locale")
    .eq("id", data.user.id)
    .single<{ role: Role; is_active: boolean; locale: "ar" | "en" }>();

  if (!profile?.is_active) {
    await supabase.auth.signOut();
    return { error: t.login.inactive };
  }

  (await cookies()).set(LOCALE_COOKIE, profile.locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });

  const next = safeNext(formData.get("next"));
  const allowedNext = next && (profile.role !== "client" || next.startsWith("/portal") || next.startsWith("/account") || next.startsWith("/notifications"));
  redirect(allowedNext ? next : homeFor(profile.role));
}
