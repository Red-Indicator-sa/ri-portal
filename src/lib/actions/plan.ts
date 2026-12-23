"use server";

import { revalidatePath } from "next/cache";
import { emailStaffAfter } from "@/lib/notify-email";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { zonedToUtc } from "@/lib/time";
import { PLATFORMS, POST_FORMATS, type FormState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function revalidate(clientId: string) {
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
  revalidatePath("/content");
}

const itemSchema = z.object({
  planned_on: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).transform((v) => v || null),
  platforms: z.array(z.enum(PLATFORMS as [string, ...string[]])).max(8),
  format: z.enum(POST_FORMATS as [string, ...string[]]),
  title: z.string().trim().min(1).max(300),
  details: z.string().trim().max(5000),
  reference_url: z
    .string()
    .trim()
    .max(2048)
    .refine((v) => v === "" || /^https?:\/\//i.test(v))
    .transform((v) => v || null),
});
export type PlanItemInput = z.input<typeof itemSchema>;

function readItem(fd: FormData): PlanItemInput {
  return {
    planned_on: String(fd.get("planned_on") ?? ""),
    platforms: fd.getAll("platforms").map(String),
    format: String(fd.get("format") ?? "post"),
    title: String(fd.get("title") ?? ""),
    details: String(fd.get("details") ?? ""),
    reference_url: String(fd.get("reference_url") ?? ""),
  };
}

/** Adds a row to the sheet, or edits one. An edited row goes back to draft. */
export async function savePlanItemAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff();
  const { t } = await getI18n();
  const clientId = String(fd.get("client_id") ?? "");
  const month = String(fd.get("month") ?? "");
  const id = String(fd.get("id") ?? "");
  const raw = readItem(fd);
  const values = { ...raw, platforms: raw.platforms.join(",") };
  if (!UUID.test(clientId) || !MONTH.test(month) || (id && !UUID.test(id))) return { error: t.common.unexpectedError, values };
  const parsed = itemSchema.safeParse(raw);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const error = field === "title" ? t.plan.ideaRequired : field === "reference_url" ? t.content.invalidUrl : t.common.unexpectedError;
    return { error, fieldErrors: { [field]: error }, values };
  }
  const d = parsed.data;
  if (d.planned_on && d.planned_on.slice(0, 7) !== month) {
    return { error: t.plan.dateOutsideMonth, fieldErrors: { planned_on: t.plan.dateOutsideMonth }, values };
  }
  const supabase = await createClient();
  const { error } = id
    ? await supabase
        .from("content_plan_items")
        .update({ ...d, status: "draft", client_comment: null, reviewed_by: null, reviewed_at: null })
        .eq("id", id)
        .is("post_id", null)
    : await supabase.from("content_plan_items").insert({ ...d, client_id: clientId, month: `${month}-01`, created_by: me.id });
  if (error) {
    console.error("save plan item failed", error);
    return { error: t.common.unexpectedError, values };
  }
  revalidate(clientId);
  if (id) redirect(`/clients/${clientId}?tab=plan&month=${month}`);
  return { ok: true, message: t.plan.added };
}

export async function deletePlanItemAction(fd: FormData) {
  await requireStaff();
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("content_plan_items").delete().eq("id", id).select("client_id");
  if (data?.[0]) revalidate(data[0].client_id);
}

/** Sends every draft row of the month to the client. */
export async function sendPlanAction(fd: FormData) {
  const me = await requireStaff();
  const clientId = String(fd.get("client_id") ?? "");
  const month = String(fd.get("month") ?? "");
  if (!UUID.test(clientId) || !MONTH.test(month)) return;
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_plan_items")
    .update({ status: "pending_review" })
    .eq("client_id", clientId)
    .eq("month", `${month}-01`)
    .eq("status", "draft")
    .select("id");
  if (error) console.error("send plan failed", error);
  if (data?.length) {
    await supabase.from("activity_log").insert({
      client_id: clientId,
      actor_id: me.id,
      action: "plan.sent",
      entity_type: "plan",
      entity_id: month,
      meta: { title: month, count: data.length },
      visible_to_client: true,
    });
  }
  revalidate(clientId);
}

