import { Download, Eye, EyeOff, FileSpreadsheet, Trash2 } from "lucide-react";
import { Badge, EmptyState } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { fmt, formatDate, formatDay, formatNumber, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { AdImport } from "@/lib/reports/data";
import type { AdPlatform } from "@/lib/types";
import { deleteImportAction, setImportVisibilityAction } from "@/lib/actions/reports";
import { PlatformDot } from "./dashboard";

export function ImportsList({ imports, t, locale }: { imports: AdImport[]; t: Dictionary; locale: Locale }) {
  if (imports.length === 0) return <EmptyState icon={<FileSpreadsheet size={20} />} title={t.reports.noUploads} />;
  return (
    <ul className="divide-y divide-line">
      {imports.map((i) => (
        <li key={i.id} className="space-y-2 px-5 py-3">
          <div className="flex items-start gap-3">
            <FileSpreadsheet size={18} className="mt-0.5 shrink-0 text-emerald-700" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold" dir="auto" title={i.file_name}>{i.file_name}</p>
              <p className="mt-0.5 text-xs text-muted">
                {fmt(t.reports.previewRange, { from: formatDay(i.period_start, locale), to: formatDay(i.period_end, locale, true) })}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                <Badge>
                  <PlatformDot platform={i.platform} />
                  {t.reports.platforms[i.platform as AdPlatform] ?? i.platform}
                </Badge>
                <Badge tone={i.daily ? "blue" : "neutral"}>{i.daily ? t.reports.daily : t.reports.total}</Badge>
                <Badge tone={i.visible_to_client ? "green" : "neutral"}>{i.visible_to_client ? t.reports.visible : t.reports.hidden}</Badge>
                <span>{formatNumber(i.row_count, locale)} {t.reports.rows} · {formatDate(i.created_at, locale)}</span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1 ps-7">
            {i.download_url && (
              <a href={i.download_url} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-canvas hover:text-ink" title={t.reports.downloadOriginal}>
                <Download size={14} />
                <span className="sr-only">{t.reports.downloadOriginal}</span>
              </a>
            )}
            <form action={setImportVisibilityAction}>
              <input type="hidden" name="id" value={i.id} />
              <input type="hidden" name="visible" value={String(!i.visible_to_client)} />
              <SubmitButton variant="ghost" size="sm" title={i.visible_to_client ? t.reports.hide : t.reports.show}>
                {i.visible_to_client ? <EyeOff size={14} /> : <Eye size={14} />}
                <span className="text-xs">{i.visible_to_client ? t.reports.hide : t.reports.show}</span>
              </SubmitButton>
            </form>
            <form action={deleteImportAction}>
              <input type="hidden" name="id" value={i.id} />
              <ConfirmSubmit message={t.reports.deleteConfirm} variant="ghost" size="sm" aria-label={t.common.delete} title={t.common.delete}>
                <Trash2 size={14} />
              </ConfirmSubmit>
            </form>
          </div>
        </li>
      ))}
    </ul>
  );
}
