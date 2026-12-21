import type { Metadata } from "next";
import { Power, Users } from "lucide-react";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { formatRelative } from "@/lib/i18n/config";
import { getLastSignIns, isPlaceholderEmail, listStaff } from "@/lib/data";
import { setStaffRole, setUserActive } from "@/lib/actions/users";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { CreateStaffForm } from "./create-staff-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.team.title };
}

export default async function TeamPage() {
  const me = await requireAdmin();
  const { locale, t } = await getI18n();
  const [staff, lastSignIns] = await Promise.all([listStaff(), getLastSignIns()]);

  return (
    <>
      <PageHeader title={t.team.title} description={t.team.subtitle} />
      <div className="grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card className="overflow-hidden">
          {staff.length === 0 ? (
            <EmptyState icon={<Users size={20} />} title={t.team.empty} />
          ) : (
            <ul className="divide-y divide-line">
              {staff.map((s) => {
                const isMe = s.id === me.id;
                const last = lastSignIns[s.id];
                return (
                  <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <Avatar name={s.full_name || "?"} size={40} color={s.is_active ? (s.role === "admin" ? "#E31B22" : "#111111") : "#9a9a9a"} />
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                        {s.full_name}
                        {isMe && <Badge>{t.common.you}</Badge>}
                        {!s.is_active && <Badge tone="amber">{t.users.disabled}</Badge>}
                      </p>
                      <p className="truncate text-xs text-muted">
                        {[s.job_title, !isPlaceholderEmail(s.email) ? s.email : s.username && `@${s.username}`].filter(Boolean).join(" · ")}
                      </p>
                      <p className="mt-0.5 text-[11px] text-subtle">
                        {t.team.clientsCount}: {s.role === "admin" ? t.common.all : s.client_members.length} · {t.users.lastSignIn}:{" "}
                        {last ? formatRelative(last, locale, t.time.justNow) : t.users.never}
                      </p>
                    </div>
                    {isMe ? (
                      <Badge tone="dark">{t.roles[s.role]}</Badge>
                    ) : (
                      <div className="flex items-center gap-1">
                        <form action={setStaffRole} className="flex rounded-lg border border-line p-0.5">
                          <input type="hidden" name="user_id" value={s.id} />
                          {(["team", "admin"] as const).map((r) => (
                            <button
                              key={r}
                              name="role"
                              value={r}
                              type="submit"
                              disabled={s.role === r}
                              className={
                                s.role === r
                                  ? "rounded-md bg-ink px-2.5 py-1 text-xs font-semibold text-white"
                                  : "rounded-md px-2.5 py-1 text-xs font-semibold text-muted hover:text-ink"
                              }
                            >
                              {t.roles[r]}
                            </button>
                          ))}
                        </form>
                        <form action={setUserActive}>
                          <input type="hidden" name="user_id" value={s.id} />
                          <input type="hidden" name="active" value={String(!s.is_active)} />
                          <Button
                            variant="ghost"
                            size="sm"
                            type="submit"
                            title={s.is_active ? t.users.disable : t.users.enable}
                            aria-label={s.is_active ? t.users.disable : t.users.enable}
                          >
                            <Power size={15} className={s.is_active ? "" : "text-emerald-600"} />
                          </Button>
                        </form>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card className="self-start">
          <CardHeader title={t.team.add} />
          <CreateStaffForm />
        </Card>
      </div>
    </>
  );
}