/** Turns an approved idea into a post the team then produces and sends for design review. */
export async function startProductionAction(fd: FormData) {
  const me = await requireStaff();
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data: item } = await supabase
    .from("content_plan_items")
    .select("id, client_id, title, details, platforms, format, planned_on, status, post_id")
    .eq("id", id)
    .maybeSingle();
  if (!item || item.status !== "approved") return;
  if (item.post_id) redirect(`/content/${item.post_id}`);

  const when = item.planned_on ? zonedToUtc(`${item.planned_on}T19:00`) : null;
  const { data: post, error } = await supabase
    .from("content_posts")
    .insert({
      client_id: item.client_id,
      title: item.title.slice(0, 200),
      caption: item.details,
      platforms: item.platforms,
      format: item.format,
      scheduled_at: when?.toISOString() ?? null,
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error || !post) {
    console.error("start production failed", error);
    return;
  }
  const { error: linkError } = await supabase.from("content_plan_items").update({ post_id: post.id }).eq("id", item.id);
  if (linkError) {
    console.error("link plan item failed", linkError);
    await supabase.from("content_posts").delete().eq("id", post.id);
    return;
  }
  revalidate(item.client_id);
  redirect(`/content/${post.id}`);
}

/** Client review of one idea. */
export async function reviewPlanItemAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const comment = String(fd.get("comment") ?? "").trim().slice(0, 2000);
  if (!UUID.test(id) || !["approved", "changes_requested"].includes(decision)) return { error: t.common.unexpectedError };
  if (decision === "changes_requested" && !comment) return { error: t.plan.commentRequired, fieldErrors: { comment: t.plan.commentRequired } };
  const supabase = await createClient();
  const { data: item } = await supabase.from("content_plan_items").select("client_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("review_plan_item", { p_item_id: id, p_decision: decision, p_comment: comment || null });
  if (error) {
    console.error("review plan item failed", error);
    return { error: t.common.unexpectedError };
  }
  if (item) revalidate(item.client_id);
  emailStaffAfter(me);
  return { ok: true };
}

/** Client approves every idea still waiting in the month. */
export async function approveAllPlanAction(fd: FormData) {
  const me = await requireUser();
  const clientId = String(fd.get("client_id") ?? "");
  const month = String(fd.get("month") ?? "");
  if (!UUID.test(clientId) || !MONTH.test(month)) return;
  const supabase = await createClient();
  const { data } = await supabase
    .from("content_plan_items")
    .select("id")
    .eq("client_id", clientId)
    .eq("month", `${month}-01`)
    .eq("status", "pending_review");
  for (const row of data ?? []) {
    const { error } = await supabase.rpc("review_plan_item", { p_item_id: row.id, p_decision: "approved", p_comment: null });
    if (error) console.error("approve all failed", error);
  }
  revalidate(clientId);
  emailStaffAfter(me);
}

/** Rows parsed from an Excel or CSV sheet in the browser. */
export async function importPlanAction(clientId: string, month: string, rows: PlanItemInput[]): Promise<{ ok: boolean; count?: number; error?: string }> {
  const me = await requireStaff();
  const { t } = await getI18n();
  if (!UUID.test(clientId) || !MONTH.test(month) || !Array.isArray(rows) || rows.length === 0 || rows.length > 300) {
    return { ok: false, error: t.common.unexpectedError };
  }
  const clean = [];
  for (const [i, r] of rows.entries()) {
    const p = itemSchema.safeParse(r);
    if (!p.success) continue;
    const planned_on = p.data.planned_on && p.data.planned_on.slice(0, 7) === month ? p.data.planned_on : null;
    clean.push({ ...p.data, planned_on, client_id: clientId, month: `${month}-01`, position: i, created_by: me.id });
  }
  if (clean.length === 0) return { ok: false, error: t.plan.importEmpty };
  const supabase = await createClient();
  const { error } = await supabase.from("content_plan_items").insert(clean);
  if (error) {
    console.error("import plan failed", error);
    return { ok: false, error: t.common.unexpectedError };
  }
  revalidate(clientId);
  return { ok: true, count: clean.length };
}
