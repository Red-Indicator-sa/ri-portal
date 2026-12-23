import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { listFiles } from "@/lib/content";
import { resolvePortalClient } from "@/lib/portal";
import { Card, EmptyState, PageHeader } from "@/components/ui";
import { FilesTable } from "@/components/content/files-table";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.files.title };
}

export default async function PortalFilesPage({ searchParams }: PageProps<"/portal/files">) {
  const { isPreview, client } = await resolvePortalClient(await searchParams);
  const { locale, t } = await getI18n();
  if (!client) {
    return (
      <Card>
        <EmptyState title={t.portal.noClient} />
      </Card>
    );
  }
  // Staff previews list only what the client can see.
  const files = await listFiles(client.id, { sharedOnly: true });
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=files`} />}
      <PageHeader title={t.files.title} description={t.files.subtitle} />
      <Card>
        <FilesTable files={files} t={t} locale={locale} manage={false} emptyText={t.files.emptyClient} />
      </Card>
    </>
  );
}
