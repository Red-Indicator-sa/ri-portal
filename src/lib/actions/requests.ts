"use server";

import { revalidatePath } from "next/cache";
import { emailStaffAfter } from "@/lib/notify-email";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { monthKey, zonedDayKey, zonedToUtc } from "@/lib/time";
import type { FormState } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;

function revalidate(clientId: string) {
  revalidatePath("/requests");
  revalidatePath("/dashboard");
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
}

function when(v: FormDataEntryValue | null) {
  const s = String(v ?? "").trim();
  if (!s) return { ok: true as const, value: null };
  const d = zonedToUtc(s);
  return d ? { ok: true as const, value: d.toISOString() } : { ok: false as const };
}

const requestSchema = z.object({
  kind: z.enum(["content", "meeting", "other"]),
  title: z.string().trim().min(1).max(200),
  details: z.string().trim().max(4000),
  meeting_mode: z.union([z.literal(""), z.enum(["online", "in_person"])]).transform((v) => v || null),
});

/** The client (or staff on their behalf) opens a request. */
export async function createRequestAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const clientId = String(fd.get("client_id") ?? "");
  const raw = {
    kind: String(fd.get("kind") ?? "other"),
    title: String(fd.get("title") ?? ""),
    details: String(fd.get("details") ?? ""),
    meeting_mode: String(fd.get("meeting_mode") ?? ""),
  };
  const values = { ...raw, preferred_at: String(fd.get("preferred_at") ?? ""), alternative_at: String(fd.get("alternative_at") ?? "") };
  if (!UUID.test(clientId)) return { error: t.common.unexpectedError, values };
  const parsed = requestSchema.safeParse(raw);
  if (!parsed.success) return { error: t.requests.titleRequired, fieldErrors: { title: t.requests.titleRequired }, values };
  const preferred = when(fd.get("preferred_at"));
  const alternative = when(fd.get("alternative_at"));
  if (!preferred.ok || !alternative.ok) return { error: t.content.invalidDate, values };
  const d = parsed.data;
  if (d.kind === "meeting" && !preferred.value) {
    return { error: t.requests.timeRequired, fieldErrors: { preferred_at: t.requests.timeRequired }, values };
  }
  if (d.kind === "meeting" && preferred.value && new Date(preferred.value) < new Date()) {
    return { error: t.requests.timeInPast, fieldErrors: { preferred_at: t.requests.timeInPast }, values };
  }
  // Staff asking the client for a meeting send it as a proposal the client answers.
  const fromStaff = me.role !== "client";
  if (fromStaff && d.kind !== "meeting") return { error: t.common.unexpectedError, values };
  const meetingUrl = String(fd.get("meeting_url") ?? "").trim() || null;
  if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) return { error: t.content.invalidUrl, fieldErrors: { meeting_url: t.content.invalidUrl }, values };
  const supabase = await createClient();
  const { error } = await supabase.from("client_requests").insert({
    ...(fromStaff ? { status: "proposed", scheduled_at: preferred.value, meeting_url: meetingUrl } : {}),
    client_id: clientId,
    kind: d.kind,
    title: d.title,
    details: d.details,
    meeting_mode: d.kind === "meeting" ? d.meeting_mode : null,
    preferred_at: preferred.value,
    alternative_at: d.kind === "meeting" ? alternative.value : null,
    created_by: me.id,
  });
  if (error) {
    console.error("create request failed", error);
    return { error: t.common.unexpectedError, values };
  }
  revalidate(clientId);
  emailStaffAfter(me);
  return { ok: true, message: t.requests.sent };
}

