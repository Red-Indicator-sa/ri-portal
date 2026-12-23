"use client";

import { useActionState } from "react";
import { Mail, Send } from "lucide-react";
import { Field, Input, Textarea } from "@/components/ui";
import { FormMessage, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/config";
import { sendStaffMessageAction } from "@/lib/actions/notify";

/** Owners only: email someone on the team from the portal's address. */
export function MessageForm({ userId, name }: { userId: string; name: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(sendStaffMessageAction, null);
  return (
    <details className="group w-full">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted hover:text-brand">
        <Mail size={14} />
        {t.emails.messageButton}
      </summary>
      <form action={action} className="mt-3 space-y-3 rounded-xl border border-line bg-canvas p-4">
        <p className="text-sm font-bold">{fmt(t.emails.messageTitle, { name })}</p>
        <input type="hidden" name="user_id" value={userId} />
        <Field label={t.emails.messageSubject} htmlFor={`ms_${userId}`}>
          <Input id={`ms_${userId}`} name="subject" required maxLength={200} />
        </Field>
        <Field label={t.emails.messageBody} htmlFor={`mb_${userId}`}>
          <Textarea id={`mb_${userId}`} name="body" required rows={10} maxLength={20000} />
        </Field>
        <FormMessage state={state} />
        <SubmitButton size="sm" pendingLabel={t.emails.sending}>
          <Send size={14} />
          {t.emails.messageSend}
        </SubmitButton>
      </form>
    </details>
  );
}
