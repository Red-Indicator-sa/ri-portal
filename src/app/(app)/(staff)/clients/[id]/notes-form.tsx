"use client";

import { useActionState } from "react";
import { Textarea } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import { saveInternalNotes } from "../actions";

export function NotesForm({ clientId, notes }: { clientId: string; notes: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(saveInternalNotes, null);
  return (
    <form action={action} className="space-y-3 p-5">
      <input type="hidden" name="client_id" value={clientId} />
      <Textarea name="notes" defaultValue={notes} placeholder={t.clientPage.notesPlaceholder} rows={5} />
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1">
          <FormMessage state={state} />
        </div>
        <SubmitButton variant="dark" size="sm" pendingLabel={t.common.saving}>
          {t.common.save}
        </SubmitButton>
      </div>
    </form>
  );
}
