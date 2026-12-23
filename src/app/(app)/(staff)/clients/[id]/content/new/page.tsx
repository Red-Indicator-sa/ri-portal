import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { getClient } from "@/lib/data";
import { PageHeader } from "@/components/ui";
import { PostForm } from "@/components/content/forms";
import { clientName } from "@/components/app/bits";
import { createPostAction } from "@/lib/actions/content";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.content.createTitle };
}

export default async function NewPostPage({ params, searchParams }: PageProps<"/clients/[id]/content/new">) {
  await requireStaff();
  const { id } = await params;
  const sp = await searchParams;
  const client = await getClient(id);
  if (!client) notFound();
  const { locale, t } = await getI18n();
  const date = typeof sp.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? `${sp.date}T19:00` : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={clientName(client, locale)} title={t.content.createTitle} description={t.content.createSubtitle} />
      <PostForm action={createPostAction} clientId={client.id} scheduledLocal={date} cancelHref={`/clients/${client.id}?tab=content`} />
    </div>
  );
}
