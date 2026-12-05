import type { IncidentReport, IncidentSeverityLevel } from "@/types/incident";

const ORDER: readonly IncidentSeverityLevel[] = ["critical", "high", "medium", "low"];

export interface SystemHealth {
  /** Worst incident severity, or null when nothing was detected. */
  worst: IncidentSeverityLevel | null;
  /** One plain-language sentence answering "is something wrong?". */
  headline: string;
  /** Supporting facts, all derived from the report summary. */
  detail: string;
  counts: Record<IncidentSeverityLevel, number>;
}

const HEADLINE: Record<IncidentSeverityLevel, string> = {
  critical: "Critical problems found",
  high: "Serious problems found",
  medium: "Problems found",
  low: "Minor problems found",
};

function plural(count: number, word: string): string {
  return `${count.toLocaleString("en-US")} ${count === 1 ? word : `${word}s`}`;
}

/** Plain-language health summary shared by the report screen and the exports. */
export function systemHealth(report: IncidentReport): SystemHealth {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 } satisfies Record<IncidentSeverityLevel, number>;
  for (const incident of report.incidents) counts[incident.severity] += 1;
  const worst = ORDER.find((level) => counts[level] > 0) ?? null;
  const { summary } = report;
  const scanned = `${plural(summary.totalEvents, "event")} from ${plural(report.inputs.logs.length, "log file")}`;

  if (!worst) {
    return {
      worst,
      counts,
      headline: "No problems detected",
      detail: `Scanned ${scanned}. No errors, timeouts or repeated failures were found.`,
    };
  }
  return {
    worst,
    counts,
    headline: HEADLINE[worst],
    detail: `${plural(summary.incidents, "incident")} across ${plural(summary.servicesAffected, "service")}, from ${scanned}.`,
  };
}
