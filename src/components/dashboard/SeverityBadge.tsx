import type { IncidentSeverity } from "@/types/incident";

interface SeverityBadgeProps {
  severity: IncidentSeverity;
  className?: string;
}

const SEVERITY_STYLES: Record<
  IncidentSeverity,
  { label: string; dot: string; container: string }
> = {
  low: {
    label: "Low",
    dot: "bg-[#3A7D5C]",
    container:
      "bg-[var(--pastel-sage-bg)] border-[var(--pastel-sage-border)] text-[var(--pastel-sage-ink)]",
  },
  medium: {
    label: "Medium",
    dot: "bg-[#3C76B1]",
    container:
      "bg-[var(--pastel-blue-bg)] border-[var(--pastel-blue-border)] text-[var(--pastel-blue-ink)]",
  },
  high: {
    label: "High",
    dot: "bg-[#6D56B3]",
    container:
      "bg-[var(--pastel-lavender-bg)] border-[var(--pastel-lavender-border)] text-[var(--pastel-lavender-ink)]",
  },
  critical: {
    label: "Critical",
    dot: "bg-[#B85738]",
    container:
      "bg-[var(--pastel-peach-bg)] border-[var(--pastel-peach-border)] text-[var(--pastel-peach-ink)]",
  },
};

export function SeverityBadge({
  severity,
  className = "",
}: SeverityBadgeProps) {
  const style = SEVERITY_STYLES[severity];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${style.container} ${className}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-sm ${style.dot}`}
        aria-hidden="true"
      />
      <span>{style.label}</span>
    </span>
  );
}
