"use client";

import { useActionState } from "react";
import { Field, Input } from "@/components/ui";
import { FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import { signIn } from "./actions";

export function LoginForm({ next }: { next: string }) {
  const { t } = useI18n();
  const [state, action] = useActionState(signIn, null);

  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="next" value={next} />
      <Field label={t.login.identifier} htmlFor="identifier">
        <Input id="identifier" name="identifier" autoComplete="username" required dir="ltr" className="ltr-text" autoFocus />
      </Field>
      <Field label={t.login.password} htmlFor="password">
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingLabel={t.login.submitting}>
        {t.login.submit}
      </SubmitButton>
    </form>
  );
}
