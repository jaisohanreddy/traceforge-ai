import type { Metadata } from "next";
import { IncidentResults } from "@/components/dashboard/IncidentResults";

export const metadata: Metadata = { title: "Incident queue · TRACEFORGE AI" };

export default function IncidentsPage() {
  return (
    <div className="space-y-8">
      <header className="border-b border-line pb-6">
        <p className="eyebrow">Incident queue</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">Triaged incidents</h1>
        <p className="mt-1 max-w-2xl text-sm text-fg-2">
          Incidents from the latest analysis of this workspace, ordered by severity. Open an incident
          for its timeline, cited evidence, runbook matches and action plan.
        </p>
      </header>
      <IncidentResults showIntakeLinks />
    </div>
  );
}
