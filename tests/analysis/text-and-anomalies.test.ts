import { describe, expect, it } from "vitest";
import { detectAnomalies, isTimeoutMessage } from "@/lib/analysis/anomaly-detector";
import { parseLogFile } from "@/lib/analysis/parser";
import { tokenize, toMessageTemplate } from "@/lib/analysis/text";
import { stripAnsi } from "@/lib/ansi";

const options = { referenceDate: new Date("2026-12-05T12:00:00Z") };

describe("toMessageTemplate (C12)", () => {
  it("normalises UUIDs, hex ids, IPs, emails, keyed ids and numbers", () => {
    const a = toMessageTemplate("req 550e8400-e29b-41d4-a716-446655440000 from 10.0.0.12:443 user=alice took 120ms trace=9f8e7d6c5b");
    const b = toMessageTemplate("req 123e4567-e89b-12d3-a456-426614174000 from 192.168.1.9:80 user=bob took 87ms trace=a1b2c3d4e5");
    expect(a).toBe(b);
    expect(a).toContain("<uuid>");
    expect(a).toContain("<ip>");
  });

  it("removes timestamps so identical messages at different times match", () => {
    expect(toMessageTemplate("2026-12-05T10:00:00Z ERROR db down"))
      .toBe(toMessageTemplate("2026-12-05T11:30:00Z ERROR db down"));
  });

  it("normalises IPv6 addresses but not clock times", () => {
    expect(toMessageTemplate("from 2001:db8:85a3:0:0:8a2e:370:7334")).toContain("<ip>");
    expect(toMessageTemplate("at 10:00:00")).not.toContain("<ip>");
  });
});

describe("tokenize", () => {
  it("drops stop words, level words, numbers and volatile values", () => {
    expect(tokenize("2026-12-05T10:00:00Z ERROR service=payments failed 500 id=abc123def")).toEqual(["payment"]);
  });

  it("folds plurals and 'timed out' / 'time out'", () => {
    expect(tokenize("connections timed out")).toEqual(["connection", "timeout"]);
    expect(tokenize("requests time out")).toEqual(["request", "timeout"]);
  });

  it("splits camelCase and snake_case identifiers", () => {
    expect(tokenize("SQLTimeoutException in connection_pool")).toEqual(
      expect.arrayContaining(["sql", "timeout", "exception", "connection", "pool"]),
    );
  });
});

describe("stripAnsi (C13)", () => {
  it("removes CSI and OSC sequences and leaves plain text untouched", () => {
    expect(stripAnsi("\u001b[1;31mERROR\u001b[0m done")).toBe("ERROR done");
    expect(stripAnsi("\u001b]8;;https://x\u0007link\u001b]8;;\u0007")).toBe("link");
    expect(stripAnsi("plain")).toBe("plain");
  });
});

describe("isTimeoutMessage", () => {
  it("matches timeout wording but not configuration values", () => {
    expect(isTimeoutMessage("Database connection timeout")).toBe(true);
    expect(isTimeoutMessage("upstream timed out")).toBe(true);
    expect(isTimeoutMessage("rpc deadline exceeded")).toBe(true);
    expect(isTimeoutMessage("connect ECONNREFUSED 10.0.0.1:5432")).toBe(true);
    expect(isTimeoutMessage("server started with timeout=30s")).toBe(false);
    expect(isTimeoutMessage("timeout: 5000")).toBe(false);
  });
});

describe("detectAnomalies (C11, C12)", () => {
  it("counts anomalous events separately from anomaly signals", () => {
    const events = parseLogFile(
      "p.log",
      [
        "2026-12-05T10:00:00Z ERROR service=payments Database connection timeout",
        "2026-12-05T10:00:05Z ERROR service=payments Database connection timeout",
        "2026-12-05T10:00:10Z ERROR service=payments Database connection timeout",
        "2026-12-05T10:00:11Z INFO service=payments retry scheduled",
      ].join("\n"),
      options,
    );
    const result = detectAnomalies(events);
    expect(result.anomalousEvents).toHaveLength(3);
    // each event: error-severity + timeout + repeated-pattern
    expect(result.signalCount).toBe(9);
    expect(result.anomalousEvents[0]?.signals).toEqual(["error-severity", "timeout", "repeated-pattern"]);
  });

  it("groups repeated warnings whose request ids differ", () => {
    const events = parseLogFile(
      "w.log",
      [1, 2, 3, 4].map((n) => `2026-12-05T10:00:0${n}Z WARN service=api slow request id=a1b2c${n}f`).join("\n"),
      options,
    );
    const result = detectAnomalies(events);
    expect(result.anomalousEvents).toHaveLength(4);
    expect(result.anomalousEvents.every((item) => item.signals.includes("repeated-pattern"))).toBe(true);
  });

  it("ignores info and debug lines, and isolated warnings", () => {
    const events = parseLogFile(
      "h.log",
      [
        "2026-12-05T10:00:00Z INFO service=api server started timeout=30s",
        "2026-12-05T10:00:01Z DEBUG service=api connection timeout probe",
        "2026-12-05T10:00:02Z WARN service=api cache miss ratio high",
      ].join("\n"),
      options,
    );
    expect(detectAnomalies(events).anomalousEvents).toHaveLength(0);
  });

  it("flags unlevelled lines that describe timeouts", () => {
    const events = parseLogFile("u.log", "upstream request timed out after 30s", options);
    expect(detectAnomalies(events).anomalousEvents[0]?.signals).toContain("timeout");
  });
});
