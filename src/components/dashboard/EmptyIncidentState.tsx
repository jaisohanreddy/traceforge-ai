"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card } from "@/components/ui/Card";
import {
  CheckCircleOutlineIcon,
  IncidentPulseIcon,
  LogFileIcon,
  RunbookIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { SeverityBadge } from "./SeverityBadge";

export function EmptyIncidentState() {
  const pathname = usePathname();
  const { logFiles, runbooks } = useWorkspace();
  const hasLogs = logFiles.length > 0;
  const hasRunbooks = runbooks.length > 0;
  const isOverview = pathname === "/";

  return (
    <Card className="px-6 py-10 sm:px-10 sm:py-12">
      <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]">
          <IncidentPulseIcon className="h-5 w-5" />
        </div>

        <h3 className="font-editorial mt-5 text-xl font-normal tracking-tight text-[var(--text-primary)]">
          No incidents triaged yet
        </h3>
        <p className="text-pretty-prose mt-2 max-w-[58ch] text-sm leading-relaxed text-[var(--text-secondary)]">
          Before TRACEFORGE AI can correlate errors or cite recovery steps,
          stage at least one system log file and one Markdown runbook{" "}
          {isOverview ? (
            "using the intake panels below."
          ) : (
            <>
              from the{" "}
              <Link
                href="/logs"
                className="font-medium text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--text-primary)]"
              >
                System Logs
              </Link>{" "}
              and{" "}
              <Link
                href="/runbooks"
                className="font-medium text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-4 hover:decoration-[var(--text-primary)]"
              >
                Runbooks
              </Link>{" "}
              pages.
            </>
          )}
        </p>

        {/* Required Inputs Checklist */}
        <div className="mt-7 grid w-full grid-cols-1 gap-3 text-left sm:grid-cols-2">
          <div className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-4">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                hasLogs
                  ? "border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] text-[var(--pastel-sage-ink)]"
                  : "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]"
              }`}
            >
              {hasLogs ? (
                <CheckCircleOutlineIcon className="h-4 w-4" />
              ) : (
                <LogFileIcon className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                1. System Log Files (.log, .txt)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {hasLogs
                  ? `${logFiles.length} ${logFiles.length === 1 ? "file" : "files"} staged and validated.`
                  : "Required: application logs, stack traces, or event streams."}
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-4">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                hasRunbooks
                  ? "border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] text-[var(--pastel-sage-ink)]"
                  : "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]"
              }`}
            >
              {hasRunbooks ? (
                <CheckCircleOutlineIcon className="h-4 w-4" />
              ) : (
                <RunbookIcon className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                2. Markdown Runbooks (.md)
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                {hasRunbooks
                  ? `${runbooks.length} ${runbooks.length === 1 ? "runbook" : "runbooks"} staged for citation.`
                  : "Required: operational playbooks and rollback instructions."}
              </p>
            </div>
          </div>
        </div>

        {/* Severity Scale Reference */}
        <div className="mt-7 flex flex-wrap items-center justify-center gap-2 border-t border-[var(--border-hairline)] pt-5">
          <span className="mr-1 text-xs text-[var(--text-muted)]">
            Severity scale:
          </span>
          <SeverityBadge severity="low" />
          <SeverityBadge severity="medium" />
          <SeverityBadge severity="high" />
          <SeverityBadge severity="critical" />
        </div>
      </div>
    </Card>
  );
}
