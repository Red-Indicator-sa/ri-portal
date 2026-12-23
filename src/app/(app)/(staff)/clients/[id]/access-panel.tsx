"use client";

import { useActionState, useState } from "react";
import { KeyRound, Star, Trash2, UserPlus, Power } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { ConfirmSubmit, FormMessage, PasswordInput, SubmitButton } from "@/components/ui/client";
import { useI18n } from "@/lib/i18n/client";
import { formatRelative } from "@/lib/i18n/config";
import { createClientLogin, deleteUserAction, resetUserPassword, setUserActive } from "@/lib/actions/users";
import { assignTeamMember, removeMember, toggleLead } from "../actions";
import type { MemberRow } from "@/lib/data";
import type { FormState, Role } from "@/lib/types";

type Props = {
  clientId: string;
  isAdmin: boolean;
  team: MemberRow[];
  logins: MemberRow[];
  available: { id: string; full_name: string; role: Role }[];
  lastSignIns: Record<string, string | null>;
  loginDomain: string;
};

export function AccessPanel({ clientId, isAdmin, team, logins, available, lastSignIns, loginDomain }: Props) {
  const { t, locale } = useI18n();

  const lastSeen = (id: string) => {
    const v = lastSignIns[id];
    if (!isAdmin) return null;
    return `${t.users.lastSignIn}: ${v ? formatRelative(v, locale, t.time.justNow) : t.users.never}`;
  };
  const realEmail = (email?: string | null) => (email && !email.toLowerCase().endsWith(`@${loginDomain}`) ? email : null);

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* -------------------------------------------------- Team */}
      <Card>
        <CardHeader title={t.clientPage.assignedTeam} />
        {team.length === 0 ? (
          <p className="p-5 text-sm text-muted">{t.clientPage.noTeam}</p>
        ) : (
          <ul className="divide-y divide-line">
            {team.map((m) => (
              <li key={m.user_id} className="flex items-center gap-3 px-5 py-3">
                <Avatar name={m.profile?.full_name ?? "?"} size={36} color={m.is_lead ? "#E31B22" : "#111111"} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 truncate text-sm font-semibold">
                    {m.profile?.full_name}
                    {m.is_lead && <Badge tone="red">{t.clientPage.lead}</Badge>}
                  </p>
                  <p className="truncate text-xs text-muted">{m.profile?.job_title || t.roles[m.profile?.role ?? "team"]}</p>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1">
                    <form action={toggleLead}>
                      <input type="hidden" name="client_id" value={clientId} />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <input type="hidden" name="lead" value={String(!m.is_lead)} />
                      <Button
                        variant="ghost"
                        size="sm"
                        type="submit"
                        title={m.is_lead ? t.clientPage.unsetLead : t.clientPage.makeLead}
                        aria-label={m.is_lead ? t.clientPage.unsetLead : t.clientPage.makeLead}
                      >
                        <Star size={15} className={m.is_lead ? "fill-brand text-brand" : ""} />
                      </Button>
                    </form>
                    <form action={removeMember}>
                      <input type="hidden" name="client_id" value={clientId} />
                      <input type="hidden" name="user_id" value={m.user_id} />
                      <Button variant="ghost" size="sm" type="submit" title={t.common.remove} aria-label={t.common.remove}>
                        <Trash2 size={15} />
                      </Button>
                    </form>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {isAdmin && (
          <form action={assignTeamMember} className="flex gap-2 border-t border-line p-4">
            <input type="hidden" name="client_id" value={clientId} />
            {available.length === 0 ? (
              <p className="text-xs text-muted">{t.clientPage.allAssigned}</p>
            ) : (
              <>
                <Select name="user_id" required defaultValue="" className="flex-1" aria-label={t.clientPage.assignTeam}>
                  <option value="" disabled>
                    {t.clientPage.selectMember}
                  </option>
                  {available.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.full_name} · {t.roles[s.role]}
                    </option>
                  ))}
                </Select>
                <SubmitButton variant="dark">
                  <UserPlus size={15} />
                  {t.clientPage.assign}
                </SubmitButton>
              </>
            )}
          </form>
        )}
      </Card>

      {/* -------------------------------------------------- Client logins */}
      <div className="space-y-6">
        <Card>
          <CardHeader title={t.clientPage.clientLogins} />
          {logins.length === 0 ? (
            <p className="p-5 text-sm text-muted">{t.clientPage.noLogins}</p>
          ) : (
            <ul className="divide-y divide-line">
              {logins.map((m) => (
                <LoginRow
                  key={m.user_id}
                  member={m}
                  clientId={clientId}
                  isAdmin={isAdmin}
                  lastSeen={lastSeen(m.user_id)}
                  email={realEmail(m.profile?.email)}
                />
              ))}
            </ul>
          )}
        </Card>

        {isAdmin && <CreateLoginForm clientId={clientId} />}
      </div>
    </div>
  );
}

