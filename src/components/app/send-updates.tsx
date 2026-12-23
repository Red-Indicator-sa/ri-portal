"use client";

import { useActionState } from "react";
import { Mail } from "lucide-react";
import { useI18n } from "@/lib/i18n/client";
import { fmt } from "@/lib/i18n/config";
import { sendClientUpdatesAction } from "@/lib/actions/notify";
import { SubmitButton } from "@/components/ui/client";

export function SendUpdatesButton({ clientId, updates, unreachable }: { clientId: string; updates: number; unreachable: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(sendClientUpdatesAction, null);
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="client_id" value={clientId} />
      <SubmitButton variant={updates > 0 ? "primary" : "secondary"} disabled={updates === 0} pendingLabel={t.emails.sending} title={t.emails.buttonHint}>
        <Mail size={15} />
        {updates > 0 ? fmt(t.emails.button, { count: updates }) : t.emails.buttonNone}
      </SubmitButton>
      {unreachable && !state && <p className="max-w-64 text-end text-xs text-muted">{t.emails.noAddress}</p>}
      {state?.message && <p className="text-xs font-medium text-emerald-700">{state.message}</p>}
      {state?.error && <p className="max-w-64 text-end text-xs font-medium text-brand-dark">{state.error}</p>}
    </form>
  );
}
