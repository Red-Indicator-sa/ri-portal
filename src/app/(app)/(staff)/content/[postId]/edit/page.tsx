import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth";
import { getI18n } from "@/lib/i18n/server";
import { getPost } from "@/lib/content";
import { utcToZonedInput } from "@/lib/time";
import { PageHeader } from "@/components/ui";
import { PostForm } from "@/components/content/forms";
import { clientName } from "@/components/app/bits";
import { updatePostAction } from "@/lib/actions/content";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.content.editTitle };
}

export default async function EditPostPage({ params }: PageProps<"/content/[postId]/edit">) {
  await requireStaff();
  const { postId } = await params;
  const post = await getPost(postId);
  if (!post) notFound();
  const { locale, t } = await getI18n();

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader eyebrow={post.client ? clientName(post.client, locale) : undefined} title={t.content.editTitle} />
      <PostForm action={updatePostAction} post={post} scheduledLocal={utcToZonedInput(post.scheduled_at)} cancelHref={`/content/${post.id}`} />
    </div>
  );
}
