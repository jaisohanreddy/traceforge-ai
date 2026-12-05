import { describe, expect, it } from "vitest";
import { detectTextSeverity, parseLogFile } from "@/lib/analysis/parser";

const options = { referenceDate: new Date("2026-12-05T12:00:00Z") };
const iso = (epochMs: number | null | undefined) =>
  epochMs == null ? null : new Date(epochMs).toISOString();

describe("detectTextSeverity (C9)", () => {
  it("does not treat message words as levels", () => {
    expect(detectTextSeverity("Sent alert email to user").severity).toBe("unknown");
    expect(detectTextSeverity("stack trace dumped to disk").severity).toBe("unknown");
    expect(detectTextSeverity("result err=nil ok").severity).toBe("unknown");
    expect(detectTextSeverity("job finished with 0 errors").severity).toBe("unknown");
  });

  it("reads levels from fields and headers", () => {
    expect(detectTextSeverity("level=warn msg=slow")).toEqual({ severity: "warn", source: "field" });
    expect(detectTextSeverity("2026-12-05T10:00:00Z ERROR db down")).toEqual({ severity: "error", source: "header" });
    expect(detectTextSeverity("[warning] disk at 85%").severity).toBe("warn");
    expect(detectTextSeverity("error: cannot open file").severity).toBe("error");
    expect(detectTextSeverity("2026-12-05 10:00:00 FATAL out of memory").severity).toBe("critical");
  });

  it("an explicit INFO level wins over error words later in the message", () => {
    expect(detectTextSeverity("2026-12-05T10:00:00Z INFO retry after error succeeded").severity).toBe("info");
  });

  it("falls back to failure keywords for unlevelled lines", () => {
    expect(detectTextSeverity("Unhandled exception in worker")).toEqual({ severity: "error", source: "keyword" });
    expect(detectTextSeverity("kernel panic - not syncing").severity).toBe("critical");
  });
});

