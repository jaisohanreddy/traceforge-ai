
import type { ParsedEvent } from "./parser";

export type AnomalyType =
  | "critical-error"
  | "error"
  | "timeout"
  | "repeated-failure";

export interface DetectedAnomaly {
  id: string;
  type: AnomalyType;
  description: string;
  event: ParsedEvent;
  occurrenceCount: number;
}

const TIMEOUT_PATTERN =
  /\b(timeout|timed out|deadline exceeded|connection refused|connection reset)\b/i;

function normalizeMessage(message: string): string {
  return message
    .toLowerCase()
    .replace(/\b\d{4}-\d{2}-\d{2}[t ][\d:.z+-]+\b/g, "")
    .replace(/\b\d+\b/g, "<number>")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectAnomalies(
  events: ParsedEvent[],
): DetectedAnomaly[] {
  const anomalies: DetectedAnomaly[] = [];

  for (const event of events) {
    if (event.severity === "critical") {
      anomalies.push({
        id: `critical-${event.id}`,
        type: "critical-error",
        description: "Critical severity event detected.",
        event,
        occurrenceCount: 1,
      });
    } else if (event.severity === "error") {
      anomalies.push({
        id: `error-${event.id}`,
        type: "error",
        description: "Error event detected.",
        event,
        occurrenceCount: 1,
      });
    }

    if (TIMEOUT_PATTERN.test(event.message)) {
      anomalies.push({
        id: `timeout-${event.id}`,
        type: "timeout",
        description: "Timeout or connection failure detected.",
        event,
        occurrenceCount: 1,
      });
    }
  }

  const repeatedGroups = new Map<string, ParsedEvent[]>();

  for (const event of events) {
    if (!["critical", "error", "warn"].includes(event.severity)) {
      continue;
    }

    const key = `${event.service}:${normalizeMessage(event.message)}`;
    const group = repeatedGroups.get(key) ?? [];

    group.push(event);
    repeatedGroups.set(key, group);
  }

  for (const group of repeatedGroups.values()) {
    if (group.length < 3) continue;

    const first = group[0];
    if (!first) continue;

    anomalies.push({
      id: `repeated-${first.id}`,
      type: "repeated-failure",
      description: `${group.length} matching failures detected for ${first.service}.`,
      event: first,
      occurrenceCount: group.length,
    });
  }

  return anomalies;
}
