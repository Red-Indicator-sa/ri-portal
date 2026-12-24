import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, Building2, Clock, Hourglass, Inbox, Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatMoney, formatNumber, formatRelative, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import { getActivity, listClients } from "@/lib/data";
import { Badge, ButtonLink, Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { ActivityFeed, ClientLogo, clientName } from "@/components/app/bits";
import { accountHealth, paceTone, type AccountHealth } from "@/lib/health";
import { staffQueue, type QueueItem } from "@/lib/queue";
import { zonedDayKey } from "@/lib/time";
import { cn } from "@/lib/cn";
import type { Client } from "@/lib/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.dashboard.title };
}

function Stat({ label, value, icon, tone }: { label: string; value: number; icon: React.ReactNode; tone?: "red" | "amber" }) {
  return (
    <Card className={cn("p-5", tone === "red" && value > 0 && "border-red-200", tone === "amber" && value > 0 && "border-amber-200")}>
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted">{label}</span>
        <span className={cn("grid size-8 place-items-center rounded-lg bg-canvas text-ink-2", tone === "red" && value > 0 && "bg-brand-soft text-brand", tone === "amber" && value > 0 && "bg-amber-50 text-amber-700")}>{icon}</span>
      </div>
      <p className="mt-3 text-3xl font-extrabold tracking-tight tabular-nums">{value}</p>
    </Card>
  );
}

