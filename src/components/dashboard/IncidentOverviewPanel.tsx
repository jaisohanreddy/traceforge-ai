
"use client";

import { Card } from "@/components/ui/Card";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatTimestamp } from "@/lib/format";
import { EmptyIncidentState } from "./EmptyIncidentState";
import { InvestigationReadiness } from "./InvestigationReadiness";
import { SeverityBadge } from "./SeverityBadge";
import { StagedEvidenceView } from "./StagedEvidenceView";
import { TriagePipelinePreview } from "./TriagePipelinePreview";

export function IncidentOverviewPanel() {
  const { incidents, analysisReport } = useWorkspace();
    function exportReport() {
    if (!analysisReport) return;

    const json = JSON.stringify(analysisReport, null, 2);
    const blob = new Blob([json], {
      type: "application/json",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `traceforge-incident-report-${Date.now()}.json`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-10">
      <InvestigationReadiness />
      <TriagePipelinePreview />
      <StagedEvidenceView />

      {analysisReport && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Analysis Summary
              </p>
              <h2 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                Investigation Metrics
              </h2>
            </div>
            <div className="flex items-center gap-3">
  <span className="text-xs text-[var(--text-muted)]">
    Method: {analysisReport.analysisMethod}
  </span>

  <button
    type="button"
    onClick={exportReport}
    className="rounded-lg border border-[var(--border-hairline)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-sidebar)]"
  >
    Export JSON
  </button>
</div>
          </div>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">Events parsed</p>
              <p className="mt-2 text-2xl font-semibold">
                {analysisReport.summary.totalEvents}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">Anomalous events</p>
              <p className="mt-2 text-2xl font-semibold">
                {analysisReport.summary.anomalousEvents}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-[var(--text-muted)]">Incidents</p>
              <p className="mt-2 text-2xl font-semibold">
                {analysisReport.incidents.length}
              </p>
            </Card>
          </div>
        </section>
      )}

      <section
        aria-labelledby="incident-dossier-heading"
        className="space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Investigation Output
            </p>
            <h2
              id="incident-dossier-heading"
              className="mt-1 text-base font-semibold text-[var(--text-primary)]"
            >
              Incident Dossier
            </h2>
          </div>

          <span className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-2.5 py-1 text-xs text-[var(--text-secondary)]">
            {incidents.length} {incidents.length === 1 ? "incident" : "incidents"}
          </span>
        </div>

        {incidents.length === 0 ? (
          <EmptyIncidentState />
        ) : (
          <div className="space-y-5">
            {analysisReport?.incidents.map((incident) => (
              <Card key={incident.id} className="space-y-5 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[var(--text-muted)]">
                      Services: {incident.services.map((item) => item.service).join(", ")}
                    </p>
                    <h3 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                      {incident.title}
                    </h3>
                  </div>
                  <SeverityBadge severity={incident.severity} />
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Probable Cause
                  </p>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                    {incident.hypothesis}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Investigation Summary
                  </p>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    {incident.anomalousEventCount} anomalous event(s) raised {incident.signalCount} signal(s).{" "}
                    {incident.severityReasons.join("; ")}
                  </p>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    Evidence strength: {incident.evidenceStrength}
                  </p>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Supporting Evidence ({incident.evidence.length})
                  </p>
                  <div className="mt-3 space-y-2">
                    {incident.evidence.map((evidence, index) => (
                      <div
                        key={`${evidence.sourceFile}-${evidence.lineNumber}-${index}`}
                        className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-3"
                      >
                        <div className="flex flex-wrap justify-between gap-2 text-xs">
                          <span className="font-medium text-[var(--text-primary)]">
                            {evidence.sourceFile}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            Line {evidence.lineNumber} · {evidence.signals.join(", ")}
                          </span>
                        </div>
                        <p className="mt-2 break-words font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
                          {evidence.message}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Matched Runbooks ({incident.runbookMatches.length})
                  </p>
                  {incident.runbookMatches.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      No matching runbook found.
                    </p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {incident.runbookMatches.map((match, index) => (
                        <div
                          key={`${match.filename}-${match.startLine}-${index}`}
                          className="rounded-lg border border-[var(--border-hairline)] p-3"
                        >
                          <p className="text-sm font-medium text-[var(--text-primary)]">
                            {match.heading}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-muted)]">
                            {match.filename} · Lines {match.startLine}–{match.endLine}
                          </p>
                          <p className="mt-1 text-xs text-[var(--text-secondary)]">
                            Matched terms: {match.matchedTerms.join(", ")}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                    Remediation Checklist
                  </p>
                  {incident.actions.remediation.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--text-muted)]">
                      No actionable steps extracted. Consult the matched runbook manually.
                    </p>
                  ) : (
                    <ol className="mt-3 space-y-2">
                      {incident.actions.remediation.map((step, index: number) => (
                        <li
                          key={`${step.sourceFile}-${step.lineNumber}-${index}`}
                          className="flex gap-3 rounded-lg bg-[var(--bg-sidebar)] p-3"
                        >
                          <span className="text-sm font-semibold text-[var(--text-muted)]">
                            {index + 1}.
                          </span>
                          <div>
                            <p className="text-sm text-[var(--text-primary)]">
                              {step.text}
                            </p>
                            <p className="mt-1 text-xs text-[var(--text-muted)]">
                              Source: {step.sourceFile}, line {step.lineNumber}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>

                <div className="border-t border-[var(--border-hairline)] pt-3">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    Analysis Limitations
                  </p>
                  <ul className="mt-2 list-disc space-y-1 pl-5">
                    {incident.limitations.map((limitation, index) => (
                      <li
                        key={index}
                        className="text-xs leading-relaxed text-[var(--text-muted)]"
                      >
                        {limitation}
                      </li>
                    ))}
                  </ul>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {analysisReport && (
        <p className="text-xs text-[var(--text-muted)]">
          Analysis generated: {formatTimestamp(analysisReport.generatedAt)}
        </p>
      )}
    </div>
  );
}
