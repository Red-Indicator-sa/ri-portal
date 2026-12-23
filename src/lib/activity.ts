import type { Dictionary } from "@/lib/i18n/en";
import { fmt } from "@/lib/i18n/config";
import type { ActivityEntry, ClientStatus } from "@/lib/types";

export function describeActivity(entry: ActivityEntry, t: Dictionary): string {
  const meta = entry.meta ?? {};
  // Isolate names so Latin names read correctly inside Arabic sentences.
  const name = `\u2068${String(meta.name ?? "")}\u2069`;
  switch (entry.action) {
    case "client.created":
      return t.activity["client.created"];
    case "client.updated":
      return t.activity["client.updated"];
    case "client.status_changed":
      return fmt(t.activity["client.status_changed"], {
        from: t.status[meta.from as ClientStatus] ?? String(meta.from),
        to: t.status[meta.to as ClientStatus] ?? String(meta.to),
      });
    case "member.added":
      return fmt(meta.role === "client" ? t.activity["member.added.client"] : t.activity["member.added.team"], { name });
    case "member.removed":
      return fmt(meta.role === "client" ? t.activity["member.removed.client"] : t.activity["member.removed.team"], { name });
    case "notes.updated":
      return t.activity["notes.updated"];
    default: {
      const template = (t.activity as Record<string, string>)[entry.action];
      const title = `\u2068${String(meta.title ?? "")}\u2069`;
      if (template) return fmt(template, { title });
      return typeof meta.title === "string" ? meta.title : t.activity.unknown;
    }
  }
}

export function activityTone(action: string): "red" | "green" | "neutral" | "blue" {
  if (action.startsWith("client.created")) return "red";
  if (action.startsWith("member.added")) return "green";
  if (action.startsWith("client.status")) return "blue";
  if (action === "post.approved") return "green";
  if (action === "post.changes_requested") return "red";
  return "neutral";
}
