"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyIncidentState } from "@/components/dashboard/EmptyIncidentState";
import { LogLevelLabel, SeverityBadge } from "@/components/dashboard/SeverityBadge";
import { Card } from "@/components/ui/Card";
import { ArrowLeftIcon, TerminalIcon } from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatDuration, formatUtcDateTime, formatUtcTime, pluralize } from "@/lib/format";
import type { ActionKind, Incident, IncidentAction } from "@/types/incident";
import { evidenceAnchor, IncidentTimeline } from "./IncidentTimeline";
import { SourceExcerpt } from "./SourceExcerpt";

const SIGNAL_LABEL: Record<string, string> = {
  "critical-severity": "critical level",
  "error-severity": "error level",
  timeout: "timeout",
  "repeated-pattern": "repeated pattern",
};

const ACTION_SECTIONS: { kind: ActionKind; title: string; description: string }[] = [
  { kind: "investigation", title: "Investigate", description: "Confirm the hypothesis before changing anything." },
  { kind: "remediation", title: "Remediate", description: "Steps to restore service." },
  { kind: "rollback", title: "Roll back", description: "Undo a recent change if it is implicated." },
  { kind: "general", title: "Other runbook steps", description: "Steps the engine could not classify by heading or verb." },
];

function Section({ id, title, eyebrow, children }: { id: string; title: string; eyebrow?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 id={id} className="mt-0.5 text-lg font-semibold text-fg">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function SignalChips({ signals }: { signals: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Signals">
      {signals.map((signal) => (
        <li key={signal} className="rounded border border-line bg-raised px-1.5 text-[0.6875rem] text-fg-2">
          {SIGNAL_LABEL[signal] ?? signal}
        </li>
      ))}
    </ul>
  );
}

function ActionItem({ action }: { action: IncidentAction }) {
  return (
    <li className="rounded-lg border border-line bg-inset p-3">
      <p className="text-sm text-fg">{action.text}</p>
      {action.command && (
        <pre
          tabIndex={0}
          aria-label={`Command for: ${action.text}`}
          className="mt-2 overflow-x-auto rounded-md border border-line bg-canvas px-3 py-2 font-mono text-xs text-fg-2"
        >
          <span className="sr-only">Command: </span>
          <TerminalIcon className="mr-2 inline h-3.5 w-3.5 text-fg-muted" />
          <code>{action.command}</code>
        </pre>
      )}
      <p className="mt-1.5 text-[0.6875rem] text-fg-muted">
        {action.sourceFile}:{action.lineNumber} · “{action.sectionHeading}” ·{" "}
        {action.classifiedBy === "section-heading"
          ? "classified by section heading"
          : action.classifiedBy === "step-verb"
            ? "classified by leading verb"
            : "unclassified"}
        {action.fromMatchedSection && " · in a matched section"}
      </p>
    </li>
  );
}

function IncidentDetail({ incident }: { incident: Incident }) {
  const totalActions = ACTION_SECTIONS.reduce((sum, section) => sum + incident.actions[section.kind].length, 0);

  return (
    <article className="space-y-10" aria-labelledby="incident-title">
      <header className="space-y-4 border-b border-line pb-7">
        <Link href="/incidents" className="inline-flex items-center gap-1.5 text-sm text-fg-2 hover:text-fg">
          <ArrowLeftIcon className="h-4 w-4" />
          Incident queue
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          <SeverityBadge severity={incident.severity} />
          <span className="font-mono text-sm text-fg-muted">{incident.id}</span>
        </div>
        <h1 id="incident-title" className="text-2xl font-semibold tracking-tight text-fg sm:text-3xl">
          {incident.title}
        </h1>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-fg-muted">First seen</dt>
            <dd className="tabular mt-0.5 text-fg">{incident.timed ? formatUtcDateTime(incident.firstSeen) : "No timestamps"}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">Duration</dt>
            <dd className="tabular mt-0.5 text-fg">{formatDuration(incident.firstSeen, incident.lastSeen)}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">Anomalous events</dt>
            <dd className="tabular mt-0.5 text-fg">
              {incident.anomalousEventCount.toLocaleString("en-US")}{" "}
              <span className="text-fg-muted">({pluralize(incident.signalCount, "signal")})</span>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">Evidence strength</dt>
            <dd className="mt-0.5 capitalize text-fg">{incident.evidenceStrength}</dd>
          </div>
        </dl>
      </header>

      <Section id="hypothesis-heading" eyebrow="Deterministic assessment" title="Working hypothesis">
        <Card className="space-y-4 p-5">
          <p className="text-sm leading-relaxed text-fg">{incident.hypothesis}</p>
          <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
            <div>
              <h3 className="text-xs font-semibold text-fg-2">Why {incident.severity} severity</h3>
              <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-fg-2">
                {incident.severityReasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </div>
            <div>
              <h3 className="text-xs font-semibold text-fg-2">Why {incident.evidenceStrength} evidence strength</h3>
              {incident.evidenceStrengthReasons.length > 0 ? (
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-fg-2">
                  {incident.evidenceStrengthReasons.map((reason) => <li key={reason}>{reason}</li>)}
                </ul>
              ) : (
                <p className="mt-1.5 text-xs text-fg-2">No corroborating factors (repetition, runbook match, exact timestamps) were found.</p>
              )}
            </div>
          </div>
        </Card>
      </Section>

      <Section id="impact-heading" eyebrow="Blast radius" title={`Services affected (${incident.services.length})`}>
        <Card className="overflow-x-auto" tabIndex={0} role="region" aria-label="Services affected table">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <caption className="sr-only">Anomalous activity per service</caption>
            <thead className="border-b border-line text-xs text-fg-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Service</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Anomalous events</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Worst level</th>
                <th scope="col" className="px-4 py-2.5 font-medium">First seen (UTC)</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Last seen (UTC)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {incident.services.map((service) => (
                <tr key={service.service}>
                  <th scope="row" className="px-4 py-2.5 font-mono text-xs font-medium text-fg">{service.service}</th>
                  <td className="tabular px-4 py-2.5 text-fg-2">{service.anomalousEvents.toLocaleString("en-US")}</td>
                  <td className="px-4 py-2.5"><LogLevelLabel level={service.maxSeverity} /></td>
                  <td className="tabular px-4 py-2.5 font-mono text-xs text-fg-2">{formatUtcTime(service.firstSeen)}</td>
                  <td className="tabular px-4 py-2.5 font-mono text-xs text-fg-2">{formatUtcTime(service.lastSeen)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      </Section>

      <Section id="timeline-heading" eyebrow="Sequence of events" title="Cross-service timeline">
        <Card className="p-5">
          <IncidentTimeline incident={incident} />
        </Card>
      </Section>

      <Section id="patterns-heading" eyebrow="Normalised message templates" title={`Failure patterns (${incident.patternCount})`}>
        <Card className="overflow-x-auto" tabIndex={0} role="region" aria-label="Failure patterns table">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="sr-only">Failure patterns with identifiers and numbers normalised</caption>
            <thead className="border-b border-line text-xs text-fg-muted">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Pattern</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Service</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Occurrences</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Signals</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {incident.patterns.map((pattern) => (
                <tr key={pattern.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <span className="font-mono text-[0.6875rem] text-fg-muted">{pattern.id}</span>
                    <p className="mt-0.5 font-mono text-xs break-all text-fg">{pattern.template}</p>
                  </td>
                  <td className="px-4 py-2.5 font-mono text-xs text-fg-2">{pattern.service}</td>
                  <td className="tabular px-4 py-2.5 text-fg-2">{pattern.occurrences.toLocaleString("en-US")}</td>
                  <td className="px-4 py-2.5"><SignalChips signals={pattern.signals} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {incident.patternCount > incident.patterns.length && (
          <p className="text-xs text-fg-muted">Showing the {incident.patterns.length} most significant of {incident.patternCount} patterns.</p>
        )}
      </Section>

      <Section
        id="evidence-heading"
        eyebrow="Log citations"
        title={`Evidence (${incident.evidence.length}${incident.evidenceTruncated ? ` of ${incident.anomalousEventCount.toLocaleString("en-US")}` : ""})`}
      >
        {incident.evidenceTruncated && (
          <p className="text-xs text-fg-2">
            Representative sample: the first and last occurrence of each pattern. All counts include every event.
          </p>
        )}
        <ol className="space-y-3">
          {incident.evidence.map((item, index) => (
            <li key={item.id} id={evidenceAnchor(index)} className="card scroll-mt-24 p-4 transition-shadow target:border-accent target:ring-1 target:ring-accent">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="font-semibold text-fg">Evidence {index + 1}</span>
                <span className="font-mono text-fg-2">{item.sourceFile}:{item.lineNumber}</span>
                <span className="font-mono text-fg-2">{item.service}</span>
                <LogLevelLabel level={item.severity} />
                <span className="tabular font-mono text-fg-muted">
                  {item.timestamp ? `${formatUtcTime(item.timestamp)} UTC` : "no timestamp"}
                  {item.timestampAssumption && item.timestampAssumption !== "none" && ` (${item.timestampAssumption.replace(/-/g, " ")})`}
                </span>
                <SignalChips signals={item.signals} />
              </div>
              <pre className="mt-2 overflow-x-auto font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-fg">
                {item.message}
              </pre>
              <SourceExcerpt fileName={item.sourceFile} startLine={item.lineNumber} label={`View ${item.sourceFile} around line ${item.lineNumber}`} />
            </li>
          ))}
        </ol>
      </Section>

      <Section id="runbooks-heading" eyebrow="Operational knowledge" title={`Matched runbook sections (${incident.runbookMatches.length})`}>
        {incident.runbookMatches.length === 0 ? (
          <Card className="p-5 text-sm text-fg-2">
            No uploaded runbook section shared enough distinctive terms with this incident’s log evidence. Upload a runbook for the affected services, or investigate manually.
          </Card>
        ) : (
          <ol className="space-y-3">
            {incident.runbookMatches.map((match) => (
              <li key={`${match.filename}:${match.startLine}`} className="card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-fg">{match.heading}</p>
                    <p className="mt-0.5 font-mono text-xs text-fg-2">
                      {match.filename} · lines {match.startLine}–{match.endLine} · {match.sectionKind} section
                    </p>
                  </div>
                  <div className="w-36 shrink-0">
                    <p className="tabular text-right text-xs text-fg-2">{Math.round(match.score * 100)}% term coverage</p>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-inset" aria-hidden="true">
                      <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(match.score * 100)}%` }} />
                    </div>
                  </div>
                </div>
                <p className="mt-2 text-xs text-fg-2">
                  Shared terms:{" "}
                  {match.matchedTerms.map((term, index) => (
                    <span key={term}>
                      {index > 0 && ", "}
                      <code className="rounded bg-inset px-1 font-mono text-fg">{term}</code>
                    </span>
                  ))}
                </p>
                <SourceExcerpt
                  fileName={match.filename}
                  startLine={match.startLine}
                  endLine={match.endLine}
                  context={0}
                  label={`View cited section (lines ${match.startLine}–${match.endLine})`}
                />
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Section id="actions-heading" eyebrow="Quoted from your runbooks" title="Action plan">
        {totalActions === 0 ? (
          <Card className="p-5 text-sm text-fg-2">
            No actionable list items were found in the matched runbook chapters.
          </Card>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {ACTION_SECTIONS.filter((section) => incident.actions[section.kind].length > 0).map((section) => (
              <Card key={section.kind} className="p-5">
                <h3 className="text-sm font-semibold text-fg">{section.title}</h3>
                <p className="mt-0.5 text-xs text-fg-muted">{section.description}</p>
                <ol className="mt-3 space-y-2">
                  {incident.actions[section.kind].map((action) => (
                    <ActionItem key={`${action.sourceFile}:${action.lineNumber}`} action={action} />
                  ))}
                </ol>
              </Card>
            ))}
          </div>
        )}
        <p className="text-xs text-fg-muted">Steps are quoted verbatim with their source line. Review them before execution.</p>
      </Section>

      <Section id="limitations-heading" title="Analysis limitations">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg-2">
          {incident.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
        </ul>
      </Section>
    </article>
  );
}

export function IncidentDetailView({ incidentId }: { incidentId: string }) {
  const { report } = useWorkspace();
  const incident = report?.incidents.find((item) => item.id === incidentId);

  if (!incident) {
    return (
      <div className="space-y-6">
        <Link href="/incidents" className="inline-flex items-center gap-1.5 text-sm text-fg-2 hover:text-fg">
          <ArrowLeftIcon className="h-4 w-4" />
          Incident queue
        </Link>
        <h1 className="text-2xl font-semibold text-fg">Incident {incidentId} is not available</h1>
        <p className="text-sm text-fg-2">
          {report
            ? "The current report does not contain this incident. Incident numbers are assigned per analysis run."
            : "Analysis results live only in this browser tab and are cleared on reload or when inputs change."}
        </p>
        <EmptyIncidentState showIntakeLinks />
      </div>
    );
  }

  return <IncidentDetail incident={incident} />;
}
