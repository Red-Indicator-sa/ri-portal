import type { Metadata } from "next";
import Link from "next/link";
import { Building2, Plus, Rocket, UserRound, Users } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n/config";
import { getActivity, getDashboardStats, listClients, teamOf } from "@/lib/data";
import { ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { ActivityFeed, ClientLogo, StatusBadge, clientName } from "@/components/app/bits";
import { listPosts, withCovers } from "@/lib/content";
import { PostRow } from "@/components/content/bits";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.dashboard.title };
}

function Stat({ label, value, icon }: { label: string; value: number; icon: React.ReactNode }) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className="grid size-8 place-items-center rounded-lg bg-canvas text-ink-2">{icon}</span>
      </div>
      <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums">{value}</p>
    </Card>
  );
}

export default async function DashboardPage() {
  const user = await requireStaff();
  const { locale, t } = await getI18n();
  const [stats, activity, clients, attention] = await Promise.all([
    getDashboardStats(),
    getActivity({ limit: 12 }),
    listClients(),
    listPosts({ statuses: ["changes_requested"], limit: 8 }).then(withCovers),
  ]);

  // Team members see their own clients; admins see the ones they lead first.
  const mine = clients
    .filter((c) => c.status !== "archived")
    .filter((c) => user.role === "team" || c.client_members.some((m) => m.user_id === user.id))
    .slice(0, 6);

  const firstName = (user.full_name || "").split(" ")[0];

  return (
    <>
      <PageHeader
        title={fmt(t.dashboard.greeting, { name: firstName })}
        description={t.dashboard.subtitle}
        actions={
          user.role === "admin" && (
            <ButtonLink href="/clients/new">
              <Plus size={16} />
              {t.dashboard.newClient}
            </ButtonLink>
          )
        }
      />

      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label={t.dashboard.activeClients} value={stats.active} icon={<Building2 size={16} />} />
        <Stat label={t.dashboard.onboarding} value={stats.onboarding} icon={<Rocket size={16} />} />
        <Stat label={t.dashboard.teamMembers} value={stats.staff} icon={<Users size={16} />} />
        <Stat label={t.dashboard.clientUsers} value={stats.clientUsers} icon={<UserRound size={16} />} />
      </div>

      {attention.length > 0 && (
        <Card className="mb-6 border-red-200">
          <CardHeader
            title={`${t.content.needsAttention} · ${t.content.changesRequested}`}
            action={
              <Link href="/content" className="text-xs font-semibold text-muted hover:text-brand">
                {t.common.viewAll}
              </Link>
            }
          />
          <div className="divide-y divide-line">
            {attention.map((p) => (
              <PostRow key={p.id} post={p} href={`/content/${p.id}`} t={t} locale={locale} showClient />
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
        <Card>
          <CardHeader
            title={t.dashboard.myClients}
            action={
              <Link href="/clients" className="text-xs font-semibold text-muted hover:text-brand">
                {t.common.viewAll}
              </Link>
            }
          />
          {mine.length === 0 ? (
            <EmptyState icon={<Building2 size={20} />} title={t.dashboard.noClients} />
          ) : (
            <ul className="divide-y divide-line">
              {mine.map((c) => {
                const lead = teamOf(c).find((m) => m.is_lead)?.profile?.full_name;
                return (
                  <li key={c.id}>
                    <Link href={`/clients/${c.id}`} className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-canvas/60">
                      <ClientLogo client={c} size={38} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{clientName(c, locale)}</p>
                        <p className="truncate text-xs text-muted">{[c.industry, lead].filter(Boolean).join(" · ") || "—"}</p>
                      </div>
                      <StatusBadge status={c.status} t={t} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={t.dashboard.recentActivity} />
          <ActivityFeed entries={activity} t={t} locale={locale} showClient markInternal emptyText={t.dashboard.noActivity} />
        </Card>
      </div>
    </>
  );
}
