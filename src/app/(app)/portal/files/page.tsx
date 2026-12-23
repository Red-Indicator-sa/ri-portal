import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { listFiles } from "@/lib/content";
import { resolvePortalClient } from "@/lib/portal";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { Uploader } from "@/components/content/uploader";
import { FilesTable } from "@/components/content/files-table";
import { PreviewBanner } from "@/components/portal/preview-banner";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.files.title };
}

export default async function PortalFilesPage({ searchParams }: PageProps<"/portal/files">) {
  const { isPreview, client, user } = await resolvePortalClient(await searchParams);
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
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <Card className="self-start">
          <FilesTable files={files} t={t} locale={locale} manage={false} emptyText={t.files.emptyClient} myId={isPreview ? undefined : user.id} />
        </Card>
        {!isPreview && (
          <Card className="self-start">
            <CardHeader title={t.files.clientUpload} description={t.files.clientUploadHint} />
            <div className="p-4">
              <Uploader kind="client-file" clientId={client.id} />
            </div>
          </Card>
        )}
      </div>
    </>
  );
}