describe("parseLogFile: text", () => {
  it("extracts timestamp, severity, service and stable ids", () => {
    const [event] = parseLogFile(
      "payments.log",
      "2026-12-05T10:00:00Z ERROR service=payments Database connection timeout",
      options,
    );
    expect(event).toMatchObject({
      id: "payments.log:1",
      lineNumber: 1,
      severity: "error",
      service: "payments",
      format: "text",
      timestampAssumption: "none",
    });
    expect(iso(event?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
  });

  it("falls back to the file name for the service", () => {
    expect(parseLogFile("checkout-api.log", "2026-12-05T10:00:00Z ERROR boom", options)[0]?.service)
      .toBe("checkout-api");
  });

  it("C13: strips ANSI colour codes", () => {
    const [event] = parseLogFile("c.log", "\u001b[31m2026-12-05T10:00:00Z ERROR\u001b[0m service=api boom", options);
    expect(event?.message).toBe("2026-12-05T10:00:00Z ERROR service=api boom");
    expect(event?.severity).toBe("error");
  });

  it("folds stack-trace continuation lines into the preceding entry", () => {
    const events = parseLogFile(
      "app.log",
      [
        "2026-12-05T10:00:00Z ERROR service=api NullPointerException",
        "    at com.example.Handler.run(Handler.java:42)",
        "Caused by: java.sql.SQLTimeoutException",
        "2026-12-05T10:00:01Z INFO service=api recovered",
      ].join("\n"),
      options,
    );
    expect(events).toHaveLength(2);
    expect(events[0]?.continuationLines).toBe(2);
    expect(events[0]?.message).toContain("SQLTimeoutException");
    expect(events[1]?.lineNumber).toBe(4);
  });

  it("inherits the previous timestamp for lines without one", () => {
    const events = parseLogFile("a.log", "2026-12-05T10:00:00Z INFO start\nERROR no timestamp here", options);
    expect(iso(events[1]?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
    expect(events[1]?.timestampAssumption).toBe("inherited");
  });

  it("skips blank lines while preserving original line numbers", () => {
    const events = parseLogFile("a.log", "\n\n2026-12-05T10:00:00Z ERROR x\n", options);
    expect(events).toHaveLength(1);
    expect(events[0]?.lineNumber).toBe(3);
  });
});

describe("parseLogFile: structured formats (C8)", () => {
  it("parses generic JSON lines", () => {
    const [event] = parseLogFile(
      "api.jsonl.log",
      '{"time":"2026-12-05T10:00:00Z","level":"error","service":"api","msg":"upstream timeout"}',
      options,
    );
    expect(event).toMatchObject({ format: "json", severity: "error", service: "api", message: "upstream timeout" });
    expect(iso(event?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
  });

  it("maps pino numeric levels and epoch milliseconds", () => {
    const [event] = parseLogFile("p.log", '{"level":50,"time":1767225600000,"name":"worker","msg":"crash"}', options);
    expect(event).toMatchObject({ severity: "error", service: "worker" });
    expect(iso(event?.epochMs)).toBe("2026-01-01T00:00:00.000Z");
  });

  it("parses Google Cloud Logging entries (JSON lines)", () => {
    const entry = {
      insertId: "abc",
      logName: "projects/demo/logs/run.googleapis.com%2Fstderr",
      resource: { type: "cloud_run_revision", labels: { service_name: "checkout" } },
      severity: "ERROR",
      timestamp: "2026-12-05T10:00:00.123456Z",
      textPayload: "Payment gateway deadline exceeded",
    };
    const [event] = parseLogFile("cloud.log", JSON.stringify(entry), options);
    expect(event).toMatchObject({
      format: "cloud-logging",
      severity: "error",
      service: "checkout",
      message: "Payment gateway deadline exceeded",
    });
    expect(iso(event?.epochMs)).toBe("2026-12-05T10:00:00.123Z");
  });

  it("parses a pretty-printed Cloud Logging JSON array export with accurate line numbers", () => {
    const entries = [
      {
        insertId: "1",
        resource: { type: "k8s_container", labels: { container_name: "orders" } },
        severity: "WARNING",
        timestamp: "2026-12-05T10:00:00Z",
        jsonPayload: { message: "slow query" },
      },
      {
        insertId: "2",
        resource: { type: "cloud_run_revision", labels: { service_name: "billing" } },
        timestamp: "2026-12-05T10:00:01Z",
        httpRequest: { requestMethod: "POST", requestUrl: "/charge", status: 503 },
      },
    ];
    const content = JSON.stringify(entries, null, 2);
    const events = parseLogFile("export.json.log", content, options);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({ service: "orders", severity: "warn", message: "slow query", lineNumber: 2 });
    expect(events[1]).toMatchObject({ service: "billing", severity: "error", message: "POST /charge 503" });
    expect(content.split("\n")[events[1]!.lineNumber - 1]?.trim()).toBe("{");
  });

  it("maps Cloud Logging severities including CRITICAL, NOTICE and DEFAULT", () => {
    const line = (severity: string) =>
      JSON.stringify({ logName: "x", severity, timestamp: "2026-12-05T10:00:00Z", textPayload: "msg" });
    const events = parseLogFile("s.log", ["CRITICAL", "NOTICE", "DEFAULT"].map(line).join("\n"), options);
    expect(events.map((event) => event.severity)).toEqual(["critical", "info", "unknown"]);
  });

  it("parses RFC 3164 syslog with program as service", () => {
    const [event] = parseLogFile("syslog", "Dec  5 10:00:00 web01 nginx[123]: connect() failed (111: Connection refused)", options);
    expect(event).toMatchObject({ format: "syslog", service: "nginx", timestampAssumption: "assumed-year-utc" });
    expect(iso(event?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
  });

  it("parses RFC 5424 syslog using PRI severity", () => {
    const [event] = parseLogFile("s.log", "<11>1 2026-12-05T10:00:00Z host payments 42 - - charge rejected", options);
    expect(event).toMatchObject({ format: "syslog", service: "payments", severity: "error" });
  });

  it("parses web access logs: 5xx are errors, 4xx are informational, 429 is a warning", () => {
    const lines = [
      '10.0.0.1 - - [05/Dec/2026:10:00:00 +0000] "GET /api/orders HTTP/1.1" 503 12',
      '10.0.0.1 - - [05/Dec/2026:10:00:01 +0000] "GET /missing HTTP/1.1" 404 0',
      '10.0.0.1 - - [05/Dec/2026:10:00:02 +0000] "POST /login HTTP/1.1" 429 0',
    ];
    const events = parseLogFile("access.log", lines.join("\n"), options);
    expect(events.map((event) => [event.format, event.severity])).toEqual([
      ["web-access", "error"], ["web-access", "info"], ["web-access", "warn"],
    ]);
    expect(iso(events[0]?.epochMs)).toBe("2026-12-05T10:00:00.000Z");
  });

  it("treats malformed JSON as text", () => {
    const [event] = parseLogFile("x.log", "{not json} ERROR boom", options);
    expect(event?.format).toBe("text");
  });
});
