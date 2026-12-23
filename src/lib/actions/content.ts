"use server";

import { revalidatePath } from "next/cache";
import { emailStaffAfter } from "@/lib/notify-email";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { zonedToUtc } from "@/lib/time";
import { clientFilePath, createUploadUrl, objectExists, postMediaPath, removeObjects, reportFilePath } from "@/lib/storage";
import {
  CLIENT_FILE_CATEGORIES,
  FILE_CATEGORIES,
  MAX_UPLOAD_BYTES,
  PLATFORMS,
  POST_FORMATS,
  type FileCategory,
  type FormState,
  type PostStatus,
} from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
const MEDIA_TYPES = /^(image|video)\//;
const REPORT_FILE = /\.(xlsx|csv)$/i;

function revalidateContent(clientId: string, postId?: string) {
  revalidatePath("/content");
  revalidatePath("/dashboard");
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
  if (postId) revalidatePath(`/content/${postId}`);
}

// ----------------------------------------------------------------------------
// Posts (staff)
// ----------------------------------------------------------------------------
const postSchema = z.object({
  title: z.string().trim().min(1).max(200),
  caption: z.string().trim().max(5000),
  platforms: z.array(z.enum(PLATFORMS as [string, ...string[]])),
  format: z.enum(POST_FORMATS as [string, ...string[]]),
  scheduled_at: z.string().trim(),
  published_url: z.string().trim(),
});

function readPost(formData: FormData) {
  return {
    title: String(formData.get("title") ?? ""),
    caption: String(formData.get("caption") ?? ""),
    platforms: formData.getAll("platforms").map(String),
    format: String(formData.get("format") || "post"),
    scheduled_at: String(formData.get("scheduled_at") ?? ""),
    published_url: String(formData.get("published_url") ?? ""),
  };
}

type PostInput = { title: string; caption: string; platforms: string[]; format: string; scheduled_at: string | null; published_url: string | null };

async function parsePost(formData: FormData): Promise<{ error: NonNullable<FormState>; data?: undefined } | { data: PostInput; error?: undefined }> {
  const { t } = await getI18n();
  const raw = readPost(formData);
  const values = { ...raw, platforms: raw.platforms.join(",") };
  const parsed = postSchema.safeParse(raw);
  if (!parsed.success) {
    const field = String(parsed.error.issues[0]?.path[0] ?? "");
    const error = field === "title" ? t.content.titleRequired : t.common.unexpectedError;
    return { error: { error, fieldErrors: { [field]: error }, values } };
  }
  const d = parsed.data;
  let scheduled: string | null = null;
  if (d.scheduled_at) {
    const date = zonedToUtc(d.scheduled_at);
    if (!date) return { error: { error: t.content.invalidDate, fieldErrors: { scheduled_at: t.content.invalidDate }, values } };
    scheduled = date.toISOString();
  }
  if (d.published_url && !/^https?:\/\//i.test(d.published_url)) {
    return { error: { error: t.content.invalidUrl, fieldErrors: { published_url: t.content.invalidUrl }, values } };
  }
  return {
    data: {
      title: d.title,
      caption: d.caption,
      platforms: d.platforms,
      format: d.format,
      scheduled_at: scheduled,
      published_url: d.published_url || null,
    },
  };
}

export async function createPostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireStaff();
  const { t } = await getI18n();
  const clientId = String(formData.get("client_id") ?? "");
  if (!UUID.test(clientId)) return { error: t.common.unexpectedError };
  const parsed = await parsePost(formData);
  if (parsed.error) return parsed.error;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_posts")
    .insert({ ...parsed.data, client_id: clientId, created_by: me.id })
    .select("id")
    .single();
  if (error || !data) {
    console.error("create post failed", error);
    const raw = readPost(formData);
    return { error: t.common.unexpectedError, values: { ...raw, platforms: raw.platforms.join(",") } };
  }
  revalidateContent(clientId, data.id);
  redirect(`/content/${data.id}`);
}

export async function updatePostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  await requireStaff();
  const { t } = await getI18n();
  const id = String(formData.get("id") ?? "");
  const parsed = await parsePost(formData);
  if (parsed.error) return parsed.error;

  const supabase = await createClient();
  const { data, error } = await supabase.from("content_posts").update(parsed.data).eq("id", id).select("id, client_id");
  if (error || !data?.length) {
    console.error("update post failed", error);
    return { error: t.common.unexpectedError };
  }
  revalidateContent(data[0].client_id, id);
  redirect(`/content/${id}`);
}

const STAFF_STATUSES: PostStatus[] = ["draft", "pending_review", "approved", "published"];

