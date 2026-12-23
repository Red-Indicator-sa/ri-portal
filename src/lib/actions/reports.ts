"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { objectExists, removeObjects } from "@/lib/storage";
import { AD_PLATFORMS } from "@/lib/types";

const UUID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_ROWS = 50000;

const num = z.number().finite().min(0).max(1e12);
const rowSchema = z.object({
  period_start: z.string().regex(DAY),
  period_end: z.string().regex(DAY),
  campaign: z.string().max(500),
  adset: z.string().max(500).optional(),
  ad: z.string().max(500).optional(),
  result_type: z.string().max(200).optional(),
  spend: num,
  impressions: num,
  reach: num,
  results: num,
  link_clicks: num,
  clicks: num,
  video_views: num,
  extra: z.record(z.string().max(40), num).optional(),
});

const importSchema = z.object({
  clientId: z.string().regex(UUID),
  platform: z.enum(AD_PLATFORMS),
  fileName: z.string().trim().min(1).max(255),
  upload: z.object({ path: z.string().max(500), size: z.number().int().min(0) }).nullable(),
  currency: z.string().regex(/^[A-Za-z]{3}$/).nullable(),
  daily: z.boolean(),
  visible: z.boolean(),
  rows: z.array(rowSchema).min(1).max(MAX_ROWS),
});

export type ImportInput = z.infer<typeof importSchema>;

function revalidateReports(clientId: string) {
  revalidatePath("/reports");
  revalidatePath(`/clients/${clientId}`);
  revalidatePath("/portal", "layout");
}

export async function importAdMetricsAction(input: ImportInput): Promise<{ ok: boolean; error?: string }> {
  await requireStaff();
  const { t } = await getI18n();
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: t.reports.invalidFile };
  const v = parsed.data;
  for (const r of v.rows) if (r.period_end < r.period_start) return { ok: false, error: t.reports.invalidFile };

  // The original file is optional; when given it must be this client's upload.
  let storagePath: string | null = null;
  if (v.upload) {
    if (!v.upload.path.startsWith(`${v.clientId}/reports/`) || !(await objectExists(v.upload.path))) {
      return { ok: false, error: t.common.unexpectedError };
    }
    storagePath = v.upload.path;
  }

  const supabase = await createClient();
  const { data: before } = await supabase.from("ad_imports").select("id, storage_path").eq("client_id", v.clientId).eq("platform", v.platform);

  const { error } = await supabase.rpc("import_ad_metrics", {
    p_client_id: v.clientId,
    p_platform: v.platform,
    p_file_name: v.fileName,
    p_storage_path: storagePath,
    p_size_bytes: v.upload?.size ?? null,
    p_currency: v.currency,
    p_daily: v.daily,
    p_visible: v.visible,
    p_rows: v.rows,
  });
  if (error) {
    console.error("import_ad_metrics failed", error);
    if (storagePath) await removeObjects([storagePath]);
    return { ok: false, error: t.common.unexpectedError };
  }

  // Files of imports that the new upload fully replaced are no longer needed.
  const { data: after } = await supabase.from("ad_imports").select("id").eq("client_id", v.clientId).eq("platform", v.platform);
  const kept = new Set((after ?? []).map((i) => i.id));
  const gone = (before ?? []).filter((i) => !kept.has(i.id) && i.storage_path).map((i) => i.storage_path as string);
  await removeObjects(gone);

  revalidateReports(v.clientId);
  return { ok: true };
}

export async function setImportVisibilityAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  const visible = formData.get("visible") === "true";
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("ad_imports").update({ visible_to_client: visible }).eq("id", id).select("client_id");
  if (data?.[0]) revalidateReports(data[0].client_id);
}

export async function deleteImportAction(formData: FormData) {
  await requireStaff();
  const id = String(formData.get("id") ?? "");
  if (!UUID.test(id)) return;
  const supabase = await createClient();
  const { data } = await supabase.from("ad_imports").delete().eq("id", id).select("client_id, storage_path");
  if (!data?.[0]) return;
  if (data[0].storage_path) await removeObjects([data[0].storage_path]);
  revalidateReports(data[0].client_id);
}
