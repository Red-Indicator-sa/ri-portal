"use client";

import { useActionState, useState } from "react";
import type { FormState } from "@/lib/types";
import { UserPlus } from "lucide-react";
import { Field, Input, Select } from "@/components/ui";
import { FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import { createStaffUser } from "@/lib/actions/users";

export function CreateStaffForm() {
  const { t } = useI18n();
  const [passwordKey, setPasswordKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await createStaffUser(prev, fd);
    if (result?.ok) setPasswordKey((k) => k + 1);
    return result;
  }, null);
  const fe = state?.fieldErrors ?? {};
  const v = state?.values ?? {};

  return (
    <form action={action} className="space-y-4 p-5">
      <Field label={t.users.fullName} htmlFor="st_name" error={fe.full_name}>
        <Input id="st_name" name="full_name" required defaultValue={v.full_name} />
      </Field>
      <Field label={t.users.jobTitle} htmlFor="st_title" optional={t.common.optional}>
        <Input id="st_title" name="job_title" defaultValue={v.job_title} />
      </Field>
      <Field label={t.users.email} htmlFor="st_email" error={fe.email}>
        <Input id="st_email" name="email" type="email" required dir="ltr" autoComplete="off" defaultValue={v.email} />
      </Field>
      <Field label={t.users.username} htmlFor="st_username" optional={t.common.optional} hint={t.users.usernameHint} error={fe.username}>
        <Input id="st_username" name="username" dir="ltr" className="ltr-text" autoComplete="off" pattern="[a-zA-Z0-9._\-]{3,32}" defaultValue={v.username} />
      </Field>
      <Field label={t.users.role} htmlFor="st_role">
        <Select id="st_role" name="role" defaultValue={v.role ?? "team"} key={v.role ?? "team"}>
          <option value="team">{t.roles.team}</option>
          <option value="admin">{t.roles.admin}</option>
        </Select>
      </Field>
      <Field label={t.users.password} htmlFor="st_password" hint={t.users.passwordHint} error={fe.password}>
        <PasswordInput key={passwordKey} id="st_password" name="password" withGenerator required minLength={8} autoComplete="new-password" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton className="w-full" pendingLabel={t.common.saving}>
        <UserPlus size={15} />
        {t.team.add}
      </SubmitButton>
    </form>
  );
}
