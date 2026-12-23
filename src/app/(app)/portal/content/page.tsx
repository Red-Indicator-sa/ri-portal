import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { getI18n } from "@/lib/i18n/server";
import { fmt } from "@/lib/i18n/config";
import { listPosts, withCovers } from "@/lib/content";
import { portalHref, resolvePortalClient } from "@/lib/portal";
import { monthKey, monthRange } from "@/lib/time";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { MonthCalendar, PostRow, StatusLegend } from "@/components/content/bits";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.content.title };
}

export default async function PortalContentPage({ searchParams }: PageProps<"/portal/content">) {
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
  const [posts, waiting] = await Promise.all([
    // The calendar holds what the client approved; the rest waits in the review list.
    listPosts({ clientId: client.id, statuses: ["approved", "published"], ...monthRange(month) }),
    listPosts({ clientId: client.id, statuses: ["pending_review"] }).then(withCovers),
  ]);
  const href = (id: string) => portalHref(`/portal/content/${id}`, client.id, keep);

  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=content`} />}
      <PageHeader title={t.content.title} description={t.content.clientSubtitle} />

      <Card className="mb-6">
        <CardHeader
          title={t.content.awaitingYou}
          description={waiting.length ? fmt(t.content.awaitingYouHint, { count: waiting.length }) : undefined}
        />
        {waiting.length === 0 ? (
          <EmptyState icon={<CalendarDays size={20} />} title={t.content.nothingPending} />
        ) : (
          <div className="divide-y divide-line">
            {waiting.map((p) => (
              <PostRow key={p.id} post={p} href={href(p.id)} t={t} locale={locale} />
            ))}
          </div>
        )}
      </Card>

      <Card className="overflow-hidden">
        <MonthCalendar
          month={month}
          posts={posts}
          t={t}
          locale={locale}
          hrefForPost={href}
          hrefForMonth={(m) => portalHref(`/portal/content?month=${m}`, client.id, keep)}
        />
        <div className="border-t border-line px-5 py-3">
          <StatusLegend t={t} />
        </div>
      </Card>
    </>
  );
}
