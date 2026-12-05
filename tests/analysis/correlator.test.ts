import { describe, expect, it } from "vitest";
import { detectAnomalies } from "@/lib/analysis/anomaly-detector";
import { ContextIndex, correlateAnomalies } from "@/lib/analysis/correlator";
import { compareEvents, parseLogFile, type ParsedEvent } from "@/lib/analysis/parser";

const options = { referenceDate: new Date("2026-12-05T12:00:00Z") };
const MINUTE = 60_000;

function groupsFor(lines: string[], windowMs = 5 * MINUTE) {
  const events = parseLogFile("app.log", lines.join("\n"), options);
  return correlateAnomalies(detectAnomalies(events).anomalousEvents, windowMs);
}

describe("correlateAnomalies (C10)", () => {
  it("splits one service's failures separated by more than the window", () => {
    const groups = groupsFor([
      "2026-01-01T00:00:00Z ERROR service=api first outage",
      "2026-03-01T00:00:00Z ERROR service=api second outage",
    ]);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => group.timed)).toBe(true);
  });

  it("keeps a burst within the quiet-gap window together", () => {
    const groups = groupsFor([
      "2026-12-05T10:00:00Z ERROR service=api a",
      "2026-12-05T10:04:00Z ERROR service=api b",
      "2026-12-05T10:08:00Z ERROR service=api c",
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.events).toHaveLength(3);
  });

  it("merges overlapping failures in different services into one cross-service group", () => {
    const groups = groupsFor([
      "2026-12-05T10:00:00Z ERROR service=database primary unreachable",
      "2026-12-05T10:01:00Z ERROR service=payments charge failed: database timeout",
      "2026-12-05T10:02:00Z ERROR service=checkout payment step failed",
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.clusters.map((cluster) => cluster.service)).toEqual(["database", "payments", "checkout"]);
    expect(groups[0]?.events.map((item) => item.event.service)).toEqual(["database", "payments", "checkout"]);
  });

  it("does not merge services whose failures are far apart", () => {
    const groups = groupsFor([
      "2026-12-05T10:00:00Z ERROR service=database primary unreachable",
      "2026-12-05T14:00:00Z ERROR service=checkout payment step failed",
    ]);
    expect(groups).toHaveLength(2);
  });

  it("respects a custom window", () => {
    const lines = [
      "2026-12-05T10:00:00Z ERROR service=api a",
      "2026-12-05T10:02:00Z ERROR service=api b",
    ];
    expect(groupsFor(lines, MINUTE)).toHaveLength(2);
    expect(groupsFor(lines, 3 * MINUTE)).toHaveLength(1);
  });

  it("groups untimed events per service and marks them untimed", () => {
    const groups = groupsFor(["ERROR service=api boom", "ERROR service=db boom"]);
    expect(groups).toHaveLength(2);
    expect(groups.every((group) => !group.timed && group.startMs === null)).toBe(true);
  });

  it("orders events chronologically even when files are out of order", () => {
    const groups = groupsFor([
      "2026-12-05T10:00:05Z ERROR service=api later",
      "2026-12-05T10:00:01Z ERROR service=api earlier",
    ]);
    expect(groups[0]?.events.map((item) => item.event.lineNumber)).toEqual([2, 1]);
  });
});

describe("ContextIndex", () => {
  it("returns non-anomalous warnings near an incident window", () => {
    const events = parseLogFile(
      "ctx.log",
      [
        "2026-12-05T09:00:00Z WARN service=checkout too early",
        "2026-12-05T10:01:00Z WARN service=checkout payment request delayed",
        "2026-12-05T10:03:00Z INFO service=checkout not a warning",
      ].join("\n"),
      options,
    );
    const start = Date.parse("2026-12-05T10:00:00Z");
    const result = new ContextIndex(events, new Set()).within(start, start + 10_000, 5 * MINUTE, 10);
    expect(result.total).toBe(1);
    expect(result.events[0]?.lineNumber).toBe(2);
  });
});

describe("compareEvents (the engine's single ordering rule)", () => {
  const event = (sourceFile: string, lineNumber: number, epochMs: number | null): ParsedEvent => ({
    id: `${sourceFile}:${lineNumber}`,
    sourceFile,
    lineNumber,
    epochMs,
    timestampAssumption: epochMs === null ? null : "none",
    severity: "error",
    severitySource: "header",
    service: "svc",
    message: "m",
    format: "text",
    continuationLines: 0,
  });

  it("orders by time, puts untimed events last, then breaks ties by file and line", () => {
    const events = [event("b.log", 1, null), event("a.log", 9, 2_000), event("b.log", 2, 1_000), event("a.log", 3, 1_000), event("a.log", 1, null)];
    expect(events.sort(compareEvents).map((item) => item.id)).toEqual(["a.log:3", "b.log:2", "a.log:9", "a.log:1", "b.log:1"]);
  });
});