export async function setPostStatusAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "") as PostStatus;
  if (!UUID.test(id) || !STAFF_STATUSES.includes(status)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("content_posts").update({ status }).eq("id", id).select("client_id");
  if (data?.[0]) revalidateContent(data[0].client_id, id);
}

export async function deletePostAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data: post } = await supabase.from("content_posts").select("client_id, content_media(storage_path)").eq("id", id).maybeSingle<{
    client_id: string;
    content_media: { storage_path: string }[];
  }>();
  if (!post) return;
  const { data: deleted } = await supabase.from("content_posts").delete().eq("id", id).select("id");
  if (!deleted?.length) return;
  await removeObjects(post.content_media.map((m) => m.storage_path));
  revalidateContent(post.client_id);
  redirect(`/clients/${post.client_id}?tab=content`);
}

// ----------------------------------------------------------------------------
// Uploads (staff). The browser sends the bytes straight to storage with a
// one-time signed URL, then registers the object here.
// ----------------------------------------------------------------------------
export type UploadTicket = { ok: true; path: string; url: string } | { ok: false; error: string };

type UploadRequest = { kind: "post"; postId: string } | { kind: "file" | "report"; clientId: string };

export async function requestUploadAction(req: UploadRequest, file: { name: string; size: number; type: string }): Promise<UploadTicket> {
  await requireStaff();
  const { t } = await getI18n();
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: t.content.tooLarge.replace("{name}", file.name) };
  const supabase = await createClient();

  if (req.kind === "post") {
    if (!MEDIA_TYPES.test(file.type)) return { ok: false, error: t.content.unsupported.replace("{name}", file.name) };
    if (!UUID.test(req.postId)) return { ok: false, error: t.common.unexpectedError };
    const { data: post } = await supabase.from("content_posts").select("id, client_id").eq("id", req.postId).maybeSingle();
    const { data: canEdit } = post ? await supabase.rpc("can_edit_client", { p_client_id: post.client_id }) : { data: false };
    if (!post || !canEdit) return { ok: false, error: t.common.unexpectedError };
    const path = postMediaPath(post.client_id, post.id, file.name);
    return { ok: true, path, url: await createUploadUrl(path) };
  }

  if (!UUID.test(req.clientId)) return { ok: false, error: t.common.unexpectedError };
  const { data: canEdit } = await supabase.rpc("can_edit_client", { p_client_id: req.clientId });
  if (!canEdit) return { ok: false, error: t.common.unexpectedError };
  if (req.kind === "report" && !REPORT_FILE.test(file.name)) return { ok: false, error: t.reports.unsupported };
  const path = req.kind === "report" ? reportFilePath(req.clientId, file.name) : clientFilePath(req.clientId, file.name);
  return { ok: true, path, url: await createUploadUrl(path) };
}

export async function attachMediaAction(
  postId: string,
  upload: { path: string; name: string; size: number; type: string },
): Promise<{ ok: boolean }> {
  const me = await requireStaff();
  const supabase = await createClient();
  const { data: post } = await supabase.from("content_posts").select("id, client_id").eq("id", postId).maybeSingle();
  if (!post || !upload.path.startsWith(`${post.client_id}/posts/${post.id}/`) || !MEDIA_TYPES.test(upload.type)) return { ok: false };
  if (!(await objectExists(upload.path))) return { ok: false };

  const { count } = await supabase.from("content_media").select("id", { count: "exact", head: true }).eq("post_id", post.id);
  const { error } = await supabase.from("content_media").insert({
    post_id: post.id,
    client_id: post.client_id,
    storage_path: upload.path,
    file_name: upload.name.slice(0, 255),
    mime_type: upload.type,
    size_bytes: upload.size,
    position: count ?? 0,
    created_by: me.id,
  });
  if (error) {
    console.error("attach media failed", error);
    await removeObjects([upload.path]);
    return { ok: false };
  }
  revalidateContent(post.client_id, post.id);
  return { ok: true };
}

export async function removeMediaAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("content_media").delete().eq("id", id).select("storage_path, post_id, client_id");
  if (!data?.[0]) return;
  await removeObjects([data[0].storage_path]);
  revalidateContent(data[0].client_id, data[0].post_id);
}

export async function attachFileAction(
  clientId: string,
  upload: { path: string; name: string; size: number; type: string },
  options: { category: FileCategory; visible: boolean },
): Promise<{ ok: boolean }> {
  const me = await requireStaff();
  if (!UUID.test(clientId) || !upload.path.startsWith(`${clientId}/files/`)) return { ok: false };
  if (!(await objectExists(upload.path))) return { ok: false };
  const supabase = await createClient();
  const { error } = await supabase.from("client_files").insert({
    client_id: clientId,
    name: upload.name.slice(0, 255),
    storage_path: upload.path,
    mime_type: upload.type || "application/octet-stream",
    size_bytes: upload.size,
    category: FILE_CATEGORIES.includes(options.category) ? options.category : "deliverable",
    visible_to_client: options.visible,
    uploaded_by: me.id,
  });
  if (error) {
    console.error("attach file failed", error);
    await removeObjects([upload.path]);
    return { ok: false };
  }
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
  return { ok: true };
}

