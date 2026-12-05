import type { LogSeverity } from "@/lib/analysis/parser";
import type { IncidentSeverityLevel } from "@/types/incident";

/**
 * Single source of truth for severity colour. Components never pick
 * `sev-*` utilities themselves; they read a tone from here, so a visual
 * redesign changes the palette in globals.css and the mapping in this file
 * only. Meaning is always also carried by text (see SeverityBadge).
 */
export interface Tone {
  label: string;
  /** Foreground text colour. */
  text: string;
  /** Solid fill, e.g. timeline markers and status dots. */
  fill: string;
  /** Chip/banner treatment: border, tinted background and text. */
  chip: string;
}

export const INCIDENT_SEVERITY_ORDER: readonly IncidentSeverityLevel[] = ["critical", "high", "medium", "low"];

export const INCIDENT_TONES: Record<IncidentSeverityLevel, Tone> = {
  critical: { label: "Critical", text: "text-sev-critical", fill: "bg-sev-critical", chip: "border-sev-critical-line bg-sev-critical-bg text-sev-critical" },
  high: { label: "High", text: "text-sev-high", fill: "bg-sev-high", chip: "border-sev-high-line bg-sev-high-bg text-sev-high" },
  medium: { label: "Medium", text: "text-sev-medium", fill: "bg-sev-medium", chip: "border-sev-medium-line bg-sev-medium-bg text-sev-medium" },
  low: { label: "Low", text: "text-sev-low", fill: "bg-sev-low", chip: "border-sev-low-line bg-sev-low-bg text-sev-low" },
};

/** Log-line levels map onto the same palette as incident severities. */
export const LOG_LEVEL_TONES: Record<LogSeverity, Pick<Tone, "label" | "text" | "fill">> = {
  critical: { label: "critical", text: "text-sev-critical", fill: "bg-sev-critical" },
  error: { label: "error", text: "text-sev-critical", fill: "bg-sev-critical/80" },
  warn: { label: "warn", text: "text-sev-high", fill: "bg-sev-high" },
  info: { label: "info", text: "text-sev-medium", fill: "bg-sev-medium" },
  debug: { label: "debug", text: "text-fg-muted", fill: "bg-fg-muted" },
  unknown: { label: "no level", text: "text-fg-muted", fill: "bg-fg-muted" },
};

/** Non-anomalous lines shown for context on the timeline. */
export const CONTEXT_TONE: Pick<Tone, "label" | "text" | "fill" | "chip"> = {
  label: "Context",
  text: "text-context",
  fill: "bg-context",
  chip: "border-context-line bg-context-bg text-context",
};

/** Workflow status (analysis state, validation results, errors). */
export const STATUS_TONES = {
  danger: {
    text: "text-sev-critical",
    fill: "bg-sev-critical",
    chip: "border-sev-critical-line bg-sev-critical-bg text-sev-critical",
    /** Quiet container for an inline problem, e.g. a rejected file tile. */
    surface: "border-sev-critical-line/70 bg-sev-critical-bg/40",
  },
  success: { text: "text-sev-low", fill: "bg-sev-low", chip: "border-sev-low-line bg-sev-low-bg text-sev-low" },
  neutral: { text: "text-fg-muted", fill: "bg-fg-muted", chip: "border-line bg-raised text-fg-2" },
} as const;
