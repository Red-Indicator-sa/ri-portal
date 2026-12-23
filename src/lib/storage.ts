import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Private bucket for post media and client files. Callers must check access
 * through the tables' RLS first: these helpers use the service key.
 */
export const MEDIA_BUCKET = "client-media";
const URL_TTL_SECONDS = 60 * 60;

/** A safe, unique object name that keeps the original extension. */
function objectName(fileName: string) {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(fileName)?.[1]?.toLowerCase();
  return ext ? `${randomUUID()}.${ext}` : randomUUID();
}

export function postMediaPath(clientId: string, postId: string, fileName: string) {
  return `${clientId}/posts/${postId}/${objectName(fileName)}`;
}

export function clientFilePath(clientId: string, fileName: string) {
  return `${clientId}/files/${objectName(fileName)}`;
}

export function reportFilePath(clientId: string, fileName: string) {
  return `${clientId}/reports/${objectName(fileName)}`;
}

export async function createUploadUrl(path: string) {
  const { data, error } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("could not create upload url");
  return data.signedUrl;
}

/** Signed read URLs, keyed by storage path. Missing objects map to null. */
export async function signedUrls(paths: string[]): Promise<Record<string, string | null>> {
  if (paths.length === 0) return {};
  const { data } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrls(paths, URL_TTL_SECONDS);
  const out: Record<string, string | null> = Object.fromEntries(paths.map((p) => [p, null]));
  for (const item of data ?? []) if (item.path) out[item.path] = item.signedUrl ?? null;
  return out;
}

/** Signed URL that makes the browser save the file under its original name. */
export async function downloadUrl(path: string, fileName: string) {
  const { data } = await createAdminClient().storage.from(MEDIA_BUCKET).createSignedUrl(path, URL_TTL_SECONDS, { download: fileName });
  return data?.signedUrl ?? null;
}

export async function objectExists(path: string) {
  const slash = path.lastIndexOf("/");
  const { data } = await createAdminClient()
    .storage.from(MEDIA_BUCKET)
    .list(path.slice(0, slash), { search: path.slice(slash + 1), limit: 1 });
  return Boolean(data?.some((o) => o.name === path.slice(slash + 1)));
}

export async function removeObjects(paths: string[]) {
  if (paths.length === 0) return;
  const { error } = await createAdminClient().storage.from(MEDIA_BUCKET).remove(paths);
  if (error) console.error("storage remove failed", error);
}

export function contractFilePath(clientId: string, fileName: string) {
  return `${clientId}/contracts/${objectName(fileName)}`;
}

/** Reads a stored object back and returns its size and SHA-256 (hex). */
export async function objectFingerprint(path: string) {
  const { data, error } = await createAdminClient().storage.from(MEDIA_BUCKET).download(path);
  if (error || !data) return null;
  const bytes = new Uint8Array(await data.arrayBuffer());
  const { createHash } = await import("node:crypto");
  return { size: bytes.byteLength, sha256: createHash("sha256").update(bytes).digest("hex") };
}
