"use client";

import { useActionState, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, Loader2, UserPlus } from "lucide-react";
import type { FormState } from "@/lib/types";
import { Avatar, Button, Field, Input } from "@/components/ui";
import { FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import type { Profile } from "@/lib/types";
import { addTeammateAction, changePassword, updateAvatarAction, updateNotifyAction, updateProfile } from "./actions";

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

/** Picks an image, crops it to a centered square and stores a small JPEG. */
async function toAvatarDataUrl(file: File, size = 256): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function AvatarForm({ name, src }: { name: string; src: string | null }) {
  const { t } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(dataUrl: string | null) {
    setBusy(true);
    setError(null);
    const res = await updateAvatarAction(dataUrl);
    setBusy(false);
    if (!res.ok) setError(res.error ?? t.common.unexpectedError);
    else router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-4 p-5">
      <Avatar name={name || "?"} size={72} color="#E31B22" src={src} />
      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
            {t.account.photoChange}
          </Button>
          {src && (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => save(null)}>
              {t.account.photoRemove}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted">{t.account.photoHint}</p>
        {error && <p className="text-xs font-medium text-brand-dark">{error}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        hidden
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return setError(t.account.photoInvalid);
          try {
            await save(await toAvatarDataUrl(file));
          } catch {
            setBusy(false);
            setError(t.account.photoInvalid);
          }
        }}
      />
    </div>
  );
}

export function TeammateForm({ disabled }: { disabled: boolean }) {
  const { t } = useI18n();
  const [key, setKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const res = await addTeammateAction(prev, fd);
    if (res?.ok) setKey((k) => k + 1);
    return res;
  }, null);
  const fe = state?.fieldErrors ?? {};
  const v = state?.values ?? {};
  if (disabled) return <p className="border-t border-line px-5 py-4 text-sm text-muted">{t.account.teamFull}</p>;
  return (
    <form key={key} action={action} className="space-y-4 border-t border-line p-5">
      <Field label={t.users.fullName} htmlFor="tm_name" error={fe.full_name}>
        <Input id="tm_name" name="full_name" required defaultValue={v.full_name} />
      </Field>
      <Field label={t.users.username} htmlFor="tm_username" hint={t.users.usernameHint} error={fe.username}>
        <Input id="tm_username" name="username" required dir="ltr" className="ltr-text" autoComplete="off" pattern="[a-zA-Z0-9._\-]{3,32}" defaultValue={v.username} />
      </Field>
      <Field label={t.users.password} htmlFor="tm_password" hint={t.account.teamShare} error={fe.password}>
        <PasswordInput id="tm_password" name="password" withGenerator required minLength={8} autoComplete="new-password" />
      </Field>
      <FormMessage state={state} />
      <div className="flex justify-end">
        <SubmitButton pendingLabel={t.common.saving}>
          <UserPlus size={15} />
          {t.account.teamAdd}
        </SubmitButton>
      </div>
    </form>
  );
}

export function NotifyForm({ email, on, loginEmail }: { email: string; on: boolean; loginEmail: string | null }) {
  const { t } = useI18n();
  const [state, action] = useActionState(updateNotifyAction, null);
  return (
    <form action={action} className="space-y-4 p-5">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="email_notifications" defaultChecked={on} className="size-4 accent-[#E31B22]" />
        {t.account.notifyOn}
      </label>
      <Field
        label={t.account.notifyEmail}
        htmlFor="notify_email"
        error={state?.fieldErrors?.notify_email}
        hint={loginEmail ? t.account.notifyEmailHint.replace("{email}", loginEmail) : t.account.notifyEmailRequired}
      >
        <Input id="notify_email" name="notify_email" type="email" dir="ltr" defaultValue={email} placeholder={loginEmail ?? "name@company.com"} />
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
