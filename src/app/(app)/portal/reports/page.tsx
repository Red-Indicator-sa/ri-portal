import type { Metadata } from "next";
import { FileDown } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import { resolvePortalClient, portalHref } from "@/lib/portal";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { PreviewBanner } from "@/components/portal/preview-banner";
import { AdDashboard, PlatformTabs } from "@/components/reports/dashboard";
import { goalsOf } from "@/lib/health";
import { GoalsPanel, goalLabel } from "@/components/reports/goals";
import { dashboardHref, loadDashboard, platformHref, type PlatformTab } from "@/lib/reports/view";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.reports.title };
}

export default async function PortalReportsPage({ searchParams }: PageProps<"/portal/reports">) {
  const sp = await searchParams;
  const { isPreview, client, myClients } = await resolvePortalClient(sp);
  const { locale, t } = await getI18n();
  if (!client) {
    return (
      <Card>
        <EmptyState title={t.portal.noClient} />
      </Card>
    );
  }
  // Staff previews show only what the client can see.
  const { gran, data, currency, platform, tabs, withData } = await loadDashboard(client.id, sp, { sharedOnly: true });
  const keep = isPreview || myClients.length > 1;
  const base = portalHref("/portal/reports", client.id, keep);
  // Clients see a tab only for platforms that have numbers.
  const shown = tabs.filter((p) => p === "all" || withData.includes(p));
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=reports`} />}
      <PageHeader
        title={t.reports.title}
        description={t.reports.subtitle}
        actions={
          data.current.hasData ? (
          <a
            href={`/report/${client.id}?view=${gran}&period=${data.period.key}&platform=${platform}`}
            target="_blank"
            rel="noopener"
            title={t.report.downloadHint}
            className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-line bg-panel px-3.5 py-2 text-xs font-semibold text-ink hover:border-brand hover:text-brand"
          >
            <FileDown size={15} />
            {t.report.download}
          </a>
          ) : undefined
        }
      />
      {shown.length > 2 && (
        <div className="mb-5">
          <PlatformTabs
            tabs={shown}
            active={platform}
            withData={withData}
            t={t}
            hrefFor={(p) => platformHref(base, {}, p as PlatformTab, gran, typeof sp.period === "string" ? sp.period : undefined)}
          />
        </div>
      )}
      <AdDashboard
        data={data}
        gran={gran}
        currency={currency}
        locale={locale}
        t={t}
        hrefFor={dashboardHref(base, { platform })}
        emptyText={t.reports.noDataClient}
        goals={
                gran === "month" && (platform === "all" || withData.length <= 1) ? (
                  <GoalsPanel goals={goalsOf(client, data.current, data.period, data.latest, data.campaigns)} currency={currency} locale={locale} t={t} label={goalLabel(client, t)} />
                ) : undefined
              }
      />
    </>
  );
}
