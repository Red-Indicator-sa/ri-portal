import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BarChart3, CalendarCheck2, CalendarClock, CalendarDays, Eye, FolderOpen, Lightbulb, MessageCircle, Wallet } from "lucide-react";
import { upcomingMeetings } from "@/lib/requests";
import { MeetingsList } from "@/components/requests/meetings";
import { requireUser } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatDate, formatMoney, formatMonth } from "@/lib/i18n/config";
import { loadDashboard } from "@/lib/reports/view";
import { getActivity, getClient, listMyClients, teamOf } from "@/lib/data";
import { Avatar, Badge, ButtonLink, Card, CardHeader, EmptyState } from "@/components/ui";
import { ActivityFeed, ClientLogo, StatusBadge, clientName } from "@/components/app/bits";
import { cn } from "@/lib/cn";
import { listFiles, postCounts } from "@/lib/content";
import { portalHref } from "@/lib/portal";
import { clientWaiting } from "@/lib/queue";
import { goalsOf } from "@/lib/health";
import { GoalsPanel, goalLabel } from "@/components/reports/goals";
import { formatRelative } from "@/lib/i18n/config";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.nav.home };
}

export default async function PortalPage({ searchParams }: PageProps<"/portal">) {
  const user = await requireUser();
  const { locale, t } = await getI18n();
  const sp = await searchParams;
  const requested = typeof sp.client === "string" ? sp.client : undefined;
  const isPreview = user.role !== "client";

  // Staff can open any client they have access to, as a preview.
  if (isPreview && !requested) notFound();

  const myClients = isPreview ? [] : await listMyClients();
  const clientId = requested ?? myClients[0]?.id;
  if (!clientId) {
    return (
      <Card>
        <EmptyState title={t.portal.noClient} />
      </Card>
    );
  }

  const client = await getClient(clientId);
  if (!client) notFound();
  const team = teamOf(client);
  // Preview shows exactly what the client sees: only client-visible updates.
  const updates = await getActivity({ clientId: client.id, limit: 20, clientVisibleOnly: true });
  const firstName = (user.full_name || "").split(" ")[0];
  const [counts, files, report, meetings] = await Promise.all([
    postCounts(client.id),
    listFiles(client.id, { sharedOnly: true }),
    loadDashboard(client.id, {}, { sharedOnly: true }),
    upcomingMeetings(client.id),
  ]);
  const keep = isPreview || myClients.length > 1;
  const waiting = await clientWaiting(client.id, (path) => portalHref(path, client.id, keep));
  const goals = goalsOf(client, report.data.current, report.data.period, report.data.latest, report.data.campaigns);

  return (
    <>
      {isPreview && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white">
          <span className="flex items-center gap-2">
            <Eye size={16} className="text-brand" />
            {t.portal.previewBanner}
          </span>
          <ButtonLink href={`/clients/${client.id}`} size="sm" variant="secondary">
            {t.portal.exitPreview}
          </ButtonLink>
        </div>
      )}

      {myClients.length > 1 && (
        <div className="mb-6 flex flex-wrap gap-2">
          {myClients.map((c) => (
            <Link
              key={c.id}
              href={`/portal?client=${c.id}`}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold",
                c.id === client.id ? "border-ink bg-ink text-white" : "border-line bg-panel hover:bg-canvas",
              )}
            >
              <ClientLogo client={c} size={20} />
              {clientName(c, locale)}
            </Link>
          ))}
        </div>
      )}

      <section className="relative mb-6 overflow-hidden rounded-[var(--radius-card)] bg-ink p-6 text-white sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -end-24 -top-24 size-72 rounded-full bg-brand opacity-25 blur-3xl" />
        <div className="relative flex flex-wrap items-center gap-5">
          <ClientLogo client={client} size={64} />
          <div className="min-w-0 flex-1">
            <p className="text-sm text-white/60">{fmt(t.portal.welcome, { name: isPreview ? clientName(client, locale) : firstName })}</p>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">{clientName(client, locale)}</h1>
            <p className="mt-2 max-w-xl text-sm text-white/60">{t.portal.subtitle}</p>
          </div>
        </div>
      </section>

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <Card className="p-5">
          <p className="text-xs text-muted">{t.portal.accountStatus}</p>
          <div className="mt-3">
            <StatusBadge status={client.status} t={t} />
          </div>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <CalendarCheck2 size={14} />
            {t.portal.since}
          </p>
          <p className="mt-2 text-lg font-bold">{formatDate(client.contract_start ?? client.created_at, locale)}</p>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Wallet size={14} />
            {t.portal.budget}
          </p>
          <p className="mt-2 text-lg font-bold tabular-nums">{formatMoney(client.monthly_budget, client.currency, locale) || "—"}</p>
        </Card>
      </div>

      {waiting.length > 0 && (
        <Card className="mb-6 border-amber-300 ring-2 ring-amber-100">
          <CardHeader title={`${t.waiting.title} · ${waiting.length}`} description={t.waiting.subtitle} />
          <ul className="divide-y divide-line">
            {waiting.slice(0, 6).map((w) => (
              <li key={w.key}>
                <Link href={w.href} className="flex items-center gap-3 px-5 py-3 transition-colors hover:bg-canvas/60">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-amber-50 text-amber-700">
                    {w.kind === "post" ? <CalendarDays size={16} /> : w.kind === "idea" ? <Lightbulb size={16} /> : <CalendarClock size={16} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{w.title}</p>
                    <p className="text-xs text-muted">
                      {t.waiting[w.kind as "post" | "idea" | "meeting"]} · {formatRelative(w.at, locale, t.time.justNow)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-white">{t.waiting.review}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {report.data.current.hasData && (
        <GoalsPanel goals={goals} currency={report.currency} locale={locale} t={t} label={goalLabel(client, t)} compact className="mb-6" />
      )}

      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <p className="font-bold">{t.requests.quickTitle}</p>
            <p className="mt-0.5 text-sm text-muted">{t.requests.quickHint}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={portalHref("/portal/requests?kind=content", client.id, keep)} variant="secondary">
              <Lightbulb size={16} />
              {t.requests.kinds.content}
            </ButtonLink>
            <ButtonLink href={portalHref("/portal/requests?kind=meeting", client.id, keep)} variant="secondary">
              <CalendarClock size={16} />
              {t.requests.kinds.meeting}
            </ButtonLink>
            <ButtonLink href={portalHref("/portal/requests?kind=other", client.id, keep)}>
              <MessageCircle size={16} />
              {t.requests.kinds.other}
            </ButtonLink>
          </div>
        </div>
        {meetings.length > 0 && (
          <>
            <p className="border-t border-line px-5 pt-3 text-xs font-bold text-muted">{t.requests.upcoming}</p>
            <MeetingsList meetings={meetings.slice(0, 3)} t={t} locale={locale} />
          </>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <Link
              href={portalHref("/portal/content", client.id, keep)}
              className={cn(
                "group rounded-[var(--radius-card)] border bg-panel p-5 shadow-[var(--shadow-card)] transition hover:border-ink/30",
                counts.pending_review > 0 ? "border-amber-300 ring-2 ring-amber-100" : "border-line",
              )}
            >
              <div className="flex items-center justify-between">
                <span className="grid size-9 place-items-center rounded-lg bg-brand-soft text-brand">
                  <CalendarDays size={18} />
                </span>
                <ArrowLeft size={16} className="text-subtle transition group-hover:text-ink ltr:rotate-180" />
              </div>
              <p className="mt-4 font-bold">{t.content.awaitingYou}</p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums">{counts.pending_review}</p>
            </Link>
            <Link
              href={portalHref("/portal/files", client.id, keep)}
              className="group rounded-[var(--radius-card)] border border-line bg-panel p-5 shadow-[var(--shadow-card)] transition hover:border-ink/30"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-9 place-items-center rounded-lg bg-canvas text-ink-2">
                  <FolderOpen size={18} />
                </span>
                <ArrowLeft size={16} className="text-subtle transition group-hover:text-ink ltr:rotate-180" />
              </div>
              <p className="mt-4 font-bold">{t.files.title}</p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums">{files.length}</p>
            </Link>
            <Link
              href={portalHref("/portal/reports", client.id, keep)}
              className="group rounded-[var(--radius-card)] border border-line bg-panel p-5 shadow-[var(--shadow-card)] transition hover:border-ink/30"
            >
              <div className="flex items-center justify-between">
                <span className="grid size-9 place-items-center rounded-lg bg-canvas text-ink-2">
                  <BarChart3 size={18} />
                </span>
                <ArrowLeft size={16} className="text-subtle transition group-hover:text-ink ltr:rotate-180" />
              </div>
              <p className="mt-4 font-bold">{t.nav.reports}</p>
              {report.data.current.hasData ? (
                <>
                  <p className="mt-1 text-3xl font-extrabold tabular-nums ltr-text">{formatMoney(report.data.current.spend, report.currency, locale)}</p>
                  <p className="mt-0.5 text-xs text-muted">{formatMonth(report.data.period.key, locale)}</p>
                </>
              ) : (
                <p className="mt-1 text-sm text-muted">{t.reports.noDataClient}</p>
              )}
            </Link>
          </div>

          <Card>
            <CardHeader title={t.portal.updates} />
            <ActivityFeed entries={updates} t={t} locale={locale} emptyText={t.portal.noUpdates} />
          </Card>
        </div>

        <Card className="self-start">
          <CardHeader title={t.portal.yourTeam} />
          {team.length === 0 ? (
            <p className="p-5 text-sm text-muted">{t.clientPage.noTeam}</p>
          ) : (
            <ul className="divide-y divide-line">
              {team.map((m) => (
                <li key={m.user_id} className="flex items-center gap-3 px-5 py-3.5">
                  <Avatar name={m.profile?.full_name ?? "?"} size={40} color={m.is_lead ? "#E31B22" : "#111111"} src={m.profile?.avatar_url} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.profile?.full_name}</p>
                    <p className="truncate text-xs text-muted">{m.is_lead ? t.clientPage.lead : m.profile?.job_title || t.roles.team}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
