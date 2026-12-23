import "server-only";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getClient, listMyClients } from "@/lib/data";

/**
 * Which client a portal page shows. Clients get their own account (or the one
 * picked with ?client= if they belong to several); staff must name one with
 * ?client= and see it as a preview.
 */
export async function resolvePortalClient(searchParams: Record<string, string | string[] | undefined>) {
  const user = await requireUser();
  const requested = typeof searchParams.client === "string" ? searchParams.client : undefined;
  const isPreview = user.role !== "client";
  if (isPreview && !requested) notFound();

  const myClients = isPreview ? [] : await listMyClients();
  const clientId = requested ?? myClients[0]?.id;
  if (!clientId) return { user, isPreview, myClients, client: null };
  const client = await getClient(clientId);
  if (!client) notFound();
  return { user, isPreview, myClients, client };
}

/** Keeps ?client= on portal links while previewing or switching accounts. */
export function portalHref(path: string, clientId: string, keep: boolean) {
  return keep ? `${path}${path.includes("?") ? "&" : "?"}client=${clientId}` : path;
}
