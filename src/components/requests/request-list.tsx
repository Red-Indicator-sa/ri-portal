import Link from "next/link";
import { CalendarClock, ClipboardList, ExternalLink, Lightbulb, MessageCircle, Video } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { ClientLogo, clientName } from "@/components/app/bits";
import { fmt, formatDate, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import { utcToZonedInput } from "@/lib/time";
import type { ClientRequest, RequestStatus } from "@/lib/requests";
import { cancelRequestAction, requestToPlanAction } from "@/lib/actions/requests";
import { MeetingReply, RespondForm } from "./forms";

const KIND_ICONS = { content: Lightbulb, meeting: CalendarClock, other: MessageCircle } as const;

const TONE: Record<RequestStatus, "amber" | "green" | "red" | "blue" | "neutral"> = {
  open: "amber",
  proposed: "blue",
  accepted: "green",
  declined: "red",
  done: "blue",
  cancelled: "neutral",
};

export function RequestList(props: {
  requests: ClientRequest[];
  mode: "staff" | "client";
  t: Dictionary;
  locale: Locale;
  showClient?: boolean;
  canManage?: (r: ClientRequest) => boolean;
  canCancel?: boolean;
  planHref?: (r: ClientRequest) => string;
}) {
  const { requests, t, locale, mode } = props;
  if (requests.length === 0) {
    return <EmptyState icon={<ClipboardList size={20} />} title={mode === "staff" ? t.requests.emptyStaff : t.requests.empty} />;
  }
  return (
    <ul className="divide-y divide-line">
      {requests.map((r) => {
        const Icon = KIND_ICONS[r.kind];
        const day = r.kind === "content";
        const time = (v: string) => (day ? formatDate(v, locale) : formatDate(v, locale, true));
        const manage = mode === "staff" && (props.canManage?.(r) ?? false);
        return (
          <li key={r.id} className="px-5 py-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
                <Icon size={17} />
              </span>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{r.title}</p>
                  <Badge tone={TONE[r.status]}>{t.requests.statuses[r.status]}</Badge>
                  <span className="text-[11px] text-muted">{t.requests.kinds[r.kind]}</span>
                </div>
                {props.showClient && r.client && (
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-ink-2">
                    <ClientLogo client={r.client} size={16} />
                    {clientName(r.client, locale)}
                  </p>
                )}
                {r.details && <p className="whitespace-pre-line text-sm text-muted">{r.details}</p>}
                {r.preferred_at && r.status !== "accepted" && r.status !== "proposed" && (
                  <p className="text-xs">
                    <span className="text-muted">{day ? t.requests.preferredDate : t.requests.proposed}:</span>{" "}
                    <span className="font-semibold">{time(r.preferred_at)}</span>
                    {r.alternative_at && (
                      <>
                        {" "}
                        <span className="text-muted">{t.requests.alternative}</span> <span className="font-semibold">{time(r.alternative_at)}</span>
                      </>
                    )}
                    {r.meeting_mode && <span className="text-muted"> · {t.requests.modes[r.meeting_mode]}</span>}
                  </p>
                )}
                {r.kind === "meeting" && r.status === "accepted" && r.scheduled_at && (
                  <p className="flex flex-wrap items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    <Video size={13} />
                    <span className="font-bold">{formatDate(r.scheduled_at, locale, true)}</span>
                    {r.meeting_mode && <span>· {t.requests.modes[r.meeting_mode]}</span>}
                    {r.meeting_url && (
                      <a href={r.meeting_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline">
                        {t.requests.join}
                        <ExternalLink size={11} />
                      </a>
                    )}
                  </p>
                )}
                {r.status === "proposed" && r.scheduled_at && (
                  <p className="flex flex-wrap items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
                    <CalendarClock size={13} />
                    <span>{mode === "client" ? t.requests.weProposed : t.requests.youProposed}:</span>
                    <span className="font-bold">{formatDate(r.scheduled_at, locale, true)}</span>
                    {r.meeting_mode && <span>· {t.requests.modes[r.meeting_mode]}</span>}
                  </p>
                )}
                {r.response && (
                  <p className="rounded-lg bg-canvas px-3 py-2 text-xs">
                    <span className="font-semibold">{t.requests.reply}:</span> {r.response}
                  </p>
                )}
                {r.plan_item_id && props.planHref && (
                  <Link href={props.planHref(r)} className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline">
                    <ClipboardList size={12} />
                    {t.requests.inPlan}
                  </Link>
                )}
                <p className="text-[11px] text-subtle">{fmt(t.requests.by, { name: r.creator?.full_name ?? "—", date: formatDate(r.created_at, locale, true) })}</p>

                {mode === "client" && props.canCancel && r.kind === "meeting" && (r.status === "proposed" || r.status === "accepted") && (
                  <div className="pt-1">
                    <MeetingReply id={r.id} canAccept={r.status === "proposed"} />
                  </div>
                )}
                {manage && r.status === "open" && (
                  <div className="flex flex-wrap items-start gap-2 pt-1">
                    {r.kind === "content" && (
                      <form action={requestToPlanAction}>
                        <input type="hidden" name="id" value={r.id} />
                        <SubmitButton size="sm">
                          <ClipboardList size={14} />
                          {t.requests.addToPlan}
                        </SubmitButton>
                      </form>
                    )}
                    <div className="min-w-0 flex-1">
                      <RespondForm id={r.id} kind={r.kind} suggested={utcToZonedInput(r.preferred_at)} />
                    </div>
                  </div>
                )}
                {manage && (r.status === "accepted" || r.status === "proposed") && r.kind === "meeting" && (
                  <div className="pt-1">
                    <RespondForm id={r.id} kind={r.kind} suggested={utcToZonedInput(r.scheduled_at)} />
                  </div>
                )}
                {mode === "client" && props.canCancel && (r.status === "open" || (r.kind === "meeting" && (r.status === "accepted" || r.status === "proposed"))) && (
                  <form action={cancelRequestAction} className="pt-1">
                    <input type="hidden" name="id" value={r.id} />
                    <ConfirmSubmit variant="ghost" size="sm" message={t.requests.cancelConfirm}>
                      {t.requests.cancel}
                    </ConfirmSubmit>
                  </form>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
