import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { getClient } from "@/lib/data";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { ConfirmSubmit } from "@/components/ui/client";
import { ClientForm } from "../../client-form";
import { deleteClientAction, updateClientAction } from "../../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.clients.editTitle };
}

export default async function EditClientPage({ params }: PageProps<"/clients/[id]/edit">) {
  const user = await requireStaff();
  const { id } = await params;
  const client = await getClient(id);
  if (!client) notFound();
  const { t } = await getI18n();
  const canEdit = user.role === "admin" || client.client_members.some((m) => m.user_id === user.id);
  if (!canEdit) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.clients.editTitle} eyebrow={client.name} />
      <ClientForm action={updateClientAction} client={client} cancelHref={`/clients/${client.id}`} />

      {user.role === "admin" && (
        <Card className="mt-10 border-red-200">
          <CardHeader title={t.clients.deleteTitle} description={t.clients.deleteHint} />
          <form action={deleteClientAction} className="flex justify-end p-5">
            <input type="hidden" name="id" value={client.id} />
            <ConfirmSubmit variant="danger" message={t.clients.deleteConfirm}>
              {t.clients.deleteTitle}
            </ConfirmSubmit>
          </form>
        </Card>
      )}
    </div>
  );
}
