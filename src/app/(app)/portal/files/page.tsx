import type { Metadata } from "next";
import { getI18n } from "@/lib/i18n/server";
import { listFiles } from "@/lib/content";
import { resolvePortalClient } from "@/lib/portal";
import { Card, CardHeader, EmptyState, PageHeader } from "@/components/ui";
import { Uploader } from "@/components/content/uploader";
import { FilesTable } from "@/components/content/files-table";
import { listContracts } from "@/lib/contracts";
import { ContractsCard } from "@/components/contracts/contracts-card";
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
  const [files, contracts] = await Promise.all([listFiles(client.id, { sharedOnly: true }), listContracts(client.id)]);
  return (
    <>
      {isPreview && <PreviewBanner t={t} backHref={`/clients/${client.id}?tab=files`} />}
      <PageHeader title={t.files.title} description={t.files.subtitle} />
      {contracts.length > 0 && (
        <div className="mb-6">
          <ContractsCard clientId={client.id} contracts={contracts} t={t} locale={locale} canAcknowledge={!isPreview} />
        </div>
      )}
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
