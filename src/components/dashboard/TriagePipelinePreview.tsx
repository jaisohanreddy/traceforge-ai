"use client";

import { Card } from "@/components/ui/Card";
import { useWorkspace } from "@/context/WorkspaceContext";

export function TriagePipelinePreview() {
  const { logFiles, runbooks, incidents } = useWorkspace();

  const stages = [
    {
      step: "01",
      title: "Log Normalization",
      kindLabel: "Live Input",
      statusText:
        logFiles.length > 0
          ? `${logFiles.length} ${logFiles.length === 1 ? "file" : "files"} staged`
          : "0 files staged",
      description:
        "Reads UTF-8 telemetry streams and counts normalized lines locally.",
      accent:
        "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]",
      executed: logFiles.length > 0,
    },
    {
      step: "02",
      title: "Event Correlation",
      kindLabel: "Not yet executed",
      statusText: "Standby",
      description:
        "Clusters recurring error signatures and timestamps across log sources.",
      accent:
        "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
      executed: false,
    },
    {
      step: "03",
      title: "Runbook Citation",
      kindLabel: "Not yet executed",
      statusText:
        runbooks.length > 0
          ? `${runbooks.length} ${runbooks.length === 1 ? "runbook" : "runbooks"} staged`
          : "0 runbooks staged",
      description:
        "Maps correlated failure patterns to exact Markdown playbook sections.",
      accent:
        "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]",
      executed: false,
    },
    {
      step: "04",
      title: "Incident Dossier",
      kindLabel: "Not yet executed",
      statusText: `${incidents.length} incidents`,
      description:
        "Produces severity-graded findings with log line anchors and citations.",
      accent:
        "border-[var(--pastel-peach-border)] bg-[var(--pastel-peach-bg)] text-[var(--pastel-peach-ink)]",
      executed: false,
    },
  ] as const;

  return (
    <section
      aria-labelledby="pipeline-preview-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--text-muted)] uppercase">
            Architectural Preview
          </p>
          <h2
            id="pipeline-preview-heading"
            className="mt-1 text-base font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Triage Pipeline
          </h2>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pastel-peach-border)] bg-[var(--pastel-peach-bg)] px-2.5 py-1 text-xs font-medium text-[var(--pastel-peach-ink)]">
          <span
            className="h-1.5 w-1.5 rounded-sm bg-[#B85738]"
            aria-hidden="true"
          />
          <span>Not yet executed</span>
        </span>
      </div>

      <Card className="p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-4">
          <p className="text-pretty-prose max-w-[68ch] text-xs leading-relaxed text-[var(--text-secondary)]">
            Conceptual overview of how TRACEFORGE AI processes staged inputs
            once the analysis engine is connected. No correlation or root-cause
            inference has run.
          </p>
          <span className="tabular-mono text-[0.6875rem] text-[var(--text-muted)]">
            Blueprint · 4 stages
          </span>
        </div>

        <ol className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {stages.map((stage, index) => (
            <li
              key={stage.step}
              className="relative flex flex-col justify-between rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-sidebar)] p-4"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`tabular-mono inline-flex items-center rounded-md border px-2 py-0.5 text-[0.6875rem] font-medium ${stage.accent}`}
                  >
                    {stage.step}
                  </span>
                  <span className="text-[0.6875rem] font-medium text-[var(--text-muted)]">
                    {stage.kindLabel}
                  </span>
                </div>

                <h3 className="mt-3 text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                  {stage.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {stage.description}
                </p>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
                <span className="tabular-mono text-[0.6875rem] font-medium text-[var(--text-muted)]">
                  {stage.statusText}
                </span>
                {index < stages.length - 1 && (
                  <svg
                    viewBox="0 0 16 16"
                    className="hidden h-3.5 w-3.5 text-[var(--text-muted)] xl:block"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M3 8h10" />
                    <path d="m9.5 4.5 3.5 3.5-3.5 3.5" />
                  </svg>
                )}
              </div>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
