import { describe, expect, it } from "vitest";
import {
  findTimestampInText,
  parseClfDate,
  parseEpoch,
  parseIsoLike,
  parseSlashDate,
  parseSyslogDate,
  parseTimestampValue,
} from "@/lib/analysis/timestamps";

const REFERENCE = new Date("2026-12-05T12:00:00Z");
const iso = (epochMs: number | undefined) =>
  epochMs === undefined ? undefined : new Date(epochMs).toISOString();

describe("parseIsoLike", () => {
  it("parses explicit UTC and offsets exactly", () => {
    expect(iso(parseIsoLike("2026-12-05T10:00:00Z")?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(iso(parseIsoLike("2026-12-05T15:30:00+05:30")?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(iso(parseIsoLike("2026-12-05T05:00:00-0500")?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(parseIsoLike("2026-12-05T10:00:00Z")?.assumption).toBe("none");
  });

  it("C7: reads zone-less timestamps as UTC regardless of host timezone", () => {
    const parsed = parseIsoLike("2026-01-01 10:00:00 INFO started");
    expect(iso(parsed?.epochMs)).toBe("2026-01-01T10:00:00.000Z");
    expect(parsed?.assumption).toBe("assumed-utc");
  });

  it("keeps millisecond precision and truncates nanoseconds", () => {
    expect(iso(parseIsoLike("2026-12-05T10:00:00.123456789Z")?.epochMs)).toBe("2026-12-05T10:00:00.123Z");
    expect(iso(parseIsoLike("2026-12-05 10:00:00,5 WARN")?.epochMs)).toBe("2026-12-05T10:00:00.500Z");
  });

  it("rejects impossible calendar dates", () => {
    expect(parseIsoLike("2026-02-30T10:00:00Z")).toBeNull();
    expect(parseIsoLike("2026-13-01T10:00:00Z")).toBeNull();
  });
});

describe("other timestamp formats", () => {
  it("parses Common Log Format dates with offsets", () => {
    expect(iso(parseClfDate('1.2.3.4 - - [10/Oct/2026:13:55:36 -0700] "GET / HTTP/1.1"')?.epochMs))
      .toBe("2026-10-10T20:55:36.000Z");
  });

  it("parses YYYY/MM/DD timestamps as UTC", () => {
    const parsed = parseSlashDate("2026/12/05 10:00:00 [error] upstream timed out");
    expect(iso(parsed?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(parsed?.assumption).toBe("assumed-utc");
  });

  it("infers the syslog year from the reference date and flags the assumption", () => {
    const parsed = parseSyslogDate("Dec  5 10:00:00 host app[1]: ok", REFERENCE);
    expect(iso(parsed?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(parsed?.assumption).toBe("assumed-year-utc");
  });

  it("uses the previous year when a syslog date would be in the future", () => {
    const january = new Date("2027-01-02T00:00:00Z");
    expect(iso(parseSyslogDate("Dec 31 23:00:00 host app: ok", january)?.epochMs))
      .toBe("2026-12-31T23:00:00.000Z");
  });

  it("interprets epoch seconds and milliseconds", () => {
    expect(iso(parseEpoch(1_767_225_600)?.epochMs)).toBe("2026-01-01T00:00:00.000Z");
    expect(iso(parseEpoch(1_767_225_600_000)?.epochMs)).toBe("2026-01-01T00:00:00.000Z");
    expect(parseEpoch(-5)).toBeNull();
  });

  it("parses structured timestamp values", () => {
    expect(iso(parseTimestampValue("2026-01-01T00:00:00Z")?.epochMs)).toBe("2026-01-01T00:00:00.000Z");
    expect(iso(parseTimestampValue("1767225600")?.epochMs)).toBe("2026-01-01T00:00:00.000Z");
    expect(iso(parseTimestampValue({ seconds: 1_767_225_600, nanos: 5_000_000 })?.epochMs))
      .toBe("2026-01-01T00:00:00.005Z");
    expect(parseTimestampValue(null)).toBeNull();
  });

  it("finds a timestamp anywhere in a free-text line", () => {
    expect(iso(findTimestampInText("[worker-1] 2026-12-05T10:00:00Z boom", REFERENCE)?.epochMs))
      .toBe("2026-12-05T10:00:00.000Z");
    expect(findTimestampInText("no time here", REFERENCE)).toBeNull();
  });
});