function Queue({ items, total, t, locale }: { items: QueueItem[]; total: number; t: Dictionary; locale: Locale }) {
  return (
    <Card>
      <CardHeader title={`${t.queue.title}${total ? ` · ${total}` : ""}`} description={t.queue.subtitle} />
      {items.length === 0 ? (
        <p className="px-5 pb-6 text-sm text-muted">{t.queue.empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((i) => (
            <li key={i.key}>
              <Link href={i.href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas/60">
                {i.client && <ClientLogo client={i.client} size={32} />}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{i.title}</p>
                  <p className="truncate text-xs text-muted">
                    <span className={cn("font-semibold", i.kind === "request" ? "text-brand" : i.kind === "ideaProduce" ? "text-emerald-700" : "text-amber-700")}>
                      {t.queue[i.kind as "request" | "changes" | "ideaChanges" | "ideaProduce"]}
                    </span>
                    {i.client && ` · ${clientName(i.client, locale)}`} · {formatRelative(i.at, locale, t.time.justNow)}
                  </p>
                </div>
                <ArrowLeft size={15} className="shrink-0 text-subtle ltr:rotate-180" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const LEVEL_TONE = { good: "green", watch: "amber", risk: "red" } as const;
const BAR = { good: "bg-emerald-500", warn: "bg-amber-500", bad: "bg-brand", none: "bg-ink/40" } as const;

function HealthTable({ rows, clients, t, locale }: { rows: AccountHealth[]; clients: Client[]; t: Dictionary; locale: Locale }) {
  const byId = new Map(clients.map((c) => [c.id, c]));
  const order = { risk: 0, watch: 1, good: 2 };
  const sorted = [...rows].sort((a, b) => order[a.level] - order[b.level] || b.onUs - a.onUs);
  const th = "px-4 py-2.5 text-start text-[11px] font-semibold uppercase tracking-wide text-muted whitespace-nowrap";
  return (
    <Card className="overflow-hidden">
      <CardHeader title={t.health.title} description={t.health.subtitle} />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-y border-line bg-canvas">
            <tr>
              <th className={th}>{t.health.client}</th>
              <th className={th}>{t.health.pacing}</th>
              <th className={th}>{t.health.results}</th>
              <th className={cn(th, "text-center")}>{t.health.onUs}</th>
              <th className={cn(th, "text-center")}>{t.health.onClient}</th>
              <th className={th}>{t.health.lastActivity}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {sorted.map((r) => {
              const c = byId.get(r.clientId)!;
              const p = r.goals.pacing;
              const pt = paceTone(p?.pace ?? null);
              const res = r.goals.results;
              const ratio = res && res.projected != null ? res.projected / res.target : null;
              const rt = ratio === null ? "none" : ratio >= 0.95 ? "good" : ratio >= 0.7 ? "warn" : "bad";
              return (
                <tr key={r.clientId} className="align-top hover:bg-canvas/60">
                  <td className="px-4 py-3">
                    <Link href={`/clients/${c.id}`} className="flex items-center gap-3 font-semibold hover:text-brand">
                      <ClientLogo client={c} size={32} />
                      <span className="min-w-0">
                        <span className="block truncate">{clientName(c, locale)}</span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-1">
                          <Badge tone={LEVEL_TONE[r.level]}>{t.health.level[r.level]}</Badge>
                          {r.reasons.slice(0, 2).map((x) => (
                            <span key={x} className="text-[11px] font-normal text-muted">{t.health.reasons[x]}</span>
                          ))}
                        </span>
                      </span>
                    </Link>
                  </td>
                  <td className="min-w-44 px-4 py-3">
                    {p ? (
                      <>
                        <p className="text-xs ltr-text">
                          <b>{formatMoney(p.spend, c.currency, locale)}</b> <span className="text-muted">/ {formatMoney(p.budget, c.currency, locale)}</span>
                        </p>
                        <div className="mt-1.5 h-1.5 rounded-full bg-canvas">
                          <div className={cn("h-full rounded-full", BAR[pt])} style={{ width: `${Math.min((p.spend / p.budget) * 100, 100)}%` }} />
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-subtle">{t.health.noBudget}</span>
                    )}
                  </td>
                  <td className="min-w-36 px-4 py-3">
                    {res ? (
                      <>
                        <p className="text-xs ltr-text">
                          <b>{formatNumber(res.actual, locale)}</b> <span className="text-muted">/ {formatNumber(res.target, locale)}</span>
                        </p>
                        <div className="mt-1.5 h-1.5 rounded-full bg-canvas">
                          <div className={cn("h-full rounded-full", BAR[rt])} style={{ width: `${Math.min((res.actual / res.target) * 100, 100)}%` }} />
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-subtle">{t.health.noGoal}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={cn("inline-grid min-w-7 place-items-center rounded-full px-2 py-0.5 text-xs font-bold", r.onUs ? "bg-brand-soft text-brand-dark" : "text-subtle")}>{r.onUs}</span>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <span className={cn("inline-grid min-w-7 place-items-center rounded-full px-2 py-0.5 text-xs font-bold", r.onClient ? "bg-amber-50 text-amber-700" : "text-subtle")}>{r.onClient}</span>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-muted">{r.lastActivity ? formatRelative(r.lastActivity, locale, t.time.justNow) : t.health.never}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default async function DashboardPage() {
  const user = await requireStaff();
  const { locale, t } = await getI18n();
  const all = await listClients();
  // Team members see their accounts; admins see every account that is not archived.
  const clients = all.filter((c) => c.status !== "archived" && (user.role === "admin" || c.client_members.some((m) => m.user_id === user.id)));
  const [activity, queue, health] = await Promise.all([getActivity({ limit: 12 }), staffQueue(10), accountHealth(clients, zonedDayKey(new Date()))]);
  const firstName = (user.full_name || "").split(" ")[0];
  const onClient = health.reduce((a, h) => a + h.onClient, 0);
  const flagged = health.filter((h) => h.level !== "good").length;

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
        <Stat label={t.health.onUs} value={queue.total} icon={<Inbox size={16} />} tone="red" />
        <Stat label={t.health.onClient} value={onClient} icon={<Hourglass size={16} />} tone="amber" />
        <Stat label={t.health.level.risk + " / " + t.health.level.watch} value={flagged} icon={<AlertTriangle size={16} />} tone="amber" />
        <Stat label={t.dashboard.activeClients} value={clients.filter((c) => c.status === "active").length} icon={<Building2 size={16} />} />
      </div>

      <div className="mb-6 grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <Queue items={queue.items} total={queue.total} t={t} locale={locale} />
        <Card>
          <CardHeader title={t.dashboard.recentActivity} action={<Clock size={15} className="text-subtle" />} />
          <ActivityFeed entries={activity} t={t} locale={locale} showClient markInternal emptyText={t.dashboard.noActivity} />
        </Card>
      </div>

      {clients.length === 0 ? (
        <Card>
          <EmptyState icon={<Building2 size={20} />} title={t.dashboard.noClients} />
        </Card>
      ) : (
        <HealthTable rows={health} clients={clients} t={t} locale={locale} />
      )}
    </>
  );
}
