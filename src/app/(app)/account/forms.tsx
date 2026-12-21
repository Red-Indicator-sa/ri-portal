"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/types";
import { Field, Input } from "@/components/ui";
import { FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import type { Profile } from "@/lib/types";
import { changePassword, updateProfile } from "./actions";

export function ProfileForm({ profile, showJobTitle }: { profile: Profile; showJobTitle: boolean }) {
  const { t } = useI18n();
  const [state, action] = useActionState(updateProfile, null);
  return (
    <form action={action} className="space-y-4 p-5">
      <Field label={t.users.fullName} htmlFor="full_name" error={state?.fieldErrors?.full_name}>
        <Input id="full_name" name="full_name" defaultValue={profile.full_name} required />
      </Field>
      {showJobTitle && (
        <Field label={t.users.jobTitle} htmlFor="job_title" optional={t.common.optional}>
          <Input id="job_title" name="job_title" defaultValue={profile.job_title ?? ""} />
        </Field>
      )}
      <Field label={t.users.phone} htmlFor="phone" optional={t.common.optional}>
        <Input id="phone" name="phone" type="tel" dir="ltr" defaultValue={profile.phone ?? ""} />
      </Field>
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="dark" pendingLabel={t.common.saving}>
          {t.common.save}
        </SubmitButton>
      </div>
    </form>
  );
}

export function PasswordForm() {
  const { t } = useI18n();
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await changePassword(prev, fd);
    setKey((k) => k + 1);
    return result;
  }, null);
  const fe = state?.fieldErrors ?? {};
  return (
    <form key={key} action={action} className="space-y-4 p-5">
      <Field label={t.account.currentPassword} htmlFor="current_password" error={fe.current_password}>
        <PasswordInput id="current_password" name="current_password" required autoComplete="current-password" />
      </Field>
      <Field label={t.account.newPassword} htmlFor="new_password" hint={t.users.passwordHint} error={fe.new_password}>
        <PasswordInput id="new_password" name="new_password" required minLength={8} autoComplete="new-password" />
      </Field>
      <Field label={t.account.confirmPassword} htmlFor="confirm_password" error={fe.confirm_password}>
        <PasswordInput id="confirm_password" name="confirm_password" required minLength={8} autoComplete="new-password" />
      </Field>
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton variant="dark" pendingLabel={t.common.saving}>
          {t.account.changePassword}
        </SubmitButton>
      </div>
    </form>
  );
}
