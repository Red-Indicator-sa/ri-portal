import "server-only";
import { createClient } from "@/lib/supabase/server";
import { downloadUrl } from "@/lib/storage";

export type Contract = {
  id: string;
  client_id: string;
  title: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  sha256: string;
  signed_on: string | null;
  starts_on: string | null;
  ends_on: string | null;
  notes: string | null;
  created_at: string;
  acknowledged_at: string | null;
  storage_path: string;
  uploader: { full_name: string } | null;
  acknowledger: { full_name: string } | null;
  url?: string | null;
};

/** The client's contracts, newest first, with download links. RLS decides who sees them. */
export async function listContracts(clientId: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("client_contracts")
    .select(
      "id, client_id, title, file_name, mime_type, size_bytes, sha256, signed_on, starts_on, ends_on, notes, created_at, acknowledged_at, storage_path, uploader:profiles!client_contracts_uploaded_by_fkey(full_name), acknowledger:profiles!client_contracts_acknowledged_by_fkey(full_name)",
    )
    .eq("client_id", clientId)
    .order("created_at", { ascending: false })
    .returns<Contract[]>();
  if (error) throw error;
  const list = data ?? [];
  await Promise.all(list.map(async (c) => (c.url = await downloadUrl(c.storage_path, c.file_name))));
  return list;
}
