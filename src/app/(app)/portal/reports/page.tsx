import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { resolvePortalClient, portalHref } from "@/lib/portal";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { PreviewBanner } from "@/components/portal/preview-banner";
import { AdDashboard } from "@/components/reports/dashboard";
import { dashboardHref, loadDashboard } from "@/lib/reports/view";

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
  const { gran, data, currency } = await loadDashboard(client.id, sp, { sharedOnly: true });
  const keep = isPreview || myClients.length > 1;
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=reports`} />}
      <PageHeader title={t.reports.title} description={t.reports.subtitle} />
      <AdDashboard
        data={data}
        gran={gran}
        currency={currency}
        locale={locale}
        t={t}
        hrefFor={dashboardHref(portalHref("/portal/reports", client.id, keep))}
        emptyText={t.reports.noDataClient}
      />
    </>
  );
}
