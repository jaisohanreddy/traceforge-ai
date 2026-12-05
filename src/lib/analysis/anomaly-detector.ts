import { severityRank, type LogSeverity, type ParsedEvent } from "./parser";
import { toMessageTemplate } from "./text";

export const ANOMALY_SIGNALS = ["critical-severity", "error-severity", "timeout", "repeated-pattern"] as const;
export type AnomalySignal = (typeof ANOMALY_SIGNALS)[number];

export interface AnomalousEvent {
  event: ParsedEvent;
  /** Distinct signals raised by this event (one event may raise several). */
  signals: AnomalySignal[];
  /** Key of the failure pattern (service + message template) this event belongs to. */
  patternKey: string;
}

export interface FailurePattern {
  key: string;
  service: string;
  template: string;
  /** Number of warn-or-worse events sharing this template in this service. */
  occurrences: number;
  maxSeverity: LogSeverity;
}

export interface AnomalyDetectionResult {
  anomalousEvents: AnomalousEvent[];
  /** Sum of all signals across anomalous events (>= anomalousEvents.length). */
  signalCount: number;
  patterns: Map<string, FailurePattern>;
}

/** Minimum identical-template occurrences before a pattern counts as repeated. */
export const REPEAT_THRESHOLD = 3;

/**
 * Matches timeout and connection-failure phrasing, but not configuration such
 * as `timeout=30s` or `timeout: 5000`.
 */
const TIMEOUT_PATTERN =
  /\b(?:timed[\s-]out|time[\s-]?outs?(?!\s*[=:])|deadline exceeded|connection (?:refused|reset)|etimedout|econnrefused|econnreset|gateway timeout)\b/i;

export function isTimeoutMessage(message: string): boolean {
  return TIMEOUT_PATTERN.test(message);
}

/** Informational and debug lines never raise anomalies. */
function isCandidate(event: ParsedEvent): boolean {
  return severityRank(event.severity) >= severityRank("warn") ||
    (event.severity === "unknown" && isTimeoutMessage(event.message));
}

export function patternKeyFor(service: string, template: string): string {
  return `${service}\u0000${template}`;
}

/**
 * Detects anomalous events. Linear in the number of events.
 *
 * Signals:
 * - `critical-severity` / `error-severity`: the event's own level.
 * - `timeout`: timeout or connection failure wording (warn+ or unlevelled lines).
 * - `repeated-pattern`: the event's message template (IDs, IPs and numbers
 *   normalised) occurs at least {@link REPEAT_THRESHOLD} times at warn or
 *   worse in the same service. Every member of the pattern carries the signal.
 */
export function detectAnomalies(events: readonly ParsedEvent[]): AnomalyDetectionResult {
  const candidates: { event: ParsedEvent; key: string }[] = [];
  const patterns = new Map<string, FailurePattern>();

  for (const event of events) {
    if (!isCandidate(event)) continue;
    const template = toMessageTemplate(event.message);
    const key = patternKeyFor(event.service, template);
    candidates.push({ event, key });

    const existing = patterns.get(key);
    if (existing) {
      existing.occurrences += 1;
      if (severityRank(event.severity) > severityRank(existing.maxSeverity)) {
        existing.maxSeverity = event.severity;
      }
    } else {
      patterns.set(key, {
        key,
        service: event.service,
        template,
        occurrences: 1,
        maxSeverity: event.severity,
      });
    }
  }

  const anomalousEvents: AnomalousEvent[] = [];
  let signalCount = 0;

  for (const { event, key } of candidates) {
    const signals: AnomalySignal[] = [];
    if (event.severity === "critical") signals.push("critical-severity");
    else if (event.severity === "error") signals.push("error-severity");
    if (isTimeoutMessage(event.message)) signals.push("timeout");
    if ((patterns.get(key)?.occurrences ?? 0) >= REPEAT_THRESHOLD) {
      signals.push("repeated-pattern");
    }
    if (signals.length === 0) continue;

    anomalousEvents.push({ event, signals, patternKey: key });
    signalCount += signals.length;
  }

  return { anomalousEvents, signalCount, patterns };
}
