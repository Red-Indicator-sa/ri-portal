import { Eye } from "lucide-react";
import { ButtonLink } from "@/components/ui";
import type { Dictionary } from "@/lib/i18n/en";

export function PreviewBanner({ t, backHref }: { t: Dictionary; backHref: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-white">
      <span className="flex items-center gap-2">
        <Eye size={16} className="text-brand" />
        {t.portal.previewBanner}
      </span>
      <ButtonLink href={backHref} size="sm" variant="secondary">
        {t.portal.exitPreview}
      </ButtonLink>
    </div>
  );
}
