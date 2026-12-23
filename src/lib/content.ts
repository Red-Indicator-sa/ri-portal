import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { downloadUrl, signedUrls } from "@/lib/storage";
import type { Client, ClientFile, Post, PostComment, PostMedia, PostStatus } from "@/lib/types";

export type PostWithMedia = Post & {
  client: Pick<Client, "id" | "name" | "name_ar" | "logo_url" | "brand_color"> | null;
  content_media: PostMedia[];
};

const POST_SELECT = "*, client:clients(id, name, name_ar, logo_url, brand_color), content_media(*)";

function sortMedia(post: PostWithMedia) {
  post.content_media.sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  return post;
}

/** Posts the current user can see. RLS hides drafts from clients. */
export async function listPosts(opts: {
  clientId?: string;
  from?: string;
  to?: string;
  statuses?: PostStatus[];
  excludeDrafts?: boolean;
  limit?: number;
}) {
  const supabase = await createClient();
  let q = supabase.from("content_posts").select(POST_SELECT);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  if (opts.statuses?.length) q = q.in("status", opts.statuses);
  if (opts.excludeDrafts) q = q.neq("status", "draft");
  if (opts.from && opts.to) {
    // Scheduled inside the range, or not scheduled yet.
    q = q.or(`and(scheduled_at.gte.${opts.from},scheduled_at.lt.${opts.to}),scheduled_at.is.null`);
  }
  q = q.order("scheduled_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
  if (opts.limit) q = q.limit(opts.limit);
  const { data, error } = await q.returns<PostWithMedia[]>();
  if (error) throw error;
  return (data ?? []).map(sortMedia);
}

/** Signed URL of each post's first media item, for thumbnails. */
export async function withCovers(posts: PostWithMedia[]) {
  const covers = posts.map((p) => p.content_media[0]).filter(Boolean);
  const urls = await signedUrls(covers.map((m) => m.storage_path));
  for (const m of covers) m.url = urls[m.storage_path];
  return posts;
}

export const getPost = cache(async (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("content_posts").select(POST_SELECT).eq("id", id).maybeSingle<PostWithMedia>();
  if (!data) return null;
  sortMedia(data);
  const urls = await signedUrls(data.content_media.map((m) => m.storage_path));
  for (const m of data.content_media) m.url = urls[m.storage_path];
  return data;
});

export async function getComments(postId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("post_comments")
    .select("*, author:profiles(full_name, role, avatar_url)")
    .eq("post_id", postId)
    .order("created_at", { ascending: true })
    .returns<PostComment[]>();
  if (error) throw error;
  return data ?? [];
}

export async function getProfileName(id: string | null) {
  if (!id) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("full_name").eq("id", id).maybeSingle<{ full_name: string }>();
  return data?.full_name ?? null;
}

/** Counts by status for the posts the current user can see. */
export async function postCounts(clientId?: string) {
  const supabase = await createClient();
  let q = supabase.from("content_posts").select("status");
  if (clientId) q = q.eq("client_id", clientId);
  const { data } = await q.returns<{ status: PostStatus }[]>();
  const counts: Record<PostStatus, number> = { draft: 0, pending_review: 0, changes_requested: 0, approved: 0, published: 0 };
  for (const row of data ?? []) counts[row.status]++;
  return counts;
}

export async function listFiles(clientId: string, { sharedOnly = false } = {}) {
  const supabase = await createClient();
  let q = supabase.from("client_files").select("*").eq("client_id", clientId).order("created_at", { ascending: false });
  if (sharedOnly) q = q.eq("visible_to_client", true);
  const { data, error } = await q.returns<ClientFile[]>();
  if (error) throw error;
  const files = data ?? [];
  await Promise.all(files.map(async (f) => (f.url = await downloadUrl(f.storage_path, f.name))));
  return files;
}
