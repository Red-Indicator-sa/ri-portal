import type { Metadata } from "next";
import { zonedDayKey } from "@/lib/time";
import { getI18n } from "@/lib/i18n/server";
import { listRequests } from "@/lib/requests";
import { portalHref, resolvePortalClient } from "@/lib/portal";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { RequestList } from "@/components/requests/request-list";
import { RequestForm } from "@/components/requests/forms";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.requests.title };
}

export default async function PortalRequestsPage({ searchParams }: PageProps<"/portal/requests">) {
  const sp = await searchParams;
  const { isPreview, myClients, client } = await resolvePortalClient(sp);
  const { locale, t } = await getI18n();
  if (!client) {
    return (
      <Card>
        <EmptyState title={t.portal.noClient} />
      </Card>
    );
  }
  const keep = isPreview || myClients.length > 1;
  const kind = sp.kind === "content" || sp.kind === "meeting" ? sp.kind : "other";
  const requests = await listRequests({ clientId: client.id });
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=requests`} />}
      <PageHeader title={t.requests.title} description={t.requests.subtitle} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <Card className="self-start">
          <RequestList
            requests={requests}
            mode="client"
            t={t}
            locale={locale}
            canCancel={!isPreview}
            planHref={(r) => portalHref(`/portal/plan${r.preferred_at ? `?month=${zonedDayKey(r.preferred_at).slice(0, 7)}` : ""}`, client.id, keep)}
          />
        </Card>
        {!isPreview && (
          <Card className="self-start lg:order-first lg:col-start-2 lg:row-start-1">
            <CardHeader title={t.requests.new} />
            <RequestForm clientId={client.id} initialKind={kind} />
          </Card>
        )}
      </div>
    </>
  );
}
