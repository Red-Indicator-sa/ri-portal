"use server";

import { revalidatePath } from "next/cache";
import { emailStaffAfter } from "@/lib/notify-email";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff, requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { contractFilePath, createUploadUrl, objectFingerprint, removeObjects } from "@/lib/storage";
import { MAX_UPLOAD_BYTES } from "@/lib/types";
import type { UploadTicket } from "./content";

const UUID = /^[0-9a-f-]{36}$/i;
const CONTRACT_FILE = /\.(pdf|docx?|jpe?g|png)$/i;

function revalidate(clientId: string) {
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
}

export async function requestContractUploadAction(clientId: string, file: { name: string; size: number }): Promise<UploadTicket> {
  await requireStaff();
  const { t } = await getI18n();
  if (!UUID.test(clientId)) return { ok: false, error: t.common.unexpectedError };
  if (!CONTRACT_FILE.test(file.name)) return { ok: false, error: t.contracts.unsupported };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: t.content.tooLarge.replace("{name}", file.name) };
  const supabase = await createClient();
  const { data: canEdit } = await supabase.rpc("can_edit_client", { p_client_id: clientId });
  if (!canEdit) return { ok: false, error: t.common.unexpectedError };
  const path = contractFilePath(clientId, file.name);
  return { ok: true, path, url: await createUploadUrl(path) };
}

const date = z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).transform((v) => v || null);
const contractSchema = z.object({
  title: z.string().trim().min(1).max(200),
  signed_on: date,
  starts_on: date,
  ends_on: date,
  notes: z.string().trim().max(2000).transform((v) => v || null),
});

export async function saveContractAction(
  clientId: string,
  upload: { path: string; name: string; type: string },
  details: z.input<typeof contractSchema>,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await requireStaff();
  const { t } = await getI18n();
  const fail = async (error = t.common.unexpectedError) => {
    await removeObjects([upload.path]);
    return { ok: false as const, error };
  };
  const parsed = contractSchema.safeParse(details);
  if (!UUID.test(clientId) || !upload.path.startsWith(`${clientId}/contracts/`) || !parsed.success) return fail();
  const d = parsed.data;
  if (d.starts_on && d.ends_on && d.ends_on < d.starts_on) return fail(t.contracts.badDates);

  // The fingerprint comes from the stored bytes, not from the browser.
  const print = await objectFingerprint(upload.path);
  if (!print) return fail();
  const supabase = await createClient();
  const { error } = await supabase.from("client_contracts").insert({
    client_id: clientId,
    title: d.title,
    storage_path: upload.path,
    file_name: upload.name.slice(0, 255),
    mime_type: upload.type || "application/octet-stream",
    size_bytes: print.size,
    sha256: print.sha256,
    signed_on: d.signed_on,
    starts_on: d.starts_on,
    ends_on: d.ends_on,
    notes: d.notes,
    uploaded_by: me.id,
  });
  if (error) {
    console.error("save contract failed", error);
    return fail();
  }
  revalidate(clientId);
  return { ok: true };
}

export async function acknowledgeContractAction(formData: FormData) {
  const me = await requireUser();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("client_contracts").select("client_id").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("acknowledge_contract", { p_contract_id: id });
  if (error) console.error("acknowledge contract failed", error);
  if (data) revalidate(data.client_id);
  emailStaffAfter(me);
}

export async function deleteContractAction(formData: FormData) {
  // Only owners pass the delete policy; for anyone else nothing is deleted.
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("client_contracts").delete().eq("id", id).select("storage_path, client_id");
  if (!data?.[0]) return;
  await removeObjects([data[0].storage_path]);
  revalidate(data[0].client_id);
}
