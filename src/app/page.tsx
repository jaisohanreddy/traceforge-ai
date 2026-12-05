import { AnalysisConsole } from "@/components/dashboard/AnalysisConsole";
import { IncidentResults } from "@/components/dashboard/IncidentResults";
import { StagedEvidenceView } from "@/components/dashboard/StagedEvidenceView";
import { UploadSection } from "@/components/upload/UploadSection";

export default function OverviewPage() {
  return (
    <div className="space-y-12">
      <header className="max-w-3xl">
        <p className="eyebrow">TRACEFORGE AI · Incident triage workspace</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-fg sm:text-4xl">
          From noisy logs to cited, actionable incidents
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-fg-2 sm:text-base">
          Stage system logs and Markdown runbooks. A deterministic engine parses events, detects
          anomalies, correlates them across services in time, and matches your runbooks, with every
          finding cited to an exact file and line. Files never leave this browser.
        </p>
      </header>

      <AnalysisConsole />
      <IncidentResults />
      <UploadSection />
      <StagedEvidenceView />
    </div>
  );
}
