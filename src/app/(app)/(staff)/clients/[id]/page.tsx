import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart3, CalendarDays, ChevronLeft, ExternalLink, Eye, FileDown, Pencil, Plus } from "lucide-react";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { fmt, formatDate, formatMoney } from "@/lib/i18n/config";
import { getActivity, getClient, getInternalNotes, getLastSignIns, listStaff, loginsOf, teamOf } from "@/lib/data";
import { Alert, Avatar, Badge, ButtonLink, Card, CardHeader, DefinitionList, Tabs } from "@/components/ui";
import { ActivityFeed, ClientLogo, StatusBadge, clientName } from "@/components/app/bits";
import { listFiles, listPosts, postCounts, withCovers } from "@/lib/content";
import { monthKey, monthRange, zonedDayKey } from "@/lib/time";
import { EmptyState } from "@/components/ui";
import { MonthCalendar, PostRow, StatusLegend } from "@/components/content/bits";
import { FilesTable } from "@/components/content/files-table";
import { Uploader } from "@/components/content/uploader";
import { AdDashboard, PlatformTabs } from "@/components/reports/dashboard";
import { ReportImporter } from "@/components/reports/importer";
import { ImportsList } from "@/components/reports/imports-list";
import { listImports } from "@/lib/reports/data";
import { goalsOf } from "@/lib/health";
import { GoalsPanel, goalLabel } from "@/components/reports/goals";
import { dashboardHref, loadDashboard, platformHref, type PlatformTab } from "@/lib/reports/view";
import { listContracts } from "@/lib/contracts";
import { ContractsCard } from "@/components/contracts/contracts-card";
import { listPlan } from "@/lib/plan";
import { clientUpdatesPending } from "@/lib/notify-email";
import { SendUpdatesButton } from "@/components/app/send-updates";
import { listRequests } from "@/lib/requests";
import { RequestList } from "@/components/requests/request-list";
import { RequestForm } from "@/components/requests/forms";
import { MonthSwitch, PlanSheet } from "@/components/plan/plan-sheet";
import { PlanImporter, PlanItemForm } from "@/components/plan/forms";
import { NotesForm } from "./notes-form";
import { AccessPanel } from "./access-panel";

export async function generateMetadata({ params }: PageProps<"/clients/[id]">): Promise<Metadata> {
  const { id } = await params;
  const client = await getClient(id);
  return { title: client?.name ?? "—" };
}

