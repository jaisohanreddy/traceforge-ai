"use client";

import { Card } from "@/components/ui/Card";
import {
  CheckCircleOutlineIcon,
  LogFileIcon,
  RunbookIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes } from "@/lib/format";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";

export function InvestigationReadiness() {
  const { logFiles, runbooks } = useWorkspace();

  const totalLogLines = logFiles.reduce((acc, item) => acc + item.lineCount, 0);
  const totalLogBytes = logFiles.reduce((acc, item) => acc + item.sizeBytes, 0);
  const totalRunbookLines = runbooks.reduce(
    (acc, item) => acc + item.lineCount,
    0,
  );
  const totalRunbookBytes = runbooks.reduce(
    (acc, item) => acc + item.sizeBytes,
    0,
  );

  const hasLogs = logFiles.length > 0;
  const hasRunbooks = runbooks.length > 0;
  const bothReady = hasLogs && hasRunbooks;

  const posture = bothReady
    ? {
        label: "Inputs staged for triage",
        detail:
          "Both telemetry logs and Markdown runbooks are validated locally and ready for the triage engine.",
        badgeClass:
          "border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] text-[var(--pastel-sage-ink)]",
        dotClass: "bg-[#3A7D5C]",
      }
    : hasLogs || hasRunbooks
      ? {
          label: "Partial evidence staged",
          detail: hasLogs
            ? "System logs are staged. Add at least one Markdown runbook (.md) so triage can cite remediation steps."
            : "Markdown runbooks are staged. Add at least one system log file (.log or .txt) for event correlation.",
          badgeClass:
            "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]",
          dotClass: "bg-[#3C76B1]",
        }
      : {
          label: "Awaiting evidence intake",
          detail:
            "No files have been uploaded yet. Stage system logs and Markdown runbooks in the intake channels below.",
          badgeClass:
            "border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]",
          dotClass: "bg-[#6E6B64]",
        };

  const channels = [
    {
      id: "logs",
      title: INTAKE_CONFIG["system-log"].label,
      formats: INTAKE_CONFIG["system-log"].acceptedExtensions.join(", "),
      count: logFiles.length,
      unitSingular: "log file",
      unitPlural: "log files",
      lines: totalLogLines,
      bytes: totalLogBytes,
      ready: hasLogs,
      icon: LogFileIcon,
      accentBox:
        "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]",
      barFill: "bg-[#6898CA]",
      emptyHint: "Upload .log or .txt telemetry below",
    },
    {
      id: "runbooks",
      title: INTAKE_CONFIG["markdown-runbook"].label,
      formats: INTAKE_CONFIG["markdown-runbook"].acceptedExtensions.join(", "),
      count: runbooks.length,
      unitSingular: "runbook",
      unitPlural: "runbooks",
      lines: totalRunbookLines,
      bytes: totalRunbookBytes,
      ready: hasRunbooks,
      icon: RunbookIcon,
      accentBox:
        "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]",
      barFill: "bg-[#8D7CC8]",
      emptyHint: "Upload .md operational playbooks below",
    },
  ] as const;

  return (
    <section
      aria-labelledby="readiness-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--text-muted)] uppercase">
            Live Intake State
          </p>
          <h2
            id="readiness-heading"
            className="mt-1 text-base font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Investigation Readiness
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs font-medium ${posture.badgeClass}`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-sm ${posture.dotClass}`}
            aria-hidden="true"
          />
          <span>{posture.label}</span>
        </span>
      </div>

      <Card className="overflow-hidden">
        {/* Summary Banner */}
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-5 py-3.5 sm:px-6">
          <p className="text-pretty-prose max-w-[68ch] text-xs leading-relaxed text-[var(--text-secondary)]">
            {posture.detail}
          </p>
        </div>

        {/* Two-Channel Evidence Ledger */}
        <div className="grid grid-cols-1 divide-y divide-[var(--border-hairline)] md:grid-cols-2 md:divide-x md:divide-y-0">
          {channels.map((channel) => {
            const Icon = channel.icon;
            const unit =
              channel.count === 1 ? channel.unitSingular : channel.unitPlural;

            return (
              <div
                key={channel.id}
                className="flex flex-col justify-between p-5 sm:p-6"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${channel.accentBox}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
                          {channel.title}
                        </h3>
                        <p className="tabular-mono text-[0.6875rem] text-[var(--text-muted)]">
                          {channel.formats}
                        </p>
                      </div>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[0.6875rem] font-medium ${
                        channel.ready
                          ? "border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] text-[var(--pastel-sage-ink)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-sidebar)] text-[var(--text-muted)]"
                      }`}
                    >
                      {channel.ready && (
                        <CheckCircleOutlineIcon className="h-3 w-3" />
                      )}
                      <span>{channel.ready ? "Ready" : "Missing"}</span>
                    </span>
                  </div>

                  {/* Real Counts Row */}
                  <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-[var(--border-hairline)] pt-4">
                    <div>
                      <dt className="text-[0.6875rem] text-[var(--text-muted)]">
                        Files
                      </dt>
                      <dd className="tabular-mono mt-0.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                        {channel.count}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.6875rem] text-[var(--text-muted)]">
                        Lines
                      </dt>
                      <dd className="tabular-mono mt-0.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                        {channel.lines.toLocaleString()}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[0.6875rem] text-[var(--text-muted)]">
                        Volume
                      </dt>
                      <dd className="tabular-mono mt-0.5 text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                        {formatBytes(channel.bytes)}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Honest Readiness Track */}
                <div className="mt-4 space-y-1.5">
                  <div
                    className="h-1.5 w-full overflow-hidden rounded-sm bg-[var(--bg-subtle)]"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full transition-[width] duration-300 ${
                        channel.ready ? channel.barFill : "bg-transparent"
                      }`}
                      style={{ width: channel.ready ? "100%" : "0%" }}
                    />
                  </div>
                  <p className="text-[0.6875rem] text-[var(--text-muted)]">
                    {channel.ready
                      ? `${channel.count} ${unit} validated and retained in workspace memory`
                      : channel.emptyHint}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
