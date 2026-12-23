import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { isPlaceholderEmail } from "@/lib/data";
import { setLocale } from "@/lib/actions/session";
import { Avatar, Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Trash2 } from "lucide-react";
import { ConfirmSubmit } from "@/components/ui/client";
import { fmt } from "@/lib/i18n/config";
import { createClient } from "@/lib/supabase/server";
import { MAX_CLIENT_TEAMMATES, listClientTeammates } from "@/lib/client-team";
import { removeTeammateAction } from "./actions";
import { AvatarForm, NotifyForm, PasswordForm, ProfileForm, TeammateForm } from "./forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.account.title };
}

export default async function AccountPage() {
  const user = await requireUser();
  const { locale, t } = await getI18n();

  // Clients see and manage the logins of their own account.
  let team: Awaited<ReturnType<typeof listClientTeammates>> | null = null;
  if (user.role === "client") {
    const supabase = await createClient();
    const { data } = await supabase.from("client_members").select("client_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (data) team = await listClientTeammates(data.client_id as string);
  }
  const invited = team?.filter((m) => m.addedByClient).length ?? 0;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.account.title} description={t.account.subtitle} />

      <Card className="mb-6 flex items-center gap-4 p-5">
        <Avatar name={user.full_name || "?"} size={56} color="#E31B22" src={user.avatar_url} />
        <div className="min-w-0">
          <p className="truncate text-lg font-bold">{user.full_name}</p>
          <p className="truncate text-sm text-muted">
            {!isPlaceholderEmail(user.email) && <span className="ltr-text">{user.email}</span>}
            {user.username && (
              <span className="ltr-text">
                {!isPlaceholderEmail(user.email) ? " · " : ""}@{user.username}
              </span>
            )}
          </p>
        </div>
        <Badge tone="dark" className="ms-auto">
          {t.roles[user.role]}
        </Badge>
      </Card>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t.account.photo} />
            <AvatarForm name={user.full_name} src={user.avatar_url} />
          </Card>
          <Card>
            <CardHeader title={t.account.profile} />
            <ProfileForm profile={user} showJobTitle={user.role !== "client"} />
          </Card>
          <Card>
            <CardHeader title={t.account.notifyTitle} description={t.account.notifyHint} />
            <NotifyForm
              email={user.notify_email ?? ""}
              on={user.email_notifications ?? true}
              loginEmail={user.email && !user.email.endsWith(`@${process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com"}`) ? user.email : null}
            />
          </Card>
          <Card>
            <CardHeader title={t.account.language} />
            <form action={setLocale} className="flex gap-2 p-5">
              {(["ar", "en"] as const).map((l) => (
                <button
                  key={l}
                  type="submit"
                  name="locale"
                  value={l}
                  className={cn(
                    "flex-1 rounded-lg border px-4 py-3 text-sm font-semibold transition-colors",
                    locale === l ? "border-ink bg-ink text-white" : "border-line bg-panel text-ink hover:bg-canvas",
                  )}
                >
                  {l === "ar" ? t.account.arabic : t.account.english}
                </button>
              ))}
            </form>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="self-start">
            <CardHeader title={t.account.changePassword} />
            <PasswordForm />
          </Card>
          {team && (
            <Card>
              <CardHeader title={t.account.team} description={`${t.account.teamHint} ${fmt(t.account.teamCount, { count: invited })}`} />
              <ul className="divide-y divide-line border-t border-line">
                {team.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={m.full_name || "?"} size={36} color={m.id === user.id ? "#E31B22" : "#111111"} src={m.avatar_url} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate text-sm font-semibold">
                        {m.full_name}
                        {m.id === user.id && <Badge>{t.account.teamYou}</Badge>}
                        {!m.is_active && <Badge tone="amber">{t.users.disabled}</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {m.username && <span className="ltr-text">@{m.username}</span>}
                        {!m.addedByClient && m.id !== user.id && <> · {t.account.teamByAgency}</>}
                      </p>
                    </div>
                    {m.addedByClient && m.id !== user.id && (
                      <form action={removeTeammateAction}>
                        <input type="hidden" name="user_id" value={m.id} />
                        <ConfirmSubmit
                          variant="ghost"
                          size="sm"
                          message={fmt(t.account.teamRemoveConfirm, { name: m.full_name })}
                          title={t.account.teamRemove}
                          aria-label={t.account.teamRemove}
                        >
                          <Trash2 size={15} />
                        </ConfirmSubmit>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
              <TeammateForm disabled={invited >= MAX_CLIENT_TEAMMATES} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