export default async function ClientPage({ params, searchParams }: PageProps<"/clients/[id]">) {
  const user = await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const client = await getClient(id);
  if (!client) notFound();

  const { locale, t } = await getI18n();
  const tab = (["access", "activity", "content", "files", "plan", "reports", "requests"] as const).find((x) => x === sp.tab) ?? "overview";
  const team = teamOf(client);
  const logins = loginsOf(client);
  const isAdmin = user.role === "admin";
  const dash = <span className="text-subtle">—</span>;

  const base = `/clients/${client.id}`;
  const clientRequests = await listRequests({ clientId: client.id });
  const canEditClient = isAdmin || client.client_members.some((m) => m.user_id === user.id);
  const pendingEmail = canEditClient ? await clientUpdatesPending(client.id) : { updates: 0, unreachable: false };
  const openRequests = clientRequests.filter((r) => r.status === "open").length;
  const website = client.website && /^https?:\/\//.test(client.website) ? client.website : null;

  return (
    <>
      <Link href="/clients" className="mb-4 inline-flex items-center gap-1 text-xs font-semibold text-muted hover:text-ink">
        <ChevronLeft size={14} className="rtl:rotate-180" />
        {t.clients.title}
      </Link>

      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <ClientLogo client={client} size={56} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-2xl font-extrabold tracking-tight">{clientName(client, locale)}</h1>
              <StatusBadge status={client.status} t={t} />
            </div>
            <p className="mt-1 text-sm text-muted">
              {[client.industry, fmt(t.clients.createdOn, { date: formatDate(client.created_at, locale) })].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {canEditClient && <SendUpdatesButton clientId={client.id} updates={pendingEmail.updates} unreachable={pendingEmail.unreachable} />}
          <ButtonLink href={`/portal?client=${client.id}`} variant="secondary">
            <Eye size={16} />
            {t.clientPage.previewPortal}
          </ButtonLink>
          <ButtonLink href={`${base}/edit`} variant="dark">
            <Pencil size={15} />
            {t.common.edit}
          </ButtonLink>
        </div>
      </div>

      <Tabs
        items={[
          { href: base, label: t.clientPage.tabOverview, active: tab === "overview" },
          { href: `${base}?tab=requests`, label: t.clientPage.tabRequests, active: tab === "requests", count: openRequests || undefined },
          { href: `${base}?tab=plan`, label: t.clientPage.tabPlan, active: tab === "plan" },
          { href: `${base}?tab=content`, label: t.clientPage.tabContent, active: tab === "content" },
          { href: `${base}?tab=reports`, label: t.clientPage.tabReports, active: tab === "reports" },
          { href: `${base}?tab=files`, label: t.clientPage.tabFiles, active: tab === "files" },
          { href: `${base}?tab=access`, label: t.clientPage.tabAccess, active: tab === "access", count: team.length + logins.length },
          { href: `${base}?tab=activity`, label: t.clientPage.tabActivity, active: tab === "activity" },
        ]}
      />

      {tab === "overview" && <Overview />}
      {tab === "access" && sp.login === "failed" && (
        <div className="mb-4">
          <Alert>{t.clients.loginFailed}</Alert>
        </div>
      )}
      {tab === "access" && <Access />}
      {tab === "activity" && <ActivityTab />}
      {tab === "content" && <ContentTab />}
      {tab === "plan" && <PlanTab />}
      {tab === "requests" && <RequestsTab />}
      {tab === "files" && <FilesTab />}
      {tab === "reports" && <ReportsTab />}
    </>
  );

  async function Overview() {
    const [notes, activity, counts, contracts] = await Promise.all([
      getInternalNotes(client!.id),
      getActivity({ clientId: client!.id, limit: 6 }),
      postCounts(client!.id),
      listContracts(client!.id),
    ]);
    const c = client!;
    const canEdit = isAdmin || c.client_members.some((m) => m.user_id === user.id);
    return (
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <Card>
            <CardHeader title={t.clientPage.details} />
            <div className="p-5">
              <DefinitionList
                items={[
                  { label: t.clients.name, value: c.name },
                  { label: t.clients.nameAr, value: c.name_ar || dash },
                  { label: t.clients.industry, value: c.industry || dash },
                  {
                    label: t.clients.website,
                    value: website ? (
                      <a href={website} target="_blank" rel="noreferrer" className="ltr-text inline-flex items-center gap-1 hover:text-brand">
                        {website.replace(/^https?:\/\//, "")}
                        <ExternalLink size={12} />
                      </a>
                    ) : (
                      dash
                    ),
                  },
                  { label: t.clients.contractStart, value: c.contract_start ? formatDate(c.contract_start, locale) : dash },
                  { label: t.clients.monthlyBudget, value: formatMoney(c.monthly_budget, c.currency, locale) || dash },
                  { label: t.clients.contactName, value: c.contact_name || dash },
                  {
                    label: t.clients.contactEmail,
                    value: c.contact_email ? <span className="ltr-text">{c.contact_email}</span> : dash,
                  },
                  { label: t.clients.contactPhone, value: c.contact_phone ? <span className="ltr-text">{c.contact_phone}</span> : dash },
                ]}
              />
            </div>
          </Card>

          <Card>
            <CardHeader title={t.clientPage.internalNotes} description={t.clientPage.internalNotesHint} />
            <NotesForm clientId={c.id} notes={notes?.notes ?? ""} />
          </Card>

          <Card>
            <CardHeader
              title={t.content.title}
              action={
                <Link href={`${base}?tab=content`} className="text-xs font-semibold text-muted hover:text-brand">
                  {t.common.viewAll}
                </Link>
              }
            />
            <div className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-4">
              {(
                [
                  ["pending_review", t.content.awaitingClient],
                  ["changes_requested", t.content.changesRequested],
                  ["approved", t.postStatus.approved],
                  ["published", t.postStatus.published],
                ] as const
              ).map(([k, label]) => (
                <div key={k} className="rounded-xl bg-canvas p-3">
                  <p className="text-xs text-muted">{label}</p>
                  <p className="mt-1 text-xl font-extrabold tabular-nums">{counts[k]}</p>
                </div>
              ))}
            </div>
            <Link href={`${base}?tab=reports`} className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs font-semibold text-muted hover:text-ink">
              <BarChart3 size={14} className="text-brand" />
              {t.reports.title}
            </Link>
          </Card>
        </div>

        <div className="space-y-6">
          <ContractsCard clientId={c.id} contracts={contracts} t={t} locale={locale} canAdd={canEdit} canDelete={Boolean(user.is_owner)} />
          <Card>
            <CardHeader
              title={t.clientPage.assignedTeam}
              action={
                <Link href={`${base}?tab=access`} className="text-xs font-semibold text-muted hover:text-brand">
                  {t.common.edit}
                </Link>
              }
            />
            {team.length === 0 ? (
              <p className="p-5 text-sm text-muted">{t.clientPage.noTeam}</p>
            ) : (
              <ul className="divide-y divide-line">
                {team.map((m) => (
                  <li key={m.user_id} className="flex items-center gap-3 px-5 py-3">
                    <Avatar name={m.profile?.full_name ?? "?"} size={34} color={m.is_lead ? "#E31B22" : "#111111"} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{m.profile?.full_name}</p>
                      <p className="truncate text-xs text-muted">{m.profile?.job_title || t.roles[m.profile?.role ?? "team"]}</p>
                    </div>
                    {m.is_lead && <Badge tone="red">{t.clientPage.lead}</Badge>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <CardHeader
              title={t.dashboard.recentActivity}
              action={
                <Link href={`${base}?tab=activity`} className="text-xs font-semibold text-muted hover:text-brand">
                  {t.common.viewAll}
                </Link>
              }
            />
            <ActivityFeed entries={activity} t={t} locale={locale} markInternal emptyText={t.dashboard.noActivity} />
          </Card>
        </div>
      </div>
    );
  }

  async function Access() {
    const [staff, lastSignIns] = await Promise.all([
      isAdmin ? listStaff() : Promise.resolve([]),
      isAdmin ? getLastSignIns() : Promise.resolve({} as Record<string, string | null>),
    ]);
    const assignedIds = new Set(team.map((m) => m.user_id));
    const available = staff.filter((s) => s.is_active && !assignedIds.has(s.id)).map((s) => ({ id: s.id, full_name: s.full_name, role: s.role }));
    return (
      <AccessPanel
        clientId={client!.id}
        isAdmin={isAdmin}
        team={team}
        logins={logins}
        available={available}
        lastSignIns={lastSignIns}
        loginDomain={process.env.PORTAL_LOGIN_EMAIL_DOMAIN || "users.red-indicator.com"}
      />
    );
  }

  async function ActivityTab() {
    const activity = await getActivity({ clientId: client!.id, limit: 100 });
    return (
      <Card>
        <CardHeader title={t.clientPage.tabActivity} />
        <ActivityFeed entries={activity} t={t} locale={locale} markInternal emptyText={t.dashboard.noActivity} />
      </Card>
    );
  }

  async function RequestsTab() {
    const canEdit = isAdmin || client!.client_members.some((m) => m.user_id === user.id);
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card className="self-start">
          <RequestList
            requests={clientRequests}
            mode="staff"
            t={t}
            locale={locale}
            canManage={() => canEdit}
            planHref={(r) => `${base}?tab=plan${r.preferred_at ? `&month=${zonedDayKey(r.preferred_at).slice(0, 7)}` : ""}`}
          />
        </Card>
        <Card className="self-start">
          <CardHeader title={t.requests.askMeeting} />
          <RequestForm clientId={client!.id} staff />
        </Card>
      </div>
    );
  }

  async function PlanTab() {
    const month = monthKey(typeof sp.month === "string" ? sp.month : null);
    const items = await listPlan(client!.id, month);
    const canEdit = isAdmin || client!.client_members.some((m) => m.user_id === user.id);
    const planHref = (m: string) => `${base}?tab=plan&month=${m}`;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MonthSwitch month={month} locale={locale} hrefFor={planHref} />
          <p className="text-xs text-muted">{t.plan.sentNote}</p>
        </div>
        <PlanSheet
          mode="staff"
          clientId={client!.id}
          month={month}
          items={items}
          t={t}
          locale={locale}
          canEdit={canEdit}
          editId={typeof sp.edit === "string" ? sp.edit : undefined}
          editHref={(id) => `${planHref(month)}&edit=${id}`}
          cancelHref={planHref(month)}
          postHref={(id) => `/content/${id}`}
        />
        {canEdit && (
          <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
            <Card>
              <CardHeader title={t.plan.addRow} />
              <PlanItemForm clientId={client!.id} month={month} />
            </Card>
            <Card className="self-start">
              <CardHeader title={t.plan.import} />
              <div className="p-5">
                <PlanImporter clientId={client!.id} month={month} />
              </div>
            </Card>
          </div>
        )}
      </div>
    );
  }

  async function ContentTab() {
    const month = monthKey(typeof sp.month === "string" ? sp.month : null);
    const posts = await listPosts({ clientId: client!.id, ...monthRange(month) });
    const unscheduled = await withCovers(posts.filter((p) => !p.scheduled_at));
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusLegend t={t} />
          <ButtonLink href={`${base}/content/new`}>
            <Plus size={16} />
            {t.content.newPost}
          </ButtonLink>
        </div>
        <Card className="overflow-hidden">
          <MonthCalendar
            month={month}
            posts={posts}
            t={t}
            locale={locale}
            hrefForPost={(id) => `/content/${id}`}
            hrefForMonth={(m) => `${base}?tab=content&month=${m}`}
          />
        </Card>
        {(unscheduled.length > 0 || posts.length === 0) && (
          <Card>
            <CardHeader title={t.content.unscheduled} />
            {unscheduled.length === 0 ? (
              <EmptyState icon={<CalendarDays size={20} />} title={t.content.noPosts} hint={t.content.noPostsHint} />
            ) : (
              <div className="divide-y divide-line">
                {unscheduled.map((p) => (
                  <PostRow key={p.id} post={p} href={`/content/${p.id}`} t={t} locale={locale} />
                ))}
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }

  async function ReportsTab() {
    const [{ gran, data, currency, platform, tabs, withData }, allImports] = await Promise.all([
      loadDashboard(client!.id, sp),
      listImports(client!.id, { withDownloads: true }),
    ]);
    const imports = platform === "all" ? allImports : allImports.filter((i) => i.platform === platform);
    return (
      <div className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <PlatformTabs
              tabs={tabs}
              active={platform}
              withData={withData}
              t={t}
              hrefFor={(p) => platformHref(base, { tab: "reports" }, p as PlatformTab, gran, typeof sp.period === "string" ? sp.period : undefined)}
            />
          </div>
          <a
            href={`/report/${client!.id}?view=${gran}&period=${data.period.key}&platform=${platform}`}
            target="_blank"
            rel="noopener"
            title={t.report.downloadHint}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2 text-xs font-semibold text-ink hover:border-brand hover:text-brand"
          >
            <FileDown size={15} />
            {t.report.download}
          </a>
        </div>
        <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
          <div className="min-w-0">
            <AdDashboard
              data={data}
              gran={gran}
              currency={currency}
              locale={locale}
              t={t}
              hrefFor={dashboardHref(base, { tab: "reports", platform })}
              emptyText={t.reports.noData}
              emptyHint={platform === "all" ? t.reports.pickPlatform : t.reports.noDataHint}
              goals={
                gran === "month" && (platform === "all" || withData.length <= 1) ? (
                  <GoalsPanel goals={goalsOf(client!, data.current, data.period, data.latest, data.campaigns)} currency={currency} locale={locale} t={t} label={goalLabel(client!, t)} />
                ) : undefined
              }
            />
          </div>
          <div className="space-y-6">
            {platform === "all" ? (
              <Card className="p-5 text-sm text-muted">{t.reports.pickPlatform}</Card>
            ) : (
              <Card>
                <CardHeader title={`${t.reports.importTitle} · ${t.reports.platforms[platform]}`} />
                <div className="p-4">
                  <ReportImporter key={platform} clientId={client!.id} platform={platform} />
                </div>
              </Card>
            )}
            <Card>
              <CardHeader title={t.reports.uploads} />
              <ImportsList imports={imports} t={t} locale={locale} />
            </Card>
          </div>
        </div>
      </div>
    );
  }

  async function FilesTab() {
    const files = await listFiles(client!.id);
    return (
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="self-start">
          <CardHeader title={t.files.title} description={t.files.staffSubtitle} />
          <FilesTable files={files} t={t} locale={locale} manage emptyText={t.files.empty} emptyHint={t.files.emptyHint} />
        </Card>
        <Card className="self-start">
          <CardHeader title={t.files.upload} />
          <div className="p-4">
            <Uploader kind="file" clientId={client!.id} />
          </div>
        </Card>
      </div>
    );
  }
}
