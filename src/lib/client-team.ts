import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export const MAX_CLIENT_TEAMMATES = 2;

export type Teammate = {
  id: string;
  full_name: string;
  username: string | null;
  avatar_url: string | null;
  is_active: boolean;
  addedByClient: boolean;
};

/**
 * The client logins of one client account. Callers must already have checked
 * that the current user belongs to that client: this reads with the service key.
 */
export async function listClientTeammates(clientId: string): Promise<Teammate[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("client_members")
    .select("user_id, added_by, profile:profiles!client_members_user_id_fkey(id, full_name, username, avatar_url, is_active, role), adder:profiles!client_members_added_by_fkey(role)")
    .eq("client_id", clientId);
  type Row = {
    user_id: string;
    profile: { id: string; full_name: string; username: string | null; avatar_url: string | null; is_active: boolean; role: string } | null;
    adder: { role: string } | null;
  };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.profile?.role === "client")
    .map((r) => ({
      id: r.user_id,
      full_name: r.profile!.full_name,
      username: r.profile!.username,
      avatar_url: r.profile!.avatar_url,
      is_active: r.profile!.is_active,
      addedByClient: r.adder?.role === "client",
    }));
}
