"use client";

import { useEffect, useState, type ReactNode } from "react";
import { evidenceAnchor, IncidentTimeline } from "@/components/incident/IncidentTimeline";
import { SourceExcerpt } from "@/components/incident/SourceExcerpt";
import { CheckIcon, CopyIcon } from "@/components/ui/Icons";
import { stagger } from "@/components/ui/motion";
import { LogLevelLabel, SeverityBadge } from "@/components/ui/SeverityBadge";
import { formatDuration, formatUtcDateTime, formatUtcTime, pluralize } from "@/lib/format";
import type { ActionKind, Incident, IncidentAction } from "@/types/incident";

const ACTION_GROUPS: { kind: ActionKind; title: string }[] = [
  { kind: "investigation", title: "Investigate" },
  { kind: "remediation", title: "Fix" },
  { kind: "rollback", title: "Roll back" },
  { kind: "general", title: "Other steps" },
];

const SECTION_KIND_LABEL: Record<string, string> = {
  topic: "Overview",
  symptoms: "Symptoms",
  investigation: "Investigation",
  remediation: "Remediation",
  rollback: "Rollback",
  escalation: "Escalation",
};

const SIGNAL_LABEL: Record<string, string> = {
  "critical-severity": "critical level",
  "error-severity": "error level",
  timeout: "timeout",
  "repeated-pattern": "repeated pattern",
};

/** The first step to take: investigate before changing anything, when the runbook allows. */
export function nextAction(incident: Incident): IncidentAction | null {
  const { investigation, remediation, general, rollback } = incident.actions;
  return investigation[0] ?? remediation[0] ?? general[0] ?? rollback[0] ?? null;
}

function Section({ id, title, index, children, aside }: { id: string; title: string; index: number; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-labelledby={id} className="reveal" style={stagger(index)}>
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h3 id={id} className="text-[0.9375rem] font-semibold text-fg">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="rounded border border-line-strong/50 px-1.5 py-px text-[0.6875rem] font-medium tracking-wide text-fg-2 uppercase">
      {children}
    </span>
  );
}

function CommandBlock({ command, label }: { command: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const canCopy = typeof navigator !== "undefined" && typeof navigator.clipboard?.writeText === "function";
  return (
    <div className="mt-3 flex items-start gap-2 rounded-md border border-line bg-inset">
      <pre tabIndex={0} aria-label={`Command for: ${label}`} className="min-w-0 flex-1 overflow-x-auto px-3 py-2 font-mono text-xs leading-relaxed text-fg">
        <code>{command}</code>
      </pre>
      {canCopy && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard.writeText(command).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1_500);
            });
          }}
          className="m-1 inline-flex h-7 shrink-0 items-center gap-1 rounded px-2 text-xs text-fg-muted transition-colors hover:bg-hover hover:text-fg"
        >
          {copied ? <CheckIcon className="h-3.5 w-3.5" /> : <CopyIcon className="h-3.5 w-3.5" />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      )}
    </div>
  );
}

function SourceRef({ action }: { action: IncidentAction }) {
  return (
    <p className="mt-2 text-xs text-fg-muted">
      Quoted from <span className="font-mono text-fg-2">{action.sourceFile}</span>, line {action.lineNumber} · “{action.sectionHeading}”
    </p>
  );
}

/**
 * Timeline entries link to evidence that sits in a collapsed disclosure. When
 * such a link is activated (click or Enter), open every <details> around the
 * target first, so the browser's own fragment navigation scrolls to and
 * highlights a line that is already laid out.
 */
function useRevealLinkedEvidence() {
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const link = (event.target as Element | null)?.closest?.('a[href^="#evidence-"]');
      const id = link?.getAttribute("href")?.slice(1);
      const target = id ? document.getElementById(id) : null;
      for (let node = target?.parentElement; node; node = node.parentElement) {
        if (node instanceof HTMLDetailsElement && !node.open) {
          // Open without the height animation so the browser scrolls to the
          // line's final position; later toggles animate as usual.
          node.dataset.instant = "";
          node.open = true;
          const opened = node;
          window.setTimeout(() => delete opened.dataset.instant, 400);
        }
      }
    }
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
}