function LoginRow({
  member,
  clientId,
  isAdmin,
  lastSeen,
  email,
}: {
  member: MemberRow;
  clientId: string;
  isAdmin: boolean;
  lastSeen: string | null;
  email: string | null;
}) {
  const { t } = useI18n();
  const [resetOpen, setResetOpen] = useState(false);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await resetUserPassword(prev, fd);
    if (result?.ok) setResetOpen(false);
    return result;
  }, null);
  const p = member.profile;
  const active = p?.is_active ?? false;

  return (
    <li className="px-5 py-3">
      <div className="flex items-center gap-3">
        <Avatar name={p?.full_name ?? "?"} size={36} color={active ? "#111111" : "#9a9a9a"} />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate text-sm font-semibold">
            {p?.full_name}
            {!active && <Badge>{t.users.disabled}</Badge>}
          </p>
          <p className="truncate text-xs text-muted">
            {[p?.username && <span key="u" className="ltr-text">@{p.username}</span>, email && <span key="e" className="ltr-text">{email}</span>]
              .filter(Boolean)
              .reduce<React.ReactNode[]>((acc, el, i) => (i ? [...acc, " · ", el] : [el]), [])}
          </p>
          {lastSeen && <p className="mt-0.5 text-[11px] text-subtle">{lastSeen}</p>}
        </div>
        {isAdmin && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={() => setResetOpen((o) => !o)}
              title={t.clientPage.resetPassword}
              aria-label={t.clientPage.resetPassword}
            >
              <KeyRound size={15} />
            </Button>
            <form action={setUserActive}>
              <input type="hidden" name="user_id" value={member.user_id} />
              <input type="hidden" name="client_id" value={clientId} />
              <input type="hidden" name="active" value={String(!active)} />
              <Button
                variant="ghost"
                size="sm"
                type="submit"
                title={active ? t.users.disable : t.users.enable}
                aria-label={active ? t.users.disable : t.users.enable}
              >
                <Power size={15} className={active ? "" : "text-emerald-600"} />
              </Button>
            </form>
            <form action={deleteUserAction}>
              <input type="hidden" name="client_id" value={clientId} />
              <input type="hidden" name="user_id" value={member.user_id} />
              <ConfirmSubmit
                variant="ghost"
                size="sm"
                message={t.users.deleteConfirm.replace("{name}", p?.full_name ?? "")}
                title={t.users.deleteAccount}
                aria-label={t.users.deleteAccount}
              >
                <Trash2 size={15} />
              </ConfirmSubmit>
            </form>
          </div>
        )}
      </div>
      {resetOpen && (
        <form action={action} className="mt-3 space-y-2 rounded-lg bg-canvas p-3">
          <input type="hidden" name="user_id" value={member.user_id} />
          <label className="text-xs font-medium">{t.clientPage.newPassword}</label>
          <div className="flex gap-2">
            <div className="flex-1">
              <PasswordInput name="password" withGenerator required minLength={8} autoComplete="new-password" />
            </div>
            <SubmitButton variant="dark">{t.common.save}</SubmitButton>
          </div>
        </form>
      )}
      <div className="mt-2 empty:hidden">
        <FormMessage state={state} />
      </div>
    </li>
  );
}

function CreateLoginForm({ clientId }: { clientId: string }) {
  const { t } = useI18n();
  const [passwordKey, setPasswordKey] = useState(0);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await createClientLogin(prev, fd);
    if (result?.ok) setPasswordKey((k) => k + 1);
    return result;
  }, null);
  const fe = state?.fieldErrors ?? {};
  const v = state?.values ?? {};

  return (
    <Card>
      <CardHeader title={t.clientPage.createLogin} description={t.clientPage.createLoginHint} />
      <form action={action} className="grid gap-4 p-5 sm:grid-cols-2">
        <input type="hidden" name="client_id" value={clientId} />
        <Field label={t.users.fullName} htmlFor="cl_name" error={fe.full_name} className="sm:col-span-2">
          <Input id="cl_name" name="full_name" required defaultValue={v.full_name} />
        </Field>
        <Field label={t.users.username} htmlFor="cl_username" hint={t.users.usernameHint} error={fe.username}>
          <Input id="cl_username" name="username" dir="ltr" className="ltr-text" autoComplete="off" pattern="[a-zA-Z0-9._\-]{3,32}" defaultValue={v.username} />
        </Field>
        <Field label={t.users.emailOptional} htmlFor="cl_email" error={fe.email}>
          <Input id="cl_email" name="email" type="email" dir="ltr" autoComplete="off" defaultValue={v.email} />
        </Field>
        <Field label={t.users.password} htmlFor="cl_password" hint={t.users.passwordHint} error={fe.password} className="sm:col-span-2">
          <PasswordInput key={passwordKey} id="cl_password" name="password" withGenerator required minLength={8} autoComplete="new-password" />
        </Field>
        <div className="space-y-3 sm:col-span-2">
          <FormMessage state={state} />
          <div className="flex justify-end">
            <SubmitButton pendingLabel={t.common.saving}>
              <UserPlus size={15} />
              {t.clientPage.createLogin}
            </SubmitButton>
          </div>
        </div>
      </form>
    </Card>
  );
}
