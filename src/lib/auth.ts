import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/types";

/** The signed-in user's profile, or null. Verified against the JWT, once per request. */
export const getCurrentUser = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, username, full_name, role, job_title, phone, avatar_url, locale, is_active, is_owner, notify_email, email_notifications, created_at")
    .eq("id", userId)
    .single<Profile>();

  if (!profile || !profile.is_active) return null;
  return profile;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireStaff() {
  const user = await requireUser();
  if (user.role === "client") redirect("/portal");
  return user;
}

export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "admin") notFound();
  return user;
}

export function homeFor(role: Profile["role"]) {
  return role === "client" ? "/portal" : "/dashboard";
}
