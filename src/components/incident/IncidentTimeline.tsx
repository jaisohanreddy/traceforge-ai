import { LogLevelLabel } from "@/components/dashboard/SeverityBadge";
import { formatUtcTime } from "@/lib/format";
import type { Incident } from "@/types/incident";

export function evidenceAnchor(index: number): string {
  return `evidence-${index + 1}`;
}

/**
 * Cross-service timeline: a swimlane overview (one lane per service, purely
 * visual) followed by the accessible chronological list it summarises.
 */
export function IncidentTimeline({ incident }: { incident: Incident }) {
  const entries = incident.timeline;
  const evidenceIndex = new Map(incident.evidence.map((item, index) => [item.id, index]));
  const times = entries.map((entry) => (entry.timestamp ? Date.parse(entry.timestamp) : null)).filter((value): value is number => value !== null);
  const start = times.length > 0 ? Math.min(...times) : null;
  const end = times.length > 0 ? Math.max(...times) : null;
  const span = start !== null && end !== null ? Math.max(end - start, 1) : 1;

  const lanes = [...new Set(entries.map((entry) => entry.service))];

  return (
    <div className="space-y-5">
      {incident.timed && start !== null && end !== null && (
        <figure aria-hidden="true" className="overflow-hidden rounded-xl border border-line bg-inset p-4">
          <div className="space-y-2.5">
            {lanes.map((lane) => (
              <div key={lane} className="flex items-center gap-3">
                <span className="w-28 shrink-0 truncate text-right font-mono text-[0.6875rem] text-fg-2 sm:w-36">{lane}</span>
                <div className="relative h-5 flex-1 rounded bg-surface">
                  <div className="absolute inset-y-1/2 left-0 right-0 h-px bg-line" />
                  {entries.map((entry, index) =>
                    entry.service === lane && entry.timestamp ? (
                      <span
                        key={index}
                        title={`${formatUtcTime(entry.timestamp)} ${entry.service}: ${entry.summary}`}
                        className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-inset ${
                          entry.kind === "context"
                            ? "bg-context"
                            : entry.severity === "critical"
                              ? "bg-sev-critical"
                              : entry.severity === "error"
                                ? "bg-sev-critical/80"
                                : "bg-sev-high"
                        }`}
                        style={{ left: `${((Date.parse(entry.timestamp) - start) / span) * 96 + 2}%` }}
                      />
                    ) : null,
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex justify-between pl-31 font-mono text-[0.6875rem] text-fg-muted sm:pl-39">
            <span>{formatUtcTime(new Date(start).toISOString())} UTC</span>
            <span>{formatUtcTime(new Date(end).toISOString())} UTC</span>
          </div>
        </figure>
      )}

      <ol className="relative space-y-0 border-l border-line pl-5">
        {entries.map((entry, index) => {
          const evidence = entry.evidenceId ? evidenceIndex.get(entry.evidenceId) : undefined;
          return (
            <li key={`${entry.sourceFile}:${entry.lineNumber}:${index}`} className="relative pb-4 last:pb-0">
              <span
                className={`absolute top-1.5 -left-[1.6875rem] h-2.5 w-2.5 rounded-full border-2 border-surface ${
                  entry.kind === "context" ? "bg-context" : "bg-sev-critical"
                }`}
                aria-hidden="true"
              />
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <time className="tabular font-mono text-fg" dateTime={entry.timestamp ?? undefined}>
                  {entry.timestamp ? `${formatUtcTime(entry.timestamp)} UTC` : "No timestamp"}
                </time>
                <span className="font-mono text-fg-2">{entry.service}</span>
                <LogLevelLabel level={entry.severity} />
                {entry.kind === "context" ? (
                  <span className="rounded border border-context-line bg-context-bg px-1.5 text-[0.6875rem] text-context">
                    Context, not anomalous
                  </span>
                ) : evidence !== undefined ? (
                  <a href={`#${evidenceAnchor(evidence)}`} className="text-accent underline-offset-2 hover:underline">
                    Evidence {evidence + 1}
                  </a>
                ) : null}
              </div>
              <p className="mt-1 font-mono text-xs break-words text-fg-2">{entry.summary}</p>
              <p className="mt-0.5 text-[0.6875rem] text-fg-muted">
                {entry.sourceFile}:{entry.lineNumber}
              </p>
            </li>
          );
        })}
      </ol>
      {incident.contextEventCount > incident.timeline.filter((entry) => entry.kind === "context").length && (
        <p className="text-xs text-fg-muted">
          {incident.contextEventCount} nearby warnings exist; the timeline shows the first ones.
        </p>
      )}
    </div>
  );
}
