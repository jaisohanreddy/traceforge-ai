import { EmptyIncidentState } from "@/components/dashboard/EmptyIncidentState";

export default function IncidentsPage() {
  return (
    <div className="space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
          Incident Queue
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Triaged Incidents
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Prioritized incident cards and matched runbook guidance will appear
          here once the AI triage engine is connected.
        </p>
      </header>

      <EmptyIncidentState />
    </div>
  );
}
