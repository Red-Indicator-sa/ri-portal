import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { listPlan } from "@/lib/plan";
import { portalHref, resolvePortalClient } from "@/lib/portal";
import { monthKey } from "@/lib/time";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { MonthSwitch, PlanSheet } from "@/components/plan/plan-sheet";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.plan.title };
}

export default async function PortalPlanPage({ searchParams }: PageProps<"/portal/plan">) {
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
  const month = monthKey(typeof sp.month === "string" ? sp.month : null);
  // Staff previews see what the client sees: never drafts.
  const items = (await listPlan(client.id, month)).filter((i) => i.status !== "draft");
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=plan&month=${month}`} />}
      <PageHeader
        title={t.plan.title}
        description={t.plan.subtitle}
        actions={<MonthSwitch month={month} locale={locale} hrefFor={(m) => portalHref(`/portal/plan?month=${m}`, client.id, keep)} />}
      />
      <PlanSheet
        mode="client"
        clientId={client.id}
        month={month}
        items={items}
        t={t}
        locale={locale}
        canReview={!isPreview}
        postHref={(id) => portalHref(`/portal/content/${id}`, client.id, keep)}
      />
    </>
  );
}
