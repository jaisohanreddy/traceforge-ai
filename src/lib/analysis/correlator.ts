import type { AnomalousEvent } from "./anomaly-detector";
import type { ParsedEvent } from "./parser";

/** Default maximum quiet gap between related events, in milliseconds. */
export const DEFAULT_CORRELATION_WINDOW_MS = 5 * 60 * 1000;

export interface ServiceCluster {
  service: string;
  events: AnomalousEvent[];
  startMs: number | null;
  endMs: number | null;
}

export interface CorrelatedGroup {
  /** True when grouping used timestamps; false when events had none. */
  timed: boolean;
  startMs: number | null;
  endMs: number | null;
  clusters: ServiceCluster[];
  /** All anomalous events in the group, ordered by time (or file/line when untimed). */
  events: AnomalousEvent[];
}

function byTimeThenPosition(a: AnomalousEvent, b: AnomalousEvent): number {
  const delta = (a.event.epochMs ?? 0) - (b.event.epochMs ?? 0);
  if (delta !== 0) return delta;
  if (a.event.sourceFile !== b.event.sourceFile) {
    return a.event.sourceFile < b.event.sourceFile ? -1 : 1;
  }
  return a.event.lineNumber - b.event.lineNumber;
}

function byPosition(a: AnomalousEvent, b: AnomalousEvent): number {
  if (a.event.sourceFile !== b.event.sourceFile) {
    return a.event.sourceFile < b.event.sourceFile ? -1 : 1;
  }
  return a.event.lineNumber - b.event.lineNumber;
}

/**
 * Groups anomalous events into incident candidates using time windows.
 *
 * 1. Per service, timed events are sorted and split wherever the quiet gap
 *    exceeds `windowMs`, so failures hours apart become separate clusters.
 * 2. Service clusters whose time ranges overlap or lie within `windowMs` of
 *    each other are merged into one cross-service group (temporal
 *    co-occurrence, which is not proof of causation).
 * 3. Events without any timestamp cannot be placed in time; they are grouped
 *    per service and flagged `timed: false`.
 *
 * O(n log n) for the sorts; everything else is linear.
 */
export function correlateAnomalies(
  anomalous: readonly AnomalousEvent[],
  windowMs: number = DEFAULT_CORRELATION_WINDOW_MS,
): CorrelatedGroup[] {
  const timedByService = new Map<string, AnomalousEvent[]>();
  const untimedByService = new Map<string, AnomalousEvent[]>();

  for (const item of anomalous) {
    const target = item.event.epochMs === null ? untimedByService : timedByService;
    const list = target.get(item.event.service);
    if (list) list.push(item);
    else target.set(item.event.service, [item]);
  }

  const clusters: ServiceCluster[] = [];
  for (const [service, items] of timedByService) {
    items.sort(byTimeThenPosition);
    let current: ServiceCluster | null = null;
    for (const item of items) {
      const at = item.event.epochMs!;
      if (current && at - current.endMs! <= windowMs) {
        current.events.push(item);
        current.endMs = at;
      } else {
        current = { service, events: [item], startMs: at, endMs: at };
        clusters.push(current);
      }
    }
  }

  clusters.sort((a, b) => a.startMs! - b.startMs! || (a.service < b.service ? -1 : 1));

  const groups: CorrelatedGroup[] = [];
  let open: CorrelatedGroup | null = null;
  for (const cluster of clusters) {
    if (open && cluster.startMs! - open.endMs! <= windowMs) {
      open.clusters.push(cluster);
      open.endMs = Math.max(open.endMs!, cluster.endMs!);
    } else {
      open = {
        timed: true,
        startMs: cluster.startMs,
        endMs: cluster.endMs,
        clusters: [cluster],
        events: [],
      };
      groups.push(open);
    }
  }
  for (const group of groups) {
    group.events = group.clusters.flatMap((cluster) => cluster.events).sort(byTimeThenPosition);
  }

  for (const [service, items] of untimedByService) {
    items.sort(byPosition);
    groups.push({
      timed: false,
      startMs: null,
      endMs: null,
      clusters: [{ service, events: items, startMs: null, endMs: null }],
      events: items,
    });
  }

  return groups;
}

/**
 * Index of non-anomalous warning events, used to show nearby context (for
 * example a downstream "request delayed" warning) on an incident timeline.
 */
export class ContextIndex {
  private readonly events: ParsedEvent[];

  constructor(allEvents: readonly ParsedEvent[], anomalousIds: ReadonlySet<string>) {
    this.events = allEvents
      .filter(
        (event) =>
          event.epochMs !== null &&
          event.severity === "warn" &&
          !anomalousIds.has(event.id),
      )
      .sort((a, b) => a.epochMs! - b.epochMs!);
  }

  private lowerBound(target: number): number {
    let low = 0;
    let high = this.events.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.events[mid]!.epochMs! < target) low = mid + 1;
      else high = mid;
    }
    return low;
  }

  /** Warning events within [startMs - windowMs, endMs + windowMs]. */
  within(startMs: number, endMs: number, windowMs: number, limit: number): {
    events: ParsedEvent[];
    total: number;
  } {
    const from = this.lowerBound(startMs - windowMs);
    const to = this.lowerBound(endMs + windowMs + 1);
    return {
      events: this.events.slice(from, Math.min(to, from + limit)),
      total: Math.max(0, to - from),
    };
  }
}