function Disclosure({ summary, children }: { summary: ReactNode; children: ReactNode }) {
  return (
    <details className="disclosure group">
      <summary className="inline-flex items-center gap-1.5 rounded py-1 text-sm text-fg-2 hover:text-fg">
        <span aria-hidden="true" className="inline-block transition-transform duration-200 group-open:rotate-90">›</span>
        {summary}
      </summary>
      <div className="pt-3">{children}</div>
    </details>
  );
}

export function IncidentPanel({ incident, runbooksProvided }: { incident: Incident; runbooksProvided: boolean }) {
  useRevealLinkedEvidence();
  const action = nextAction(incident);
  const totalActions = ACTION_GROUPS.reduce((sum, group) => sum + incident.actions[group.kind].length, 0);
  const otherServices = incident.services.length - 1;

  return (
    <article aria-labelledby="incident-title" className="min-w-0 space-y-10">
      <header className="reveal" style={stagger(0)}>
        <div className="flex items-center gap-2.5">
          <SeverityBadge severity={incident.severity} />
          <span className="font-mono text-xs text-fg-muted">{incident.id}</span>
        </div>
        <h2 id="incident-title" tabIndex={-1} className="mt-3 text-2xl font-semibold tracking-[-0.01em] text-fg outline-none">
          {incident.title}
        </h2>
        <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-fg-muted">Affected service</dt>
            <dd className="mt-0.5 text-fg">
              <span className="font-mono">{incident.primaryService}</span>
              {otherServices > 0 && <span className="text-fg-2"> +{otherServices} more</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">First seen</dt>
            <dd className="tabular mt-0.5 text-fg">{incident.timed ? formatUtcDateTime(incident.firstSeen) : "No timestamps"}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">Last seen</dt>
            <dd className="tabular mt-0.5 text-fg">
              {incident.timed ? formatUtcDateTime(incident.lastSeen) : "No timestamps"}
              {incident.timed && <span className="text-fg-muted"> · {formatDuration(incident.firstSeen, incident.lastSeen)}</span>}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">Relevant events</dt>
            <dd className="tabular mt-0.5 text-fg">{incident.anomalousEventCount.toLocaleString("en-US")}</dd>
          </div>
        </dl>
      </header>

      <Section id="cause-heading" title="Probable cause" index={1}>
        <div className="grid gap-px overflow-hidden rounded-xl border border-line bg-line md:grid-cols-2">
          <div className="bg-surface p-5">
            <div className="flex items-center gap-2">
              <Tag>Detected</Tag>
              <p className="text-sm font-medium text-fg">What the logs show</p>
            </div>
            <ul className="mt-3 space-y-2 text-sm text-fg-2">
              {incident.severityReasons.map((reason) => (
                <li key={reason} className="flex gap-2"><span aria-hidden="true" className="text-fg-muted">–</span>{reason}</li>
              ))}
              {incident.patterns.slice(0, 3).map((pattern) => (
                <li key={pattern.id} className="flex gap-2">
                  <span aria-hidden="true" className="text-fg-muted">–</span>
                  <span className="min-w-0">
                    {pluralize(pattern.occurrences, "occurrence")} in <span className="font-mono">{pattern.service}</span>:{" "}
                    <code className="font-mono text-xs break-words text-fg">{pattern.template}</code>
                  </span>
                </li>
              ))}
            </ul>
          </div>
          <div className="bg-surface p-5">
            <div className="flex items-center gap-2">
              <Tag>Inferred</Tag>
              <p className="text-sm font-medium text-fg">Likely explanation</p>
            </div>
            <p className="mt-3 text-sm leading-relaxed break-words text-fg-2">{incident.hypothesis}</p>
            <div className="mt-3">
              <Disclosure summary={<>Evidence strength: <span className="text-fg capitalize">{incident.evidenceStrength}</span></>}>
                {incident.evidenceStrengthReasons.length > 0 ? (
                  <ul className="space-y-1 text-xs text-fg-2">
                    {incident.evidenceStrengthReasons.map((reason) => <li key={reason}>{reason}</li>)}
                  </ul>
                ) : (
                  <p className="text-xs text-fg-2">No corroborating factors such as repetition, a runbook match or exact timestamps were found.</p>
                )}
              </Disclosure>
            </div>
          </div>
        </div>
      </Section>

      <Section id="action-heading" title="Recommended next action" index={2}>
        {action ? (
          <div className="panel border-l-2 border-l-accent p-5">
            <p className="text-[0.9375rem] leading-relaxed text-fg">{action.text}</p>
            {action.command && <CommandBlock command={action.command} label={action.text} />}
            <SourceRef action={action} />
            {totalActions > 1 && (
              <div className="mt-4 border-t border-line pt-3">
                <Disclosure summary={`Full action plan · ${pluralize(totalActions, "step")}`}>
                  <div className="space-y-5">
                    {ACTION_GROUPS.filter((group) => incident.actions[group.kind].length > 0).map((group) => (
                      <div key={group.kind}>
                        <h4 className="text-xs font-medium tracking-wide text-fg-muted uppercase">{group.title}</h4>
                        <ol className="mt-2 space-y-3">
                          {incident.actions[group.kind].map((step) => (
                            <li key={`${step.sourceFile}:${step.lineNumber}`} className="text-sm text-fg">
                              {step.text}
                              {step.command && <CommandBlock command={step.command} label={step.text} />}
                              <p className="mt-1 text-xs text-fg-muted">
                                <span className="font-mono">{step.sourceFile}:{step.lineNumber}</span>
                              </p>
                            </li>
                          ))}
                        </ol>
                      </div>
                    ))}
                    <p className="text-xs text-fg-muted">Steps are quoted verbatim from your runbooks. Review them before running anything.</p>
                  </div>
                </Disclosure>
              </div>
            )}
          </div>
        ) : (
          <p className="panel p-5 text-sm leading-relaxed text-fg-2">
            {runbooksProvided
              ? "None of your runbooks matched this incident, so no action is recommended. Start with the evidence below."
              : "No runbooks were provided, so no action can be recommended. Start with the evidence below, or add runbooks and analyze again."}
          </p>
        )}
      </Section>

      <Section id="runbooks-heading" title="Runbook guidance" index={3}>
        {incident.runbookMatches.length === 0 ? (
          <p className="text-sm text-fg-2">
            {runbooksProvided ? "No runbook section shared enough distinctive terms with this incident." : "No runbooks were provided."}
          </p>
        ) : (
          <ul className="panel divide-y divide-line">
            {incident.runbookMatches.map((match) => (
              <li key={`${match.filename}:${match.startLine}`} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">{match.heading}</p>
                    <p className="mt-0.5 text-xs text-fg-muted">
                      <span className="font-mono text-fg-2">{match.filename}</span> · lines {match.startLine}–{match.endLine} ·{" "}
                      {SECTION_KIND_LABEL[match.sectionKind] ?? match.sectionKind}
                    </p>
                  </div>
                  <p className="tabular text-xs text-fg-muted" title={`Shared terms: ${match.matchedTerms.join(", ")}`}>
                    {Math.round(match.score * 100)}% term match
                  </p>
                </div>
                <SourceExcerpt
                  fileName={match.filename}
                  startLine={match.startLine}
                  endLine={match.endLine}
                  context={0}
                  label={`View section (lines ${match.startLine}–${match.endLine})`}
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="timeline-heading" title="Timeline" index={4} aside={<span className="text-xs text-fg-muted">Times in UTC</span>}>
        <div className="panel p-4 sm:p-5">
          <IncidentTimeline incident={incident} />
        </div>
      </Section>

      <Section
        id="evidence-heading"
        title={`Evidence (${incident.evidence.length}${incident.evidenceTruncated ? ` of ${incident.anomalousEventCount.toLocaleString("en-US")}` : ""})`}
        index={5}
      >
        <p className="mb-2 text-sm text-fg-2">
          The exact log lines this incident is based on.
          {incident.evidenceTruncated && " A representative sample: the first and last occurrence of each pattern; counts include every event."}
        </p>
        <Disclosure summary={`Show ${pluralize(incident.evidence.length, "cited line")}`}>
        <ol className="panel divide-y divide-line">
          {incident.evidence.map((item, index) => (
            <li
              key={item.id}
              id={evidenceAnchor(index)}
              className="scroll-mt-20 px-5 py-4 transition-colors duration-500 target:bg-accent-soft"
            >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span className="font-medium text-fg-2">Evidence {index + 1}</span>
                <span className="font-mono text-fg">{item.sourceFile}:{item.lineNumber}</span>
                <span className="font-mono text-fg-2">{item.service}</span>
                <LogLevelLabel level={item.severity} />
                <span className="tabular font-mono text-fg-muted">
                  {item.timestamp ? `${formatUtcTime(item.timestamp)} UTC` : "no timestamp"}
                  {item.timestampAssumption && item.timestampAssumption !== "none" && ` (${item.timestampAssumption.replace(/-/g, " ")})`}
                </span>
                <span className="text-fg-muted">{item.signals.map((signal) => SIGNAL_LABEL[signal] ?? signal).join(", ")}</span>
              </div>
              <pre className="mt-2 overflow-x-auto font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-fg">{item.message}</pre>
              <SourceExcerpt fileName={item.sourceFile} startLine={item.lineNumber} label={`View ${item.sourceFile} around line ${item.lineNumber}`} />
            </li>
          ))}
        </ol>
        </Disclosure>
      </Section>

      <div className="reveal space-y-2 border-t border-line pt-6" style={stagger(6)}>
        <Disclosure summary="Technical details">
          <div className="space-y-6">
            <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Services affected">
              <table className="w-full min-w-[30rem] text-left text-sm">
                <caption className="sr-only">Anomalous activity per service</caption>
                <thead className="border-b border-line text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">Service</th>
                    <th scope="col" className="px-4 py-2 font-medium">Events</th>
                    <th scope="col" className="px-4 py-2 font-medium">Worst level</th>
                    <th scope="col" className="px-4 py-2 font-medium">First (UTC)</th>
                    <th scope="col" className="px-4 py-2 font-medium">Last (UTC)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {incident.services.map((service) => (
                    <tr key={service.service}>
                      <th scope="row" className="px-4 py-2 font-mono text-xs font-normal text-fg">{service.service}</th>
                      <td className="tabular px-4 py-2 text-fg-2">{service.anomalousEvents}</td>
                      <td className="px-4 py-2"><LogLevelLabel level={service.maxSeverity} /></td>
                      <td className="tabular px-4 py-2 font-mono text-xs text-fg-2">{formatUtcTime(service.firstSeen)}</td>
                      <td className="tabular px-4 py-2 font-mono text-xs text-fg-2">{formatUtcTime(service.lastSeen)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="overflow-x-auto rounded-lg border border-line" tabIndex={0} role="region" aria-label="Failure patterns">
              <table className="w-full min-w-[30rem] text-left text-sm">
                <caption className="sr-only">Failure patterns with identifiers and numbers normalised</caption>
                <thead className="border-b border-line text-xs text-fg-muted">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-medium">Pattern</th>
                    <th scope="col" className="px-4 py-2 font-medium">Service</th>
                    <th scope="col" className="px-4 py-2 font-medium">Count</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {incident.patterns.map((pattern) => (
                    <tr key={pattern.id} className="align-top">
                      <td className="px-4 py-2 font-mono text-xs break-all text-fg">{pattern.template}</td>
                      <td className="px-4 py-2 font-mono text-xs text-fg-2">{pattern.service}</td>
                      <td className="tabular px-4 py-2 text-fg-2">{pattern.occurrences}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {incident.patternCount > incident.patterns.length && (
              <p className="text-xs text-fg-muted">Showing the {incident.patterns.length} most significant of {incident.patternCount} patterns.</p>
            )}
            <div>
              <h4 className="text-xs font-medium text-fg-2">Why {incident.severity} severity</h4>
              <ul className="mt-1.5 space-y-1 text-xs text-fg-2">
                {incident.severityReasons.map((reason) => <li key={reason}>{reason}</li>)}
              </ul>
            </div>
          </div>
        </Disclosure>
        <Disclosure summary="Limitations of this analysis">
          <ul className="space-y-1.5 text-sm text-fg-2">
            {incident.limitations.map((limitation) => <li key={limitation}>{limitation}</li>)}
          </ul>
        </Disclosure>
      </div>
    </article>
  );
}
