import type { IncidentSeverityLevel } from "@/types/incident";
import type { LogSeverity } from "@/lib/analysis/parser";

const INCIDENT_STYLES: Record<IncidentSeverityLevel, { label: string; className: string }> = {
  critical: { label: "Critical", className: "border-sev-critical-line bg-sev-critical-bg text-sev-critical" },
  high: { label: "High", className: "border-sev-high-line bg-sev-high-bg text-sev-high" },
  medium: { label: "Medium", className: "border-sev-medium-line bg-sev-medium-bg text-sev-medium" },
  low: { label: "Low", className: "border-sev-low-line bg-sev-low-bg text-sev-low" },
};

export function SeverityBadge({
  severity,
  className = "",
}: {
  severity: IncidentSeverityLevel;
  className?: string;
}) {
  const style = INCIDENT_STYLES[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${style.className} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {style.label}
      <span className="sr-only"> severity</span>
    </span>
  );
}

const LEVEL_STYLES: Record<LogSeverity, string> = {
  critical: "text-sev-critical",
  error: "text-sev-critical",
  warn: "text-sev-high",
  info: "text-sev-medium",
  debug: "text-fg-muted",
  unknown: "text-fg-muted",
};

/** Compact log-level label (text, not colour alone, carries the meaning). */
export function LogLevelLabel({ level }: { level: LogSeverity }) {
  return (
    <span className={`font-mono text-[0.6875rem] font-semibold uppercase ${LEVEL_STYLES[level]}`}>
      {level === "unknown" ? "no level" : level}
    </span>
  );
}
