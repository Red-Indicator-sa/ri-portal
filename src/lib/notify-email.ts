import "server-only";
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { describeActivity } from "@/lib/activity";
import { getDictionary } from "@/lib/i18n/server";
import { formatDate, type Locale } from "@/lib/i18n/config";
import { notificationHref } from "@/lib/notifications";
import { escapeHtml, sendEmail } from "@/lib/email";
import type { ActivityEntry, Role } from "@/lib/types";

// Emails are copies of in-app notifications that have not been read or emailed
// yet. Staff get them right after a client acts; clients only when their
// account manager sends the updates (sendClientUpdates).

const SITE = process.env.PORTAL_SITE_URL || "https://portal.red-indicator.com";
/** A portal link that also works on a device that never opened the hidden link. */
function portalUrl(path: string) {
  const key = process.env.PORTAL_ACCESS_KEY;
  return key ? `${SITE}/k/${key}?next=${encodeURIComponent(path)}` : SITE + path;
}
const LOGIN_DOMAIN = process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com";

type Profile = { full_name: string; email: string | null; notify_email: string | null; email_notifications: boolean; locale: string | null; role: Role; is_active: boolean };
type Row = { id: number; user_id: string; created_at: string; profile: Profile | null; activity: ActivityEntry | null };

const SELECT =
  "id, user_id, created_at, profile:profiles!notifications_user_id_fkey(full_name, email, notify_email, email_notifications, locale, role, is_active), activity:activity_log(id, client_id, actor_id, action, entity_type, entity_id, meta, visible_to_client, created_at, actor:profiles!activity_log_actor_id_fkey(full_name), client:clients(id, name, name_ar))";

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY);
}

export function recipientOf(p: Pick<Profile, "is_active" | "email_notifications" | "notify_email" | "email">) {
  if (!p.is_active || !p.email_notifications) return null;
  if (p.notify_email) return p.notify_email;
  if (p.email && !p.email.toLowerCase().endsWith(`@${LOGIN_DOMAIN}`)) return p.email;
  return null;
}

