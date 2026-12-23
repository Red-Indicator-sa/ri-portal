"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSpreadsheet, Loader2, UploadCloud } from "lucide-react";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n/client";
import { fmt, formatDay, formatMoney, formatNumber } from "@/lib/i18n/config";
import { Alert, Button, Input } from "@/components/ui";
import { parseTable, sumRows, type Cell, type ParseResult } from "@/lib/reports/parse";
import { monthPeriod } from "@/lib/reports/periods";
import { requestUploadAction } from "@/lib/actions/content";
import { importAdMetricsAction } from "@/lib/actions/reports";
import { putWithProgress } from "@/components/content/uploader";
import { AD_PLATFORMS, MAX_UPLOAD_BYTES, type AdPlatform } from "@/lib/types";

const SHOWN_COLUMNS = ["campaign", "day", "starts", "spend", "impressions", "reach", "results", "result_type", "link_clicks", "clicks", "video_views"] as const;

async function readTable(file: File): Promise<Cell[][]> {
  if (/\.csv$/i.test(file.name)) {
    const Papa = (await import("papaparse")).default;
    const text = await file.text();
    return Papa.parse<Cell[]>(text, { skipEmptyLines: true }).data;
  }
  const { readSheet } = await import("read-excel-file/browser");
  return (await readSheet(file)) as Cell[][];
}

type State =
  | { step: "idle"; error?: string }
  | { step: "reading" }
  | { step: "preview"; file: File; table: Cell[][]; result: ParseResult; month?: string }
  | { step: "saving"; file: File; table: Cell[][]; result: ParseResult; month?: string }
  | { step: "done" };

