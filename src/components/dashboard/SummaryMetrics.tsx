import type { IncidentReport, IncidentSeverityLevel } from "@/types/incident";
import { formatDuration, formatUtcDateTime } from "@/lib/format";

const SEVERITY_ORDER: IncidentSeverityLevel[] = ["critical", "high", "medium", "low"];
const SEVERITY_TEXT: Record<IncidentSeverityLevel, string> = {
  critical: "text-sev-critical",
  high: "text-sev-high",
  medium: "text-sev-medium",
  low: "text-sev-low",
};

export function SummaryMetrics({ report }: { report: IncidentReport }) {
  const { summary } = report;
  const bySeverity = SEVERITY_ORDER.map((severity) => ({
    severity,
    count: report.incidents.filter((incident) => incident.severity === severity).length,
  })).filter((entry) => entry.count > 0);

  const metrics = [
    { label: "Events parsed", value: summary.totalEvents.toLocaleString("en-US") },
    {
      label: "Anomalous events",
      value: summary.anomalousEvents.toLocaleString("en-US"),
      note: `${summary.anomalySignals.toLocaleString("en-US")} signals`,
    },
    { label: "Services affected", value: summary.servicesAffected.toLocaleString("en-US") },
    { label: "Incidents", value: summary.incidents.toLocaleString("en-US"), severities: bySeverity },
  ];

  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.label} className="card p-4">
            <dt className="text-xs font-medium text-fg-muted">{metric.label}</dt>
            <dd className="tabular mt-1.5 text-2xl font-semibold tracking-tight text-fg">{metric.value}</dd>
            {metric.note && <dd className="tabular mt-0.5 text-xs text-fg-2">{metric.note}</dd>}
            {metric.severities && metric.severities.length > 0 && (
              <dd className="tabular mt-0.5 flex flex-wrap gap-x-2.5 text-xs">
                {metric.severities.map((entry) => (
                  <span key={entry.severity} className={SEVERITY_TEXT[entry.severity]}>
                    {entry.count} {entry.severity}
                  </span>
                ))}
              </dd>
            )}
          </div>
        ))}
      </dl>
      <p className="text-xs text-fg-muted">
        {summary.timeRange
          ? `Log window ${formatUtcDateTime(summary.timeRange.start)} → ${formatUtcDateTime(summary.timeRange.end)} (${formatDuration(summary.timeRange.start, summary.timeRange.end)}).`
          : "No timestamps were found in the uploaded logs."}
        {summary.eventsWithoutTimestamp > 0 && ` ${summary.eventsWithoutTimestamp.toLocaleString("en-US")} events had no timestamp.`}
        {summary.eventsWithAssumedTimezone > 0 &&
          ` ${summary.eventsWithAssumedTimezone.toLocaleString("en-US")} timestamps had no timezone and were read as UTC.`}
        {` Generated ${formatUtcDateTime(report.generatedAt)} · report schema v${report.schemaVersion}.`}
      </p>
    </div>
  );
}