// ----------------------------------------------------------------------------
// Client uploads (brand guidelines, logos, documents)
// ----------------------------------------------------------------------------
async function requireClientMember(clientId: string) {
  const me = await requireUser();
  if (me.role !== "client" || !UUID.test(clientId)) return null;
  const supabase = await createClient();
  const { data: member } = await supabase.rpc("is_client_member", { p_client_id: clientId });
  return member ? me : null;
}

export async function requestClientUploadAction(clientId: string, file: { name: string; size: number; type: string }): Promise<UploadTicket> {
  const { t } = await getI18n();
  if (!(await requireClientMember(clientId))) return { ok: false, error: t.common.unexpectedError };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: t.content.tooLarge.replace("{name}", file.name) };
  const path = clientFilePath(clientId, file.name);
  return { ok: true, path, url: await createUploadUrl(path) };
}

export async function attachClientFileAction(
  clientId: string,
  upload: { path: string; name: string; size: number; type: string },
  options: { category: FileCategory },
): Promise<{ ok: boolean }> {
  const me = await requireClientMember(clientId);
  if (!me || !upload.path.startsWith(`${clientId}/files/`)) return { ok: false };
  if (!(await objectExists(upload.path))) return { ok: false };
  const supabase = await createClient();
  const category = (CLIENT_FILE_CATEGORIES as readonly string[]).includes(options.category) ? options.category : "other";
  const { error } = await supabase.from("client_files").insert({
    client_id: clientId,
    name: upload.name.slice(0, 255),
    storage_path: upload.path,
    mime_type: upload.type || "application/octet-stream",
    size_bytes: upload.size,
    category,
    visible_to_client: true,
    uploaded_by: me.id,
    uploaded_by_client: true,
  });
  if (error) {
    console.error("client attach file failed", error);
    await removeObjects([upload.path]);
    return { ok: false };
  }
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
  emailStaffAfter(me);
  return { ok: true };
}

export async function setFileVisibilityAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  const visible = formData.get("visible") === "true";
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("client_files").update({ visible_to_client: visible }).eq("id", id).select("client_id");
  if (data?.[0]) {
    revalidatePath(`/clients/${data[0].client_id}`);
    revalidatePath("/portal", "layout");
  }
}

export async function deleteFileAction(formData: FormData) {
  // Staff delete any file of their clients; clients only their own uploads (RLS decides).
  await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("client_files").delete().eq("id", id).select("storage_path, client_id");
  if (!data?.[0]) return;
  await removeObjects([data[0].storage_path]);
  revalidatePath(`/clients/${data[0].client_id}`);
  revalidatePath("/portal", "layout");
}

// ----------------------------------------------------------------------------
// Comments and review (everyone who can see the post)
// ----------------------------------------------------------------------------
export async function addCommentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  const postId = String(formData.get("post_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!body) return { error: t.content.commentEmpty, fieldErrors: { body: t.content.commentEmpty } };
  if (!UUID.test(postId) || body.length > 4000) return { error: t.common.unexpectedError };

  const supabase = await createClient();
  const { error } = await supabase.from("post_comments").insert({ post_id: postId, author_id: me.id, body });
  if (error) {
    console.error("comment failed", error);
    return { error: t.common.unexpectedError, values: { body } };
  }
  revalidatePath(`/content/${postId}`);
  revalidatePath(`/portal/content/${postId}`);
  emailStaffAfter(me);
  return { ok: true };
}

export async function reviewPostAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const me = await requireUser();
  const { t } = await getI18n();
  if (me.role !== "client") return { error: t.common.unexpectedError };
  const postId = String(formData.get("post_id") ?? "");
  const decision = formData.get("decision") === "approved" ? "approved" : "changes_requested";
  const comment = String(formData.get("comment") ?? "").trim();
  if (decision === "changes_requested" && !comment) {
    return { error: t.content.changesNeedComment, fieldErrors: { comment: t.content.changesNeedComment } };
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_post", { p_post_id: postId, p_decision: decision, p_comment: comment || null });
  if (error) {
    console.error("review failed", error);
    return { error: t.common.unexpectedError, values: { comment } };
  }
  revalidatePath(`/portal/content/${postId}`);
  revalidatePath("/portal", "layout");
  revalidatePath(`/content/${postId}`);
  revalidatePath("/content");
  revalidatePath("/dashboard");
  emailStaffAfter(me);
  return { ok: true };
}
