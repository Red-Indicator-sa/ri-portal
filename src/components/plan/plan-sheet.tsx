import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink, Hammer, Pencil, Send, Trash2 } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { PlatformChips } from "@/components/content/bits";
import { fmt, formatDate, formatMonth, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import { planCounts, stageOf, type PlanItem, type PlanStage } from "@/lib/plan";
import { shiftMonth } from "@/lib/time";
import { approveAllPlanAction, deletePlanItemAction, sendPlanAction, startProductionAction } from "@/lib/actions/plan";
import { PlanItemForm, PlanReview } from "./forms";

const STAGE_TONE: Record<PlanStage, "neutral" | "amber" | "red" | "green" | "blue"> = {
  draft: "neutral",
  pending_review: "amber",
  changes_requested: "red",
  approved: "green",
  in_production: "blue",
  design_review: "amber",
  design_changes: "red",
  scheduled: "green",
  published: "blue",
};

export function MonthSwitch({ month, locale, hrefFor }: { month: string; locale: Locale; hrefFor: (m: string) => string }) {
  return (
    <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-panel p-1">
      <Link href={hrefFor(shiftMonth(month, -1))} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink" aria-label="previous">
        <ChevronRight size={16} className="ltr:rotate-180" />
      </Link>
      <span className="min-w-32 text-center text-sm font-bold">{formatMonth(month, locale)}</span>
      <Link href={hrefFor(shiftMonth(month, 1))} className="rounded-lg p-1.5 text-muted hover:bg-canvas hover:text-ink" aria-label="next">
        <ChevronLeft size={16} className="ltr:rotate-180" />
      </Link>
    </div>
  );
}

export function PlanSheet(props: {
  mode: "staff" | "client";
  clientId: string;
  month: string;
  items: PlanItem[];
  t: Dictionary;
  locale: Locale;
  canEdit?: boolean;
  canReview?: boolean;
  editId?: string;
  editHref?: (id: string) => string;
  postHref: (id: string) => string;
  cancelHref?: string;
}) {
  const { items, t, locale, mode, month, clientId } = props;
  const counts = planCounts(items);
  const drafts = counts.draft;
  const waiting = counts.waiting;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {items.length > 0 &&
            fmt(t.plan.summary, { total: counts.total, approved: counts.approved, waiting: counts.waiting, changes: counts.changes })}
        </p>
        {mode === "staff" && props.canEdit && drafts > 0 && (
          <form action={sendPlanAction}>
            <input type="hidden" name="client_id" value={clientId} />
            <input type="hidden" name="month" value={month} />
            <SubmitButton>
              <Send size={15} />
              {fmt(t.plan.send, { count: drafts })}
            </SubmitButton>
          </form>
        )}
        {mode === "client" && props.canReview && waiting > 1 && (
          <form action={approveAllPlanAction}>
            <input type="hidden" name="client_id" value={clientId} />
            <input type="hidden" name="month" value={month} />
            <SubmitButton>{fmt(t.plan.approveAll, { count: waiting })}</SubmitButton>
          </form>
        )}
      </div>

      <Card className="overflow-hidden">
        {items.length === 0 ? (
          <EmptyState title={mode === "staff" ? t.plan.empty : t.plan.emptyClient} hint={mode === "staff" ? t.plan.staffHint : undefined} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-line bg-canvas text-start text-xs font-semibold text-muted">
                  <th className="w-10 px-3 py-2.5 text-start">#</th>
                  <th className="w-28 px-3 py-2.5 text-start">{t.plan.date}</th>
                  <th className="w-40 px-3 py-2.5 text-start">{t.plan.platforms}</th>
                  <th className="w-24 px-3 py-2.5 text-start">{t.plan.format}</th>
                  <th className="px-3 py-2.5 text-start">{t.plan.idea}</th>
                  <th className="w-48 px-3 py-2.5 text-start">{t.plan.status}</th>
                  <th className="w-56 px-3 py-2.5 text-start" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((item, i) => {
                  const stage = stageOf(item);
                  if (props.editId === item.id && props.canEdit) {
                    return (
                      <tr key={item.id} className="bg-canvas/60">
                        <td colSpan={7}>
                          <p className="px-5 pt-4 text-xs font-bold text-muted">{t.plan.editing}</p>
                          <PlanItemForm clientId={clientId} month={month} item={item} cancelHref={props.cancelHref} />
                        </td>
                      </tr>
                    );
                  }
                  return (
                    <tr key={item.id} className="align-top">
                      <td className="px-3 py-3 text-xs tabular-nums text-subtle">{i + 1}</td>
                      <td className="px-3 py-3 text-xs font-semibold whitespace-nowrap">
                        {item.planned_on ? formatDate(item.planned_on, locale) : <span className="text-subtle">—</span>}
                      </td>
                      <td className="px-3 py-3">
                        <PlatformChips platforms={item.platforms} t={t} size="sm" />
                      </td>
                      <td className="px-3 py-3 text-xs">{t.formats[item.format]}</td>
                      <td className="px-3 py-3">
                        <p className="font-semibold">{item.title}</p>
                        {item.details && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-muted">{item.details}</p>}
                        {item.reference_url && (
                          <a
                            href={item.reference_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                          >
                            <ExternalLink size={11} />
                            {t.plan.reference}
                          </a>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <Badge tone={STAGE_TONE[stage]}>{t.plan.stages[stage]}</Badge>
                        {stage === "scheduled" && item.post?.scheduled_at && (
                          <p className="mt-1 text-[11px] text-muted">{formatDate(item.post.scheduled_at, locale, true)}</p>
                        )}
                        {item.client_comment && (
                          <p className="mt-1.5 rounded-lg bg-brand-soft px-2 py-1 text-[11px] text-brand-dark">
                            <span className="font-semibold">{mode === "client" ? t.plan.yourComment : t.plan.clientComment}:</span> {item.client_comment}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-start justify-end gap-1">
                          {mode === "client" && props.canReview && !item.post && item.status === "pending_review" && (
                            <PlanReview id={item.id} />
                          )}
                          {item.post && (mode === "staff" || item.post.status !== "draft") && (
                            <Link href={props.postHref(item.post.id)} className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold hover:border-ink">
                              {t.plan.openPost}
                            </Link>
                          )}
                          {mode === "staff" && props.canEdit && item.status === "approved" && !item.post && (
                            <form action={startProductionAction}>
                              <input type="hidden" name="id" value={item.id} />
                              <SubmitButton size="sm">
                                <Hammer size={14} />
                                {t.plan.startProduction}
                              </SubmitButton>
                            </form>
                          )}
                          {mode === "staff" && props.canEdit && !item.post && props.editHref && (
                            <Link href={props.editHref(item.id)} title={t.plan.edit} aria-label={t.plan.edit} className="inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-canvas hover:text-ink">
                              <Pencil size={14} />
                            </Link>
                          )}
                          {mode === "staff" && props.canEdit && !item.post && (
                            <form action={deletePlanItemAction}>
                              <input type="hidden" name="id" value={item.id} />
                              <ConfirmSubmit variant="ghost" size="sm" message={t.plan.deleteConfirm} title={t.common.delete} aria-label={t.common.delete}>
                                <Trash2 size={14} />
                              </ConfirmSubmit>
                            </form>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
