import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { Platform, PostFormat, PostStatus } from "@/lib/types";

export type PlanItemStatus = "draft" | "pending_review" | "changes_requested" | "approved";

export type PlanItem = {
  id: string;
  client_id: string;
  month: string;
  planned_on: string | null;
  platforms: Platform[];
  format: PostFormat;
  title: string;
  details: string;
  reference_url: string | null;
  position: number;
  status: PlanItemStatus;
  client_comment: string | null;
  reviewed_at: string | null;
  post_id: string | null;
  post: { id: string; status: PostStatus; scheduled_at: string | null } | null;
  reviewer: { full_name: string } | null;
};

/** Where an idea is in its life, from the sheet to the calendar. */
export type PlanStage =
  | "draft"
  | "pending_review"
  | "changes_requested"
  | "approved"
  | "in_production"
  | "design_review"
  | "design_changes"
  | "scheduled"
  | "published";

export function stageOf(item: Pick<PlanItem, "status" | "post">): PlanStage {
  if (!item.post) return item.status;
  switch (item.post.status) {
    case "draft":
      return "in_production";
    case "pending_review":
      return "design_review";
    case "changes_requested":
      return "design_changes";
    case "approved":
      return "scheduled";
    case "published":
      return "published";
  }
}

export function monthStart(month: string) {
  return `${month}-01`;
}

/** The sheet for one client and month. RLS hides drafts from clients. */
export async function listPlan(clientId: string, month: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_plan_items")
    .select(
      "*, post:content_posts(id, status, scheduled_at), reviewer:profiles!content_plan_items_reviewed_by_fkey(full_name)",
    )
    .eq("client_id", clientId)
    .eq("month", monthStart(month))
    .order("planned_on", { ascending: true, nullsFirst: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true })
    .returns<PlanItem[]>();
  if (error) throw error;
  return data ?? [];
}

export function planCounts(items: PlanItem[]) {
  const c = { total: items.length, draft: 0, waiting: 0, changes: 0, approved: 0 };
  for (const i of items) {
    if (i.status === "draft") c.draft++;
    else if (i.status === "pending_review") c.waiting++;
    else if (i.status === "changes_requested") c.changes++;
    else c.approved++;
  }
  return c;
}
