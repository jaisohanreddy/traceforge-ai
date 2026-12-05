import { IncidentOverviewPanel } from "@/components/dashboard/IncidentOverviewPanel";
import { UploadSection } from "@/components/upload/UploadSection";

export default function OverviewPage() {
  return (
    <div className="space-y-12">
      {/* Editorial Investigation Masthead */}
      <header className="flex flex-col justify-between gap-5 border-b border-[var(--border-hairline)] pb-7 sm:flex-row sm:items-end">
        <div className="max-w-[60ch]">
          <p className="text-[0.6875rem] font-medium tracking-[0.08em] text-[var(--text-muted)] uppercase">
            TRACEFORGE AI · Investigation Workspace
          </p>
          <h1 className="font-editorial mt-2 text-[clamp(1.75rem,1.25rem+1.5vw,2.25rem)] leading-[1.15] font-normal tracking-[-0.02em] text-[var(--text-primary)]">
            Incident Triage &amp; Root-Cause Studio
          </h1>
          <p className="text-pretty-prose mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
            From noisy logs to actionable intelligence. Stage raw telemetry and
            Markdown runbooks to prepare evidence for investigation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-end">
          <span className="inline-flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)]">
            <span
              className="h-1.5 w-1.5 rounded-sm bg-[#6E6B64]"
              aria-hidden="true"
            />
            Engine: Standby
          </span>
        </div>
      </header>

      {/* Investigation Readiness, Pipeline Preview, Staged Evidence & Empty State */}
      <IncidentOverviewPanel />

      {/* Preserved Log & Runbook Upload Channels */}
      <div className="border-t border-[var(--border-hairline)] pt-10">
        <UploadSection />
      </div>
    </div>
  );
}
