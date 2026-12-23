import { ExternalLink, Video } from "lucide-react";
import { ClientLogo, clientName } from "@/components/app/bits";
import { formatDate, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/en";
import type { ClientRequest } from "@/lib/requests";

export function MeetingsList({ meetings, t, locale, showClient }: { meetings: ClientRequest[]; t: Dictionary; locale: Locale; showClient?: boolean }) {
  if (meetings.length === 0) return <p className="border-t border-line px-5 py-4 text-sm text-muted">{t.requests.noUpcoming}</p>;
  return (
    <ul className="divide-y divide-line border-t border-line">
      {meetings.map((m) => (
        <li key={m.id} className="flex items-start gap-3 px-5 py-3">
          <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-700">
            <Video size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{m.title}</p>
            <p className="text-xs font-bold text-ink-2">{m.scheduled_at ? formatDate(m.scheduled_at, locale, true) : "—"}</p>
            <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
              {showClient && m.client && (
                <span className="inline-flex items-center gap-1">
                  <ClientLogo client={m.client} size={14} />
                  {clientName(m.client, locale)}
                </span>
              )}
              {m.meeting_mode && <span>{t.requests.modes[m.meeting_mode]}</span>}
            </p>
          </div>
          {m.meeting_url && (
            <a href={m.meeting_url} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-lg border border-line px-2.5 text-xs font-semibold hover:border-ink">
              {t.requests.join}
              <ExternalLink size={11} />
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
