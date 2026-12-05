
import type { DetectedAnomaly } from "./anomaly-detector";

export interface CorrelatedGroup {
  id: string;
  service: string;
  anomalies: DetectedAnomaly[];
  firstSeen: string | null;
  lastSeen: string | null;
  eventCount: number;
}

export function correlateAnomalies(
  anomalies: DetectedAnomaly[],
): CorrelatedGroup[] {
  const groups = new Map<string, DetectedAnomaly[]>();

  for (const anomaly of anomalies) {
    const service = anomaly.event.service;
    const existing = groups.get(service) ?? [];

    existing.push(anomaly);
    groups.set(service, existing);
  }

  return Array.from(groups.entries()).map(([service, items]) => {
    const timestamps = items
      .map((item) => item.event.timestamp)
      .filter((value): value is string => value !== null)
      .sort();

    const uniqueEvents = new Set(
      items.map((item) => item.event.id),
    );

    return {
      id: `group-${service}`,
      service,
      anomalies: items,
      firstSeen: timestamps[0] ?? null,
      lastSeen: timestamps[timestamps.length - 1] ?? null,
      eventCount: uniqueEvents.size,
    };
  });
}