export function ReportImporter({ clientId }: { clientId: string }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<State>({ step: "idle" });
  const [platform, setPlatform] = useState<AdPlatform>("meta");
  const [visible, setVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/\.(xlsx|csv)$/i.test(file.name)) return setState({ step: "idle", error: t.reports.unsupported });
    if (file.size > MAX_UPLOAD_BYTES) return setState({ step: "idle", error: fmt(t.content.tooLarge, { name: file.name }) });
    setState({ step: "reading" });
    try {
      const table = await readTable(file);
      const result = parseTable(table);
      if (result.error === "no_header") return setState({ step: "idle", error: t.reports.noHeader });
      if (result.error === "no_rows") return setState({ step: "idle", error: t.reports.noRows });
      setState({ step: "preview", file, table, result });
    } catch {
      setState({ step: "idle", error: t.reports.invalidFile });
    }
  }

  function setMonth(month: string) {
    if (state.step !== "preview" || !/^\d{4}-\d{2}$/.test(month)) return;
    const p = monthPeriod(month);
    setState({ ...state, month, result: parseTable(state.table, { start: p.start, end: p.end }) });
  }

  async function save() {
    if (state.step !== "preview" || !state.result.rows.length) return;
    const { file, table, result, month } = state;
    setState({ step: "saving", file, table, result, month });
    setError(null);
    try {
      // Keep the original file too, so it can be downloaded later.
      let upload: { path: string; size: number } | null = null;
      const ticket = await requestUploadAction({ kind: "report", clientId }, { name: file.name, size: file.size, type: file.type });
      if (ticket.ok) {
        try {
          await putWithProgress(ticket.url, file, () => {});
          upload = { path: ticket.path, size: file.size };
        } catch {
          upload = null;
        }
      }
      const res = await importAdMetricsAction({
        clientId,
        platform,
        fileName: file.name,
        upload,
        currency: result.currency,
        daily: result.daily,
        visible,
        rows: result.rows,
      });
      if (!res.ok) {
        setError(res.error ?? t.common.unexpectedError);
        setState({ step: "preview", file, table, result, month });
        return;
      }
      setState({ step: "done" });
      router.refresh();
      setTimeout(() => setState({ step: "idle" }), 3000);
    } catch {
      setError(t.common.unexpectedError);
      setState({ step: "preview", file, table, result, month });
    }
  }

  if (state.step === "preview" || state.step === "saving") {
    const r = state.result;
    const sums = sumRows(r.rows);
    const currency = r.currency ?? "SAR";
    const saving = state.step === "saving";
    const missing = SHOWN_COLUMNS.filter((c) => !r.columns[c] && !(c === "starts" && r.columns.day) && !(c === "day" && r.columns.starts));
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-line bg-canvas p-3">
          <FileSpreadsheet size={20} className="shrink-0 text-emerald-700" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{state.file.name}</p>
            <p className="text-xs text-muted">
              {r.periodStart && r.periodEnd
                ? fmt(t.reports.previewRange, { from: formatDay(r.periodStart, locale, true), to: formatDay(r.periodEnd, locale, true) })
                : t.reports.needsPeriod}
            </p>
          </div>
        </div>

        {r.needsPeriod || state.month ? (
          <label className="block space-y-1">
            <span className="text-xs font-semibold">{t.reports.periodMonthLabel}</span>
            <Input type="month" dir="ltr" value={state.month ?? ""} onChange={(e) => setMonth(e.target.value)} />
          </label>
        ) : null}

        {r.rows.length > 0 && (
          <>
            <div className="text-sm font-semibold">{t.reports.previewTitle}</div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              {[
                [t.reports.kpi.spend, formatMoney(sums.spend, currency, locale)],
                [t.reports.kpi.results, formatNumber(sums.results, locale)],
                [t.reports.kpi.impressions, formatNumber(sums.impressions, locale)],
                [t.reports.kpi.link_clicks, formatNumber(sums.link_clicks, locale)],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg bg-canvas px-3 py-2">
                  <dt className="text-muted">{k}</dt>
                  <dd className="mt-0.5 text-sm font-bold ltr-text">{v}</dd>
                </div>
              ))}
            </dl>
            <ul className="space-y-1 text-xs text-muted">
              <li>{fmt(t.reports.previewRows, { count: formatNumber(r.rows.length, locale) })}</li>
              <li className={r.daily ? "text-emerald-700" : ""}>{r.daily ? t.reports.previewDaily : t.reports.previewRange2}</li>
              {r.skipped > 0 && <li>{fmt(t.reports.previewSkipped, { count: r.skipped })}</li>}
              {missing.length > 0 && (
                <li>
                  {t.reports.columnsMissing}: {missing.map((c) => (c === "starts" || c === "day" ? "Day" : t.reports.kpi[c as keyof typeof t.reports.kpi] ?? (c === "campaign" ? t.reports.campaign : c === "result_type" ? t.reports.resultType : c))).join("، ")}
                </li>
              )}
            </ul>
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{t.reports.replaceHint}</p>

            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-xs font-medium">
                {t.reports.platform}
                <select value={platform} onChange={(e) => setPlatform(e.target.value as AdPlatform)} className="h-8 rounded-md border border-line bg-panel px-2 text-xs">
                  {AD_PLATFORMS.map((p) => (
                    <option key={p} value={p}>{t.reports.platforms[p]}</option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} className="size-4 accent-[#E31B22]" />
                {t.reports.shareWithClient}
              </label>
            </div>
          </>
        )}

        {error && <Alert>{error}</Alert>}

        <div className="flex gap-2">
          <Button type="button" onClick={save} disabled={saving || r.rows.length === 0}>
            {saving ? <Loader2 size={16} className="animate-spin" /> : <UploadCloud size={16} />}
            {saving ? t.reports.saving : t.reports.save}
          </Button>
          <Button type="button" variant="secondary" onClick={() => setState({ step: "idle" })} disabled={saving}>
            {t.reports.cancel}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          choose(e.dataTransfer.files?.[0]);
        }}
        disabled={state.step === "reading"}
        className={cn(
          "flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors",
          dragging ? "border-brand bg-brand-soft" : "border-line hover:border-ink-2",
        )}
      >
        {state.step === "reading" ? (
          <Loader2 size={24} className="animate-spin text-muted" />
        ) : state.step === "done" ? (
          <CheckCircle2 size={24} className="text-emerald-600" />
        ) : (
          <FileSpreadsheet size={24} className="text-muted" />
        )}
        <span className="text-sm font-semibold">
          {state.step === "reading" ? t.reports.reading : state.step === "done" ? t.reports.saved : t.reports.chooseFile}
        </span>
        {state.step === "idle" && <span className="text-xs text-muted">{t.reports.dropHere} · .xlsx / .csv</span>}
      </button>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
        className="hidden"
        onChange={(e) => {
          choose(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {state.step === "idle" && state.error && <Alert>{state.error}</Alert>}
      <p className="text-xs leading-relaxed text-muted">{t.reports.importHint}</p>
    </div>
  );
}
