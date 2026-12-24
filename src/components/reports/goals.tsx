import { Target } from "lucide-react";
import { cn } from "@/lib/cn";
import { fmt, formatDay, formatMoney, formatMoneyExact, formatNumber, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import { paceTone, type Goals } from "@/lib/health";

const TONE = {
  good: { bar: "bg-emerald-500", text: "text-emerald-700" },
  warn: { bar: "bg-amber-500", text: "text-amber-700" },
  bad: { bar: "bg-brand", text: "text-brand-dark" },
  none: { bar: "bg-ink", text: "text-muted" },
} as const;

function Meter({ value, max, marker, tone }: { value: number; max: number; marker?: number; tone: keyof typeof TONE }) {
  const scale = Math.max(max, value, marker ?? 0) || 1;
  return (
    <div className="relative mt-2 h-2.5 rounded-full bg-canvas">
      <div className={cn("h-full rounded-full", TONE[tone].bar)} style={{ width: `${Math.min((value / scale) * 100, 100)}%` }} />
      {marker !== undefined && marker > 0 && (
        <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-ink/70" style={{ insetInlineStart: `${Math.min((marker / scale) * 100, 100)}%` }} aria-hidden />
      )}
    </div>
  );
}

/** What the goal counts: the custom label, else the result kind, else "Results". */
export function goalLabel(client: { target_label: string | null; target_result_type: string | null }, t: Dictionary) {
  return client.target_label || (client.target_result_type ? t.reports.resultTypes[client.target_result_type as keyof typeof t.reports.resultTypes] : null) || null;
}

export function hasGoals(g: Goals) {
  return Boolean(g.pacing || g.results || g.cpr);
}

/** Budget pacing and goal progress. `compact` drops the explanations (portal home, PDF). */
export function GoalsPanel({
  goals,
  currency,
  locale,
  t,
  label,
  compact = false,
  className,
}: {
  goals: Goals;
  currency: string;
  locale: Locale;
  t: Dictionary;
  label: string | null;
  compact?: boolean;
  className?: string;
}) {
  if (!hasGoals(goals)) return null;
  const { pacing, results, cpr } = goals;
  const pTone = paceTone(pacing?.pace ?? null);
  const resRatio = results?.projected != null ? results.projected / results.target : null;
  const rTone = resRatio === null ? "none" : resRatio >= 0.95 ? "good" : resRatio >= 0.7 ? "warn" : "bad";
  const cTone = cpr?.actual == null ? "none" : cpr.actual <= cpr.target ? "good" : cpr.actual <= cpr.target * 1.2 ? "warn" : "bad";
  const unit = label || t.reports.kpi.results;
  const items = [
    pacing && (
      <div key="pace">
        <p className="flex items-baseline justify-between gap-2 text-xs font-semibold text-muted">
          <span>{t.goals.budget}</span>
          <span className={cn("font-bold", TONE[pTone].text)}>{pacing.pace === null ? t.goals.noData : t.goals.pace[pTone]}</span>
        </p>
        <p className="mt-1 text-lg font-extrabold">
          <span className="ltr-text">{formatMoney(pacing.spend, currency, locale)}</span>
          <span className="text-sm font-semibold text-muted"> / <span className="ltr-text">{formatMoney(pacing.budget, currency, locale)}</span></span>
        </p>
        <Meter value={pacing.spend} max={pacing.budget} marker={pacing.projected ?? undefined} tone={pTone} />
        {!compact && pacing.projected !== null && pacing.asOf && (
          <p className="mt-1.5 text-[11px] text-muted">
            {fmt(t.goals.projected, { amount: formatMoney(pacing.projected, currency, locale), date: formatDay(pacing.asOf, locale) })}
          </p>
        )}
      </div>
    ),
    results && (
      <div key="results">
        <p className="flex items-baseline justify-between gap-2 text-xs font-semibold text-muted">
          <span>{fmt(t.goals.resultsOf, { label: unit })}</span>
          <span className={cn("font-bold", TONE[rTone].text)}>{resRatio === null ? t.goals.noData : t.goals.results[rTone]}</span>
        </p>
        <p className="mt-1 text-lg font-extrabold">
          <span className="ltr-text">{formatNumber(results.actual, locale)}</span>
          <span className="text-sm font-semibold text-muted"> / <span className="ltr-text">{formatNumber(results.target, locale)}</span></span>
        </p>
        <Meter value={results.actual} max={results.target} marker={results.projected ?? undefined} tone={rTone} />
        {!compact && results.projected !== null && (
          <p className="mt-1.5 text-[11px] text-muted">{fmt(t.goals.resultsProjected, { n: formatNumber(results.projected, locale) })}</p>
        )}
      </div>
    ),
    cpr && (
      <div key="cpr">
        <p className="flex items-baseline justify-between gap-2 text-xs font-semibold text-muted">
          <span>{t.goals.cpr}</span>
          <span className={cn("font-bold", TONE[cTone].text)}>{cpr.actual == null ? t.goals.noData : t.goals.cprTone[cTone]}</span>
        </p>
        <p className="mt-1 text-lg font-extrabold">
          <span className="ltr-text">{formatMoneyExact(cpr.actual, currency, locale)}</span>
          <span className="text-sm font-semibold text-muted"> / <span className="ltr-text">{formatMoneyExact(cpr.target, currency, locale)}</span></span>
        </p>
        <Meter value={cpr.actual ?? 0} max={cpr.target} tone={cTone} />
        {!compact && <p className="mt-1.5 text-[11px] text-muted">{t.goals.cprHint}</p>}
      </div>
    ),
  ].filter(Boolean);
  return (
    <div className={cn("rounded-[var(--radius-card)] border border-line bg-panel p-5 shadow-[var(--shadow-card)]", className)}>
      <p className="mb-4 flex items-center gap-2 text-sm font-bold">
        <Target size={16} className="text-brand" />
        {t.goals.title}
      </p>
      <div className={cn("grid gap-6", items.length > 1 && "sm:grid-cols-2", items.length > 2 && "lg:grid-cols-3")}>{items}</div>
    </div>
  );
}
