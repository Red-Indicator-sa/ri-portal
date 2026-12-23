"use client";

import { useActionState, useState } from "react";
import { CalendarClock, CalendarSync, Check, Lightbulb, MessageCircle, Send, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import type { FormState } from "@/lib/types";
import { createRequestAction, replyMeetingAction, respondRequestAction } from "@/lib/actions/requests";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/ui/client";

type Kind = "content" | "meeting" | "other";
const KIND_ICONS = { content: Lightbulb, meeting: CalendarClock, other: MessageCircle } as const;

export function RequestForm({ clientId, initialKind = "other", staff = false }: { clientId: string; initialKind?: Kind; staff?: boolean }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<Kind>(staff ? "meeting" : initialKind);
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const res = await createRequestAction(prev, fd);
    if (res?.ok) setKey((k) => k + 1);
    return res;
  }, null);
  const v = state?.ok ? undefined : state?.values;
  const fe = state?.fieldErrors ?? {};

  return (
    <div className="p-5">
      {staff ? (
        <p className="mb-4 text-xs text-muted">{t.requests.staffMeetingHint}</p>
      ) : (
      <div className="mb-4 grid grid-cols-3 gap-2" role="tablist">
        {(["content", "meeting", "other"] as const).map((k) => {
          const Icon = KIND_ICONS[k];
          return (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={cn(
                "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-semibold transition-colors",
                kind === k ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
              )}
            >
              <Icon size={18} />
              {t.requests.kinds[k]}
            </button>
          );
        })}
      </div>
      )}
      {!staff && <p className="mb-4 text-xs text-muted">{t.requests.kindHints[kind]}</p>}
      <form key={`${key}-${kind}`} action={action} className="space-y-4">
        <input type="hidden" name="client_id" value={clientId} />
        <input type="hidden" name="kind" value={kind} />
        <Field label={t.requests.titleLabel} htmlFor="rq_title" error={fe.title}>
          <Input id="rq_title" name="title" required maxLength={200} placeholder={t.requests.placeholders[kind]} defaultValue={v?.title} />
        </Field>
        {kind === "meeting" ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={staff ? t.requests.proposeTime : t.requests.preferredAt} htmlFor="rq_at" error={fe.preferred_at} hint={t.content.scheduledHint}>
                <Input id="rq_at" name="preferred_at" type="datetime-local" required defaultValue={v?.preferred_at} />
              </Field>
              {staff ? (
                <Field label={t.requests.meetingUrl} htmlFor="rq_url" error={fe.meeting_url}>
                  <Input id="rq_url" name="meeting_url" type="url" dir="ltr" placeholder="https://meet.google.com/..." />
                </Field>
              ) : (
                <Field label={t.requests.alternativeAt} htmlFor="rq_alt">
                  <Input id="rq_alt" name="alternative_at" type="datetime-local" defaultValue={v?.alternative_at} />
                </Field>
              )}
            </div>
            <Field label={t.requests.mode} htmlFor="rq_mode">
              <Select id="rq_mode" name="meeting_mode" defaultValue={v?.meeting_mode || "online"}>
                <option value="online">{t.requests.modes.online}</option>
                <option value="in_person">{t.requests.modes.in_person}</option>
              </Select>
            </Field>
          </>
        ) : kind === "content" ? (
          <Field label={t.requests.preferredDate} htmlFor="rq_day">
            <Input id="rq_day" name="preferred_at" type="date" defaultValue={v?.preferred_at} />
          </Field>
        ) : null}
        <Field label={t.requests.details} htmlFor="rq_details">
          <Textarea id="rq_details" name="details" rows={4} maxLength={4000} defaultValue={v?.details} />
        </Field>
        <FormMessage state={state} />
        <div className="flex justify-end">
          <SubmitButton pendingLabel={t.common.saving}>
            <Send size={15} />
            {staff ? t.requests.sendToClient : t.requests.send}
          </SubmitButton>
        </div>
      </form>
    </div>
  );
}

export function RespondForm({ id, kind, suggested }: { id: string; kind: Kind; suggested: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(respondRequestAction, null);
  const fe = state?.fieldErrors ?? {};
  if (!open) {
    return (
      <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
        {kind === "meeting" ? t.requests.answerMeeting : `${t.requests.accept} / ${t.requests.decline}`}
      </Button>
    );
  }
  return (
    <form action={action} className="mt-3 space-y-3 rounded-xl border border-line bg-canvas p-4">
      <input type="hidden" name="id" value={id} />
      {kind === "meeting" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t.requests.scheduledAt} htmlFor={`sa_${id}`} error={fe.scheduled_at}>
            <Input id={`sa_${id}`} name="scheduled_at" type="datetime-local" defaultValue={suggested} />
          </Field>
          <Field label={t.requests.meetingUrl} htmlFor={`mu_${id}`} error={fe.meeting_url}>
            <Input id={`mu_${id}`} name="meeting_url" type="url" dir="ltr" placeholder="https://meet.google.com/..." />
          </Field>
        </div>
      )}
      <Field label={t.requests.response} htmlFor={`rs_${id}`} error={fe.response}>
        <Textarea id={`rs_${id}`} name="response" rows={2} maxLength={2000} placeholder={t.requests.responsePlaceholder} />
      </Field>
      <FormMessage state={state} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          <X size={14} />
        </Button>
        {kind === "meeting" && (
          <SubmitButton size="sm" variant="secondary" name="decision" value="proposed">
            <CalendarSync size={14} />
            {t.requests.proposeOther}
          </SubmitButton>
        )}
        <SubmitButton size="sm" variant="secondary" name="decision" value="declined">
          {t.requests.decline}
        </SubmitButton>
        {kind !== "meeting" && (
          <SubmitButton size="sm" variant="secondary" name="decision" value="done">
            {t.requests.done}
          </SubmitButton>
        )}
        <SubmitButton size="sm" name="decision" value="accepted">
          <Check size={14} />
          {t.requests.accept}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Client side of a meeting: accept the time we proposed, or suggest another. */
export function MeetingReply({ id, canAccept }: { id: string; canAccept: boolean }) {
  const { t } = useI18n();
  const [other, setOther] = useState(false);
  const [state, action] = useActionState(replyMeetingAction, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="id" value={id} />
      {other && (
        <div className="grid gap-2 rounded-xl border border-line bg-canvas p-3 sm:grid-cols-2">
          <Field label={t.requests.preferredAt} htmlFor={`na_${id}`} error={fe.new_at}>
            <Input id={`na_${id}`} name="new_at" type="datetime-local" required />
          </Field>
          <Field label={t.requests.alternativeAt} htmlFor={`aa_${id}`}>
            <Input id={`aa_${id}`} name="alt_at" type="datetime-local" />
          </Field>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {other ? (
          <>
            <SubmitButton size="sm" name="decision" value="other">
              <Send size={14} />
              {t.requests.sendNewTime}
            </SubmitButton>
            <Button type="button" size="sm" variant="ghost" onClick={() => setOther(false)}>
              <X size={14} />
            </Button>
          </>
        ) : (
          <>
            {canAccept && (
              <SubmitButton size="sm" name="decision" value="accept">
                <Check size={14} />
                {t.requests.acceptTime}
              </SubmitButton>
            )}
            <Button type="button" size="sm" variant="secondary" onClick={() => setOther(true)}>
              <CalendarSync size={14} />
              {canAccept ? t.requests.proposeOther : t.requests.changeTime}
            </Button>
          </>
        )}
      </div>
      {state?.error && <p className="text-xs font-medium text-brand-dark">{state.error}</p>}
    </form>
  );
}
