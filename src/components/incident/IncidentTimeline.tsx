"use client";

import { useState } from "react";
import { LogLevelLabel } from "@/components/ui/SeverityBadge";
import { formatUtcTime } from "@/lib/format";
import type { Incident } from "@/types/incident";
import { CONTEXT_TONE, LOG_LEVEL_TONES } from "@/components/ui/tones";

/** Marker colour follows the line's own level; context lines use the context tone. */
function markerFill(entry: Incident["timeline"][number]): string {
  return entry.kind === "context" ? CONTEXT_TONE.fill : LOG_LEVEL_TONES[entry.severity].fill;
}

export function evidenceAnchor(index: number): string {
  return `evidence-${index + 1}`;
}

/**
 * Cross-service timeline: a swimlane overview (one lane per service, purely
 * visual) followed by the accessible chronological list it summarises.
 */
export function IncidentTimeline({ incident }: { incident: Incident }) {
  const [serviceFilter, setServiceFilter] = useState<string | null>(null);
  const allEntries = incident.timeline;
  const entries = serviceFilter ? allEntries.filter((entry) => entry.service === serviceFilter) : allEntries;
  const evidenceIndex = new Map(incident.evidence.map((item, index) => [item.id, index]));
  const times = allEntries.map((entry) => (entry.timestamp ? Date.parse(entry.timestamp) : null)).filter((value): value is number => value !== null);
  const start = times.length > 0 ? Math.min(...times) : null;
  const end = times.length > 0 ? Math.max(...times) : null;
  const span = start !== null && end !== null ? Math.max(end - start, 1) : 1;

  const lanes = [...new Set(allEntries.map((entry) => entry.service))];

  return (
    <div className="space-y-5">
      {lanes.length > 1 && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter timeline by service">
          {[null, ...lanes].map((lane) => {
            const pressed = serviceFilter === lane;
            return (
              <button
                key={lane ?? "__all"}
                type="button"
                aria-pressed={pressed}
                onClick={() => setServiceFilter(lane)}
                className={`rounded-md border px-2.5 py-1 font-mono text-xs transition-colors duration-150 ${
                  pressed ? "border-accent bg-accent-soft text-fg" : "border-line text-fg-2 hover:border-line-strong hover:text-fg"
                }`}
              >
                {lane ?? "All services"}
              </button>
            );
          })}
          <p className="text-xs text-fg-muted" aria-live="polite">
            {serviceFilter
              ? `Showing ${entries.length} of ${allEntries.length} timeline events for ${serviceFilter}.`
              : `${allEntries.length} timeline events.`}
          </p>
        </div>
      )}

      {incident.timed && start !== null && end !== null && (
        <figure aria-hidden="true" className="overflow-hidden rounded-lg border border-line bg-inset p-4">
          <div className="space-y-2.5">
            {lanes.map((lane) => (
              <div key={lane} className="flex items-center gap-3">
                {/* Dim only the track when filtered: labels keep AA contrast. */}
                <span
                  className={`w-28 shrink-0 truncate text-right font-mono text-[0.6875rem] transition-colors duration-200 sm:w-36 ${
                    serviceFilter && serviceFilter !== lane ? "text-fg-muted" : "text-fg-2"
                  }`}
                >
                  {lane}
                </span>
                <div
                  className={`relative h-5 flex-1 rounded bg-surface transition-opacity duration-200 ${
                    serviceFilter && serviceFilter !== lane ? "opacity-35" : ""
                  }`}
                >
                  <div className="absolute inset-y-1/2 left-0 right-0 h-px bg-line" />
                  {allEntries.map((entry, index) => {
                    if (entry.service !== lane || !entry.timestamp) return null;
                    const evidence = entry.evidenceId ? evidenceIndex.get(entry.evidenceId) : undefined;
                    // Mouse shortcut to the cited evidence; the figure is aria-hidden and
                    // keyboard users reach the same link in the list below.
                    const Marker = evidence !== undefined ? "a" : "span";
                    return (
                      <Marker
                        key={index}
                        {...(evidence !== undefined ? { href: `#${evidenceAnchor(evidence)}`, tabIndex: -1 } : {})}
                        title={`${formatUtcTime(entry.timestamp)} ${entry.service}: ${entry.summary}`}
                        className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 transition-transform hover:scale-150 -translate-y-1/2 rounded-full border-2 border-inset ${markerFill(entry)}`}
                        style={{ left: `${((Date.parse(entry.timestamp) - start) / span) * 96 + 2}%` }}
                      />
                    );
                  })}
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
                className={`absolute top-1.5 -left-[1.6875rem] h-2.5 w-2.5 rounded-full border-2 border-surface ${markerFill(entry)}`}
                aria-hidden="true"
              />
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <time className="tabular font-mono text-fg" dateTime={entry.timestamp ?? undefined}>
                  {entry.timestamp ? `${formatUtcTime(entry.timestamp)} UTC` : "No timestamp"}
                </time>
                <span className="font-mono text-fg-2">{entry.service}</span>
                <LogLevelLabel level={entry.severity} />
                {entry.kind === "context" ? (
                  <span className={`rounded border px-1.5 text-[0.6875rem] ${CONTEXT_TONE.chip}`}>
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
      {!serviceFilter && incident.contextEventCount > incident.timeline.filter((entry) => entry.kind === "context").length && (
        <p className="text-xs text-fg-muted">
          {incident.contextEventCount} nearby warnings exist; the timeline shows the first ones.
        </p>
      )}
    </div>
  );
}
