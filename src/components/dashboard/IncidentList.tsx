import Link from "next/link";
import { ChevronRightIcon, ClockIcon } from "@/components/ui/Icons";
import { formatDuration, formatUtcDateTime, pluralize } from "@/lib/format";
import type { Incident } from "@/types/incident";
import { SeverityBadge } from "./SeverityBadge";

const STRENGTH_LABEL = { high: "Strong evidence", medium: "Moderate evidence", low: "Limited evidence" } as const;

export function IncidentList({ incidents }: { incidents: readonly Incident[] }) {
  return (
    <ol className="space-y-3">
      {incidents.map((incident, index) => (
        <li key={incident.id} className="animate-fade-up" style={{ animationDelay: `${Math.min(index, 6) * 60}ms` }}>
          <Link
            href={`/incidents/${incident.id}`}
            className="card group flex items-start gap-4 p-4 transition-colors hover:border-line-strong hover:bg-hover sm:p-5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={incident.severity} />
                <span className="font-mono text-xs text-fg-muted">{incident.id}</span>
                <span className="text-xs text-fg-muted">· {STRENGTH_LABEL[incident.evidenceStrength]}</span>
              </div>
              <h3 className="mt-2 text-base font-semibold text-fg group-hover:text-white">{incident.title}</h3>
              <p className="mt-1 line-clamp-2 text-sm text-fg-2">{incident.hypothesis}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-fg-2">
                <span className="inline-flex items-center gap-1.5">
                  <ClockIcon className="h-3.5 w-3.5 text-fg-muted" />
                  {incident.timed
                    ? `${formatUtcDateTime(incident.firstSeen)} · ${formatDuration(incident.firstSeen, incident.lastSeen)}`
                    : "No timestamps"}
                </span>
                <span className="tabular">
                  {pluralize(incident.anomalousEventCount, "anomalous event")}
                </span>
                <span>
                  {incident.runbookMatches.length > 0
                    ? `Runbook: ${incident.runbookMatches[0]!.filename}`
                    : "No runbook match"}
                </span>
              </div>
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Affected services">
                {incident.services.map((service) => (
                  <li
                    key={service.service}
                    className="rounded-md border border-line bg-inset px-2 py-0.5 font-mono text-[0.6875rem] text-fg-2"
                  >
                    {service.service}
                  </li>
                ))}
              </ul>
            </div>
            <ChevronRightIcon className="mt-1 h-5 w-5 shrink-0 text-fg-muted transition-transform group-hover:translate-x-0.5 group-hover:text-fg" />
          </Link>
        </li>
      ))}
    </ol>
  );
}
