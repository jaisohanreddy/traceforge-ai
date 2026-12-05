import type { IncidentSeverityLevel } from "@/types/incident";
import type { LogSeverity } from "@/lib/analysis/parser";
import { INCIDENT_TONES, LOG_LEVEL_TONES } from "@/components/ui/tones";

export function SeverityBadge({
  severity,
  className = "",
}: {
  severity: IncidentSeverityLevel;
  className?: string;
}) {
  const tone = INCIDENT_TONES[severity];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${tone.chip} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {tone.label}
      <span className="sr-only"> severity</span>
    </span>
  );
}

/** Compact log-level label (text, not colour alone, carries the meaning). */
export function LogLevelLabel({ level }: { level: LogSeverity }) {
  const tone = LOG_LEVEL_TONES[level];
  return <span className={`font-mono text-[0.6875rem] font-semibold uppercase ${tone.text}`}>{tone.label}</span>;
}
