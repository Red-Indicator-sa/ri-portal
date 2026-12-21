import type { Metadata } from "next";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { isPlaceholderEmail } from "@/lib/data";
import { setLocale } from "@/lib/actions/session";
import { Avatar, Badge, Card, CardHeader, PageHeader } from "@/components/ui";
import { cn } from "@/lib/cn";
import { PasswordForm, ProfileForm } from "./forms";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.account.title };
}

export default async function AccountPage() {
  const user = await requireUser();
  const { locale, t } = await getI18n();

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
            <CardHeader title={t.account.profile} />
            <ProfileForm profile={user} showJobTitle={user.role !== "client"} />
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
        <Card className="self-start">
          <CardHeader title={t.account.changePassword} />
          <PasswordForm />
        </Card>
      </div>
    </div>
  );
}
