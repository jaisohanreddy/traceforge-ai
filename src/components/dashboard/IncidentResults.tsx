"use client";

import { useWorkspace } from "@/context/WorkspaceContext";
import { RESULTS_HEADING_ID } from "./AnalysisConsole";
import { EmptyIncidentState } from "./EmptyIncidentState";
import { IncidentList } from "./IncidentList";
import { SummaryMetrics } from "./SummaryMetrics";

export function IncidentResults({ showIntakeLinks = false }: { showIntakeLinks?: boolean }) {
  const { report, incidents } = useWorkspace();

  return (
    <section aria-labelledby={RESULTS_HEADING_ID} className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Investigation output</p>
          <h2 id={RESULTS_HEADING_ID} tabIndex={-1} className="mt-0.5 text-lg font-semibold text-fg focus:outline-none focus-visible:outline-2">
            {report ? `Incidents (${incidents.length})` : "Incidents"}
          </h2>
        </div>
        {report && (
          <p className="text-xs text-fg-muted">Ordered by severity, then first occurrence</p>
        )}
      </div>
      {report && <SummaryMetrics report={report} />}
      {incidents.length > 0 ? <IncidentList incidents={incidents} /> : <EmptyIncidentState showIntakeLinks={showIntakeLinks} />}
    </section>
  );
}
