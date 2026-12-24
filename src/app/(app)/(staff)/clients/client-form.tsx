"use client";

import { useActionState, useState } from "react";
import { Card, CardHeader, Field, Input, Select, ButtonLink } from "@/components/ui";
import { FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { RESULT_KEYS } from "@/lib/reports/result-types";
import { useI18n } from "@/lib/i18n/client";
import { CLIENT_STATUSES, type Client, type FormState } from "@/lib/types";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function ClientForm({ action, client, cancelHref }: { action: Action; client?: Client; cancelHref: string }) {
  const { t } = useI18n();
  const [state, formAction] = useActionState(action, null);
  const [color, setColor] = useState(client?.brand_color ?? "#111111");
  const err = (k: string) => (state?.fieldErrors?.[k] ? state.error : undefined);

  return (
    <form action={formAction} className="space-y-6">
      {client && <input type="hidden" name="id" value={client.id} />}

      <Card>
        <CardHeader title={t.clients.sectionBasics} />
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <Field label={t.clients.name} htmlFor="name" error={err("name")}>
            <Input id="name" name="name" required defaultValue={client?.name} dir="ltr" />
          </Field>
          <Field label={t.clients.nameAr} htmlFor="name_ar" optional={t.common.optional}>
            <Input id="name_ar" name="name_ar" defaultValue={client?.name_ar ?? ""} dir="rtl" />
          </Field>
          <Field label={t.clients.industry} htmlFor="industry" optional={t.common.optional}>
            <Input id="industry" name="industry" defaultValue={client?.industry ?? ""} />
          </Field>
          <Field label={t.clients.status} htmlFor="status">
            <Select id="status" name="status" defaultValue={client?.status ?? "onboarding"}>
              {CLIENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t.status[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.clients.website} htmlFor="website" optional={t.common.optional}>
            <Input id="website" name="website" type="url" placeholder="https://" defaultValue={client?.website ?? ""} dir="ltr" />
          </Field>
          <Field label={t.clients.logoUrl} htmlFor="logo_url" optional={t.common.optional} error={err("logo_url")}>
            <Input id="logo_url" name="logo_url" type="url" placeholder="https://" defaultValue={client?.logo_url ?? ""} dir="ltr" />
          </Field>
          <Field label={t.clients.brandColor} htmlFor="brand_color_picker" optional={t.common.optional}>
            <div className="flex gap-2">
              <Input
                id="brand_color_picker"
                type="color"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-14 cursor-pointer"
              />
              <Input name="brand_color" value={color} onChange={(e) => setColor(e.target.value)} dir="ltr" className="ltr-text" />
            </div>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title={t.clients.sectionContract} />
        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <Field label={t.clients.contractStart} htmlFor="contract_start" optional={t.common.optional}>
            <Input id="contract_start" name="contract_start" type="date" defaultValue={client?.contract_start ?? ""} />
          </Field>
          <Field label={t.clients.monthlyBudget} htmlFor="monthly_budget" optional={t.common.optional}>
            <Input
              id="monthly_budget"
              name="monthly_budget"
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              defaultValue={client?.monthly_budget ?? ""}
              dir="ltr"
            />
          </Field>
          <Field label={t.clients.currency} htmlFor="currency">
            <Select id="currency" name="currency" defaultValue={client?.currency ?? "SAR"}>
              {["SAR", "EGP", "AED", "KWD", "QAR", "USD", "EUR"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title={t.clients.sectionTargets} description={t.clients.targetsHint} />
        <div className="grid gap-5 p-5 sm:grid-cols-2">
          <Field label={t.clients.targetType} htmlFor="target_result_type" optional={t.common.optional} hint={t.clients.targetTypeHint}>
            <Select id="target_result_type" name="target_result_type" defaultValue={client?.target_result_type ?? ""}>
              <option value="">{t.clients.targetTypeAll}</option>
              {RESULT_KEYS.map((k) => (
                <option key={k} value={k}>
                  {t.reports.resultTypes[k]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t.clients.targetResults} htmlFor="target_results" optional={t.common.optional}>
            <Input id="target_results" name="target_results" type="number" min="1" step="1" inputMode="numeric" dir="ltr" defaultValue={client?.target_results ?? ""} />
          </Field>
          <Field label={t.clients.targetCpr} htmlFor="target_cpr" optional={t.common.optional}>
            <Input id="target_cpr" name="target_cpr" type="number" min="0.01" step="0.01" inputMode="decimal" dir="ltr" defaultValue={client?.target_cpr ?? ""} />
          </Field>
          <Field label={t.clients.targetLabel} htmlFor="target_label" optional={t.common.optional}>
            <Input id="target_label" name="target_label" maxLength={60} placeholder={t.clients.targetLabelPlaceholder} defaultValue={client?.target_label ?? ""} />
          </Field>
        </div>
      </Card>

      <Card>
        <CardHeader title={t.clients.sectionContact} />
        <div className="grid gap-5 p-5 sm:grid-cols-3">
          <Field label={t.clients.contactName} htmlFor="contact_name" optional={t.common.optional}>
            <Input id="contact_name" name="contact_name" defaultValue={client?.contact_name ?? ""} />
          </Field>
          <Field label={t.clients.contactEmail} htmlFor="contact_email" optional={t.common.optional}>
            <Input id="contact_email" name="contact_email" type="email" defaultValue={client?.contact_email ?? ""} dir="ltr" />
          </Field>
          <Field label={t.clients.contactPhone} htmlFor="contact_phone" optional={t.common.optional}>
            <Input id="contact_phone" name="contact_phone" type="tel" defaultValue={client?.contact_phone ?? ""} dir="ltr" />
          </Field>
        </div>
      </Card>

      {!client && (
        <Card>
          <CardHeader title={t.clients.sectionLogin} description={t.clients.sectionLoginHint} />
          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <Field label={t.users.username} htmlFor="login_username" optional={t.common.optional} hint={t.users.usernameHint} error={state?.fieldErrors?.login_username}>
              <Input id="login_username" name="login_username" dir="ltr" className="ltr-text" autoComplete="off" pattern="[a-zA-Z0-9._\-]{3,32}" defaultValue={state?.values?.login_username} />
            </Field>
            <Field label={t.users.password} htmlFor="login_password" optional={t.common.optional} hint={t.users.passwordHint} error={state?.fieldErrors?.login_password}>
              <PasswordInput id="login_password" name="login_password" withGenerator minLength={8} autoComplete="new-password" />
            </Field>
          </div>
        </Card>
      )}

      <FormMessage state={state} />
      <div className="flex justify-end gap-2">
        <ButtonLink href={cancelHref} variant="secondary">
          {t.common.cancel}
        </ButtonLink>
        <SubmitButton pendingLabel={t.common.saving}>{client ? t.common.save : t.common.create}</SubmitButton>
      </div>
    </form>
  );
}