export async function cancelRequestAction(fd: FormData) {
  const me = await requireUser();
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("client_requests").select("client_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("cancel_request", { p_request_id: id });
  if (error) console.error("cancel request failed", error);
  if (data) revalidate(data.client_id);
  emailStaffAfter(me);
}

/** Staff answer: accept (a meeting needs its confirmed time), decline, or mark done. */
export async function respondRequestAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireStaff();
  const { t } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const decision = String(fd.get("decision") ?? "");
  const response = String(fd.get("response") ?? "").trim().slice(0, 2000) || null;
  const meetingUrl = String(fd.get("meeting_url") ?? "").trim() || null;
  if (!UUID.test(id) || !["accepted", "proposed", "declined", "done"].includes(decision)) return { error: t.common.unexpectedError };
  const supabase = await createClient();
  const { data: req } = await supabase.from("client_requests").select("client_id, kind, preferred_at").eq("id", id).maybeSingle();
  if (!req) return { error: t.common.unexpectedError };

  const patch: Record<string, unknown> = { status: decision, response, handled_by: me.id, handled_at: new Date().toISOString() };
  if (decision === "proposed" && req.kind !== "meeting") return { error: t.common.unexpectedError };
  if (req.kind === "meeting" && (decision === "accepted" || decision === "proposed")) {
    const at = when(fd.get("scheduled_at"));
    if (!at.ok || !at.value) return { error: t.requests.timeRequired, fieldErrors: { scheduled_at: t.requests.timeRequired } };
    if (meetingUrl && !/^https:\/\//i.test(meetingUrl)) return { error: t.content.invalidUrl, fieldErrors: { meeting_url: t.content.invalidUrl } };
    patch.scheduled_at = at.value;
    patch.meeting_url = meetingUrl;
  }
  if (decision === "declined" && !response) return { error: t.requests.reasonRequired, fieldErrors: { response: t.requests.reasonRequired } };
  const { data: updated, error } = await supabase.from("client_requests").update(patch).eq("id", id).select("id");
  if (error || !updated?.length) {
    console.error("respond request failed", error);
    return { error: t.common.unexpectedError };
  }
  revalidate(req.client_id);
  return { ok: true };
}

/** Accepts a content-idea request and puts it on the month's plan as a draft row. */
export async function requestToPlanAction(fd: FormData) {
  const me = await requireStaff();
  const id = String(fd.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data: req } = await supabase
    .from("client_requests")
    .select("id, client_id, kind, title, details, preferred_at, plan_item_id")
    .eq("id", id)
    .maybeSingle();
  if (!req || req.kind !== "content" || req.plan_item_id) return;
  const day = req.preferred_at ? zonedDayKey(req.preferred_at) : null;
  const month = day && day >= zonedDayKey(new Date()) ? day.slice(0, 7) : monthKey(null);
  const { data: item, error } = await supabase
    .from("content_plan_items")
    .insert({
      client_id: req.client_id,
      month: `${month}-01`,
      planned_on: day && day.slice(0, 7) === month ? day : null,
      title: req.title.slice(0, 300),
      details: req.details.slice(0, 5000),
      created_by: me.id,
    })
    .select("id")
    .single();
  if (error || !item) {
    console.error("request to plan failed", error);
    return;
  }
  await supabase
    .from("client_requests")
    .update({ status: "accepted", plan_item_id: item.id, handled_by: me.id, handled_at: new Date().toISOString() })
    .eq("id", req.id);
  revalidate(req.client_id);
}

/** The client accepts a proposed meeting time, or suggests another one. */
export async function replyMeetingAction(_prev: FormState, fd: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const id = String(fd.get("id") ?? "");
  const accept = fd.get("decision") === "accept";
  if (!UUID.test(id)) return { error: t.common.unexpectedError };
  const at = when(fd.get("new_at"));
  const alt = when(fd.get("alt_at"));
  if (!accept) {
    if (!at.ok || !at.value) return { error: t.requests.timeRequired, fieldErrors: { new_at: t.requests.timeRequired } };
    if (new Date(at.value) < new Date()) return { error: t.requests.timeInPast, fieldErrors: { new_at: t.requests.timeInPast } };
  }
  const supabase = await createClient();
  const { data: req } = await supabase.from("client_requests").select("client_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("reply_meeting", {
    p_request_id: id,
    p_accept: accept,
    p_new_at: accept ? null : at.value,
    p_alt_at: accept || !alt.ok ? null : alt.value,
  });
  if (error) {
    console.error("reply meeting failed", error);
    return { error: t.common.unexpectedError };
  }
  if (req) revalidate(req.client_id);
  emailStaffAfter(me);
  return { ok: true };
}