function render(rows: Row[], locale: Locale, name: string, role: Role) {
  const t = getDictionary(locale);
  const dir = locale === "ar" ? "rtl" : "ltr";
  const align = dir === "rtl" ? "right" : "left";
  const items = rows
    .filter((r) => r.activity)
    .map((r) => {
      const a = r.activity!;
      const href = notificationHref(a, role);
      const client = role !== "client" && a.client ? ` · ${locale === "ar" ? a.client.name_ar || a.client.name : a.client.name}` : "";
      return {
        text: describeActivity(a, t).replace(/[\u2068\u2069]/g, "") + client,
        meta: [a.actor?.full_name ?? "", formatDate(a.created_at, locale, true)].filter(Boolean).join(" · "),
        url: portalUrl(href ?? "/"),
      };
    });
  const subject = items.length === 1 ? `${t.emails.subjectOne}: ${items[0].text}`.slice(0, 140) : t.emails.subjectMany.replace("{count}", String(items.length));
  const hello = t.emails.hello.replace("{name}", name.split(" ")[0] || "");
  const html = `<!doctype html><html lang="${locale}" dir="${dir}"><body style="margin:0;background:#f4f4f4;font-family:Tahoma,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#111;padding:20px 24px;text-align:${align}"><img src="${SITE}/brand/ri-horizontal-${locale === "ar" ? "ar" : "en"}-white.png" alt="Red Indicator" height="28" style="height:28px"></td></tr>
<tr><td style="padding:24px;text-align:${align}">
<p style="margin:0 0 6px;font-size:15px">${escapeHtml(hello)}</p>
<p style="margin:0 0 18px;font-size:13px;color:#666">${escapeHtml(t.emails.intro)}</p>
${items
  .map(
    (i) => `<a href="${escapeHtml(i.url)}" style="display:block;text-decoration:none;color:#111;border:1px solid #eee;border-radius:12px;padding:12px 14px;margin-bottom:8px">
<span style="display:block;font-size:14px;font-weight:bold">${escapeHtml(i.text)}</span>
<span style="display:block;font-size:12px;color:#888;margin-top:4px">${escapeHtml(i.meta)}</span></a>`,
  )
  .join("")}
<p style="margin:20px 0 0"><a href="${escapeHtml(portalUrl("/notifications"))}" style="display:inline-block;background:#E31B22;color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:10px 18px;border-radius:10px">${escapeHtml(t.emails.open)}</a></p>
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eee;font-size:11px;color:#999;text-align:${align}">${escapeHtml(t.emails.footer)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [hello, t.emails.intro, "", ...items.map((i) => `• ${i.text} (${i.meta})\n  ${i.url}`), "", portalUrl("/notifications")].join("\n");
  return { subject, html, text };
}

/** Sends each person one email with their unread, unemailed notifications (for a client, or caused by one person). */
async function sendPending(scope: { clientId?: string; actorId?: string }, roles: Role[]) {
  const admin = createAdminClient();
  let q = admin.from("notifications").select(scope.actorId ? SELECT.replace("activity:activity_log(", "activity:activity_log!inner(") : SELECT);
  if (scope.clientId) q = q.eq("client_id", scope.clientId);
  if (scope.actorId) q = q.eq("activity.actor_id", scope.actorId);
  const { data, error } = await q
    .is("emailed_at", null)
    .is("read_at", null)
    .order("created_at", { ascending: true })
    .limit(500)
    .returns<Row[]>();
  if (error) throw error;
  const byUser = new Map<string, Row[]>();
  for (const r of data ?? []) {
    if (!r.profile || !roles.includes(r.profile.role)) continue;
    byUser.set(r.user_id, [...(byUser.get(r.user_id) ?? []), r]);
  }
  let sent = 0;
  let failed = 0;
  let noAddress = 0;
  const done: number[] = [];
  for (const rows of byUser.values()) {
    const p = rows[0].profile!;
    const to = recipientOf(p);
    if (!to) {
      noAddress++;
      continue;
    }
    try {
      await sendEmail({ to, ...render(rows.slice(-25), p.locale === "en" ? "en" : "ar", p.full_name, p.role) });
      done.push(...rows.map((r) => r.id));
      sent++;
    } catch (e) {
      failed++;
      console.error("notification email failed", e);
    }
  }
  if (done.length) await admin.from("notifications").update({ emailed_at: new Date().toISOString() }).in("id", done);
  return { sent, failed, noAddress };
}

/** After a client acts: once the response is sent, email the agency people on that account. */
export function emailStaffAfter(actor: { id: string; role: Role }) {
  if (actor.role !== "client" || !emailConfigured()) return;
  after(async () => {
    try {
      await sendPending({ actorId: actor.id }, ["team", "admin"]);
    } catch (e) {
      console.error("staff notification email failed", e);
    }
  });
}

/** The account manager's "send updates" button: one summary email per client login. */
export async function sendClientUpdates(clientId: string) {
  return sendPending({ clientId }, ["client"]);
}

/** The most updates any reachable client login would get, and whether only logins without email are waiting. */
export async function clientUpdatesPending(clientId: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from("notifications")
    .select("user_id, profile:profiles!notifications_user_id_fkey(role, email, notify_email, email_notifications, is_active)")
    .eq("client_id", clientId)
    .is("emailed_at", null)
    .is("read_at", null)
    .limit(1000)
    .returns<{ user_id: string; profile: Profile | null }[]>();
  const rows = (data ?? []).filter((r) => r.profile?.role === "client");
  const perUser = new Map<string, number>();
  for (const r of rows) if (recipientOf(r.profile!)) perUser.set(r.user_id, (perUser.get(r.user_id) ?? 0) + 1);
  return { updates: Math.max(0, ...perUser.values()), unreachable: rows.length > 0 && perUser.size === 0 };
}

/** A free-text message from an owner to someone on the team, sent from the portal's domain. */
export function renderMessage(opts: { subject: string; body: string; from: string; locale: Locale }) {
  const t = getDictionary(opts.locale);
  const dir = /[\u0600-\u06FF]/.test(opts.body) ? "rtl" : "ltr";
  const align = dir === "rtl" ? "right" : "left";
  const linkify = (s: string) => escapeHtml(s).replace(/https?:\/\/[^\s<]+/g, (u) => `<a href="${u}" style="color:#E31B22">${u}</a>`);
  const paragraphs = opts.body
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;font-size:14px;line-height:1.8">${linkify(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
  const html = `<!doctype html><html lang="${dir === "rtl" ? "ar" : "en"}" dir="${dir}"><body style="margin:0;background:#f4f4f4;font-family:Tahoma,Arial,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:620px;background:#fff;border-radius:16px;overflow:hidden">
<tr><td style="background:#111;padding:20px 24px;text-align:${align};border-bottom:4px solid #E31B22"><img src="${SITE}/brand/ri-horizontal-${dir === "rtl" ? "ar" : "en"}-white.png" alt="Red Indicator" height="28" style="height:28px"></td></tr>
<tr><td style="padding:28px 24px 12px;text-align:${align}">${paragraphs}</td></tr>
<tr><td style="padding:0 24px 24px;text-align:${align}"><a href="${escapeHtml(portalUrl("/dashboard"))}" style="display:inline-block;background:#E31B22;color:#fff;text-decoration:none;font-weight:bold;font-size:14px;padding:10px 18px;border-radius:10px">${escapeHtml(t.emails.open)}</a></td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eee;font-size:11px;color:#999;text-align:${align}">${escapeHtml(t.emails.messageFooter.replace("{name}", opts.from))}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: opts.subject, html, text: opts.body.trim() };
}

export function staffRecipient(p: { email: string | null; notify_email?: string | null }) {
  if (p.notify_email) return p.notify_email;
  if (p.email && !p.email.toLowerCase().endsWith(`@${LOGIN_DOMAIN}`)) return p.email;
  return null;
}
