"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, FileSpreadsheet, Loader2, MessageSquareWarning, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/config";
import { PLATFORMS, POST_FORMATS, type FormState, type Platform } from "@/lib/types";
import { importPlanAction, reviewPlanItemAction, savePlanItemAction } from "@/lib/actions/plan";
import { parsePlanTable } from "@/lib/plan-parse";
import { readTable } from "@/components/reports/importer";
import { Button, ButtonLink, Field, Input, Select, Textarea } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/ui/client";

type Item = {
  id: string;
  planned_on: string | null;
  platforms: Platform[];
  format: string;
  title: string;
  details: string;
  reference_url: string | null;
};

export function PlanItemForm({ clientId, month, item, cancelHref }: { clientId: string; month: string; item?: Item; cancelHref?: string }) {
  const { t } = useI18n();
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const res = await savePlanItemAction(prev, fd);
    if (res?.ok) setKey((k) => k + 1);
    return res;
  }, null);
  const v = state?.ok ? undefined : state?.values;
  const fe = state?.fieldErrors ?? {};
  const [platforms, setPlatforms] = useState<Platform[]>(item?.platforms ?? ["instagram"]);

  return (
    <form key={key} action={action} className="space-y-4 p-5">
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="month" value={month} />
      {item && <input type="hidden" name="id" value={item.id} />}
      <div className="grid gap-4 sm:grid-cols-[160px_1fr_160px]">
        <Field label={t.plan.date} htmlFor="pl_date" error={fe.planned_on}>
          <Input
            id="pl_date"
            name="planned_on"
            type="date"
            min={`${month}-01`}
            max={`${month}-31`}
            defaultValue={v?.planned_on ?? item?.planned_on ?? ""}
          />
        </Field>
        <Field label={t.plan.idea} htmlFor="pl_title" error={fe.title}>
          <Input id="pl_title" name="title" required maxLength={300} defaultValue={v?.title ?? item?.title} />
        </Field>
        <Field label={t.plan.format} htmlFor="pl_format">
          <Select id="pl_format" name="format" defaultValue={v?.format ?? item?.format ?? "post"}>
            {POST_FORMATS.map((f) => (
              <option key={f} value={f}>
                {t.formats[f]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label={t.plan.platforms}>
        <div className="flex flex-wrap gap-1.5">
          {PLATFORMS.map((p) => {
            const on = platforms.includes(p);
            return (
              <label
                key={p}
                className={cn(
                  "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  on ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
                )}
              >
                <input
                  type="checkbox"
                  name="platforms"
                  value={p}
                  checked={on}
                  onChange={() => setPlatforms((list) => (on ? list.filter((x) => x !== p) : [...list, p]))}
                  className="sr-only"
                />
                {on && <Check size={12} />}
                {t.platforms[p]}
              </label>
            );
          })}
        </div>
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_280px]">
        <Field label={t.plan.details} htmlFor="pl_details">
          <Textarea id="pl_details" name="details" rows={3} maxLength={5000} defaultValue={v?.details ?? item?.details} />
        </Field>
        <Field label={t.plan.reference} htmlFor="pl_ref" error={fe.reference_url}>
          <Input id="pl_ref" name="reference_url" type="url" dir="ltr" placeholder="https://" defaultValue={v?.reference_url ?? item?.reference_url ?? ""} />
        </Field>
      </div>
      <FormMessage state={state} />
      <div className="flex justify-end gap-2">
        {cancelHref && (
          <ButtonLink href={cancelHref} variant="ghost">
            {t.plan.cancel}
          </ButtonLink>
        )}
        <SubmitButton pendingLabel={t.common.saving}>
          {item ? <Check size={15} /> : <Plus size={15} />}
          {item ? t.common.save : t.plan.addRow}
        </SubmitButton>
      </div>
    </form>
  );
}

export function PlanReview({ id }: { id: string }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  const [state, action] = useActionState(reviewPlanItemAction, null);
  return (
    <form action={action} className="flex min-w-[220px] flex-col gap-2">
      <input type="hidden" name="id" value={id} />
      {asking && (
        <Textarea name="comment" rows={2} required autoFocus placeholder={t.plan.commentPlaceholder} className="text-xs" maxLength={2000} />
      )}
      <div className="flex flex-wrap gap-1.5">
        {!asking ? (
          <>
            <SubmitButton size="sm" name="decision" value="approved">
              <CheckCircle2 size={14} />
              {t.plan.approve}
            </SubmitButton>
            <Button type="button" size="sm" variant="secondary" onClick={() => setAsking(true)}>
              <MessageSquareWarning size={14} />
              {t.plan.requestChanges}
            </Button>
          </>
        ) : (
          <>
            <SubmitButton size="sm" variant="dark" name="decision" value="changes_requested">
              {t.plan.requestChanges}
            </SubmitButton>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAsking(false)}>
              {t.plan.cancel}
            </Button>
          </>
        )}
      </div>
      {state?.error && <p className="text-xs font-medium text-brand-dark">{state.error}</p>}
    </form>
  );
}

export function PlanImporter({ clientId, month }: { clientId: string; month: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function onFile(file: File) {
    setBusy(true);
    setNote(null);
    try {
      const rows = parsePlanTable(await readTable(file), month);
      if (rows.length === 0) throw new Error(t.plan.importEmpty);
      const res = await importPlanAction(clientId, month, rows);
      if (!res.ok) throw new Error(res.error);
      setNote({ ok: true, text: fmt(t.plan.importDone, { count: res.count ?? 0 }) });
      router.refresh();
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error && e.message ? e.message : t.common.unexpectedError });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
          {t.plan.import}
        </Button>
        <a href="/plan-template.csv" download className="text-xs font-semibold text-muted hover:text-ink">
          {t.plan.template}
        </a>
      </div>
      <p className="text-xs text-muted">{t.plan.importHint}</p>
      {note && <p className={cn("text-xs font-medium", note.ok ? "text-emerald-700" : "text-brand-dark")}>{note.text}</p>}
      <input
        ref={input}
        type="file"
        hidden
        accept=".xlsx,.csv"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onFile(f);
        }}
      />
    </div>
  );
}
