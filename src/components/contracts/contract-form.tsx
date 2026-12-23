"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileSignature, Loader2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { requestContractUploadAction, saveContractAction } from "@/lib/actions/contracts";
import { putWithProgress } from "@/components/content/uploader";
import { Button, Field, Input, Textarea } from "@/components/ui";

export function ContractForm({ clientId }: { clientId: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit(fd: FormData) {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return setError(t.contracts.pickFile);
    setError(null);
    setProgress(0);
    try {
      const ticket = await requestContractUploadAction(clientId, { name: file.name, size: file.size });
      if (!ticket.ok) throw new Error(ticket.error);
      await putWithProgress(ticket.url, file, (p) => setProgress(p));
      const res = await saveContractAction(clientId, { path: ticket.path, name: file.name, type: file.type }, {
        title: String(fd.get("title") ?? ""),
        signed_on: String(fd.get("signed_on") ?? ""),
        starts_on: String(fd.get("starts_on") ?? ""),
        ends_on: String(fd.get("ends_on") ?? ""),
        notes: String(fd.get("notes") ?? ""),
      });
      if (!res.ok) throw new Error(res.error);
      form.current?.reset();
      router.refresh();
    } catch (e) {
      setError(e instanceof Error && e.message && !/^HTTP|network/.test(e.message) ? e.message : t.common.unexpectedError);
    } finally {
      setProgress(null);
    }
  }

  const busy = progress !== null;
  return (
    <form ref={form} action={submit} className="space-y-4 border-t border-line p-5">
      <Field label={t.contracts.titleLabel} htmlFor="ct_title">
        <Input id="ct_title" name="title" required maxLength={200} placeholder={t.contracts.titlePlaceholder} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label={t.contracts.signedOn} htmlFor="ct_signed">
          <Input id="ct_signed" name="signed_on" type="date" />
        </Field>
        <Field label={t.contracts.startsOn} htmlFor="ct_start">
          <Input id="ct_start" name="starts_on" type="date" />
        </Field>
        <Field label={t.contracts.endsOn} htmlFor="ct_end">
          <Input id="ct_end" name="ends_on" type="date" />
        </Field>
      </div>
      <Field label={t.contracts.notes} htmlFor="ct_notes">
        <Textarea id="ct_notes" name="notes" rows={2} maxLength={2000} />
      </Field>
      <Field label={t.contracts.file} htmlFor="ct_file" hint={t.contracts.fileHint}>
        <Input id="ct_file" name="file" type="file" required accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" />
      </Field>
      {error && <p className="text-sm font-medium text-brand-dark">{error}</p>}
      <div className="flex items-center justify-end gap-3">
        {busy && <span className="text-xs tabular-nums text-muted">{Math.round((progress ?? 0) * 100)}%</span>}
        <Button type="submit" disabled={busy}>
          {busy ? <Loader2 size={15} className="animate-spin" /> : <FileSignature size={15} />}
          {t.contracts.save}
        </Button>
      </div>
    </form>
  );
}
