import { CheckCircle2, Clock, Download, FileSignature, ShieldCheck, Trash2 } from "lucide-react";
import { Badge, Card, CardHeader } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/ui/client";
import { fmt, formatBytes, formatDate, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { Contract } from "@/lib/contracts";
import { acknowledgeContractAction, deleteContractAction } from "@/lib/actions/contracts";
import { ContractForm } from "./contract-form";

export function ContractsCard(props: {
  clientId: string;
  contracts: Contract[];
  t: Dictionary;
  locale: Locale;
  canAdd?: boolean;
  canDelete?: boolean;
  canAcknowledge?: boolean;
}) {
  const { contracts, t, locale } = props;
  const day = (d: string | null) => (d ? formatDate(d, locale) : null);
  return (
    <Card>
      <CardHeader title={t.contracts.title} description={t.contracts.hint} />
      {contracts.length === 0 ? (
        <p className="flex items-center gap-2 border-t border-line px-5 py-4 text-sm text-muted">
          <FileSignature size={16} className="text-subtle" />
          {t.contracts.empty}
        </p>
      ) : (
        <ul className="divide-y divide-line border-t border-line">
          {contracts.map((c) => {
            const period = [day(c.starts_on), day(c.ends_on)].filter(Boolean).join(" – ");
            return (
              <li key={c.id} className="space-y-3 px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{c.title}</p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      <span className="ltr-text">{c.file_name}</span> · {formatBytes(c.size_bytes, locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {c.url && (
                      <a
                        href={c.url}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line px-3 text-xs font-semibold hover:border-ink"
                      >
                        <Download size={14} />
                        {t.files.download}
                      </a>
                    )}
                    {props.canDelete && (
                      <form action={deleteContractAction}>
                        <input type="hidden" name="id" value={c.id} />
                        <ConfirmSubmit variant="ghost" size="sm" message={t.contracts.deleteConfirm} title={t.common.delete} aria-label={t.common.delete}>
                          <Trash2 size={15} />
                        </ConfirmSubmit>
                      </form>
                    )}
                  </div>
                </div>

                <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                  {c.signed_on && <Row label={t.contracts.signedOn} value={day(c.signed_on)!} />}
                  {period && <Row label={t.contracts.period} value={period} />}
                  <Row
                    label={t.contracts.uploadedBy}
                    value={fmt(t.contracts.byOn, { name: c.uploader?.full_name ?? "—", date: formatDate(c.created_at, locale, true) })}
                  />
                </dl>
                {c.notes && <p className="whitespace-pre-line rounded-lg bg-canvas px-3 py-2 text-xs text-muted">{c.notes}</p>}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  {c.acknowledged_at ? (
                    <Badge tone="green">
                      <CheckCircle2 size={12} />
                      {fmt(t.contracts.acknowledged, {
                        name: c.acknowledger?.full_name ?? "—",
                        date: formatDate(c.acknowledged_at, locale, true),
                      })}
                    </Badge>
                  ) : props.canAcknowledge ? (
                    <form action={acknowledgeContractAction} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={c.id} />
                      <SubmitButton size="sm">
                        <CheckCircle2 size={14} />
                        {t.contracts.acknowledge}
                      </SubmitButton>
                      <span className="text-xs text-muted">{t.contracts.acknowledgeHint}</span>
                    </form>
                  ) : (
                    <Badge tone="amber">
                      <Clock size={12} />
                      {t.contracts.awaiting}
                    </Badge>
                  )}
                  <p className="flex items-center gap-1 text-[11px] text-subtle" title={t.contracts.fingerprintHint}>
                    <ShieldCheck size={12} />
                    SHA-256 <span className="ltr-text font-mono">{c.sha256.slice(0, 12)}…{c.sha256.slice(-6)}</span>
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {props.canAdd &&
        (contracts.length === 0 ? (
          <ContractForm clientId={props.clientId} />
        ) : (
          <details className="group border-t border-line">
            <summary className="cursor-pointer list-none px-5 py-3 text-xs font-semibold text-muted hover:text-ink">+ {t.contracts.addAnother}</summary>
            <ContractForm clientId={props.clientId} />
          </details>
        ))}
    </Card>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt className="text-muted">{label}:</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}
