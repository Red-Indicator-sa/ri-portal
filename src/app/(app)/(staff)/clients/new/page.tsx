import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { PageHeader } from "@/components/ui";
import { ClientForm } from "../client-form";
import { createClientAction } from "../actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.clients.createTitle };
}

export default async function NewClientPage() {
  await requireAdmin();
  const { t } = await getI18n();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t.clients.createTitle} description={t.clients.createSubtitle} />
      <ClientForm action={createClientAction} cancelHref="/clients" />
    </div>
  );
}
