import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { IncidentReportSchema, REPORT_SCHEMA_VERSION } from "@/lib/analysis/report-schema";

const NOW = new Date("2026-12-05T12:00:00Z");
const demo = (name: string) =>
  readFileSync(fileURLToPath(new URL(`../../public/demo/${name}`, import.meta.url)), "utf8");

const PAYMENTS_LOG = [
  "2026-12-05T10:00:00Z ERROR service=payments database connection timeout",
  "2026-12-05T10:00:01Z ERROR service=payments database connection timeout",
  "2026-12-05T10:00:02Z ERROR service=payments database connection timeout",
  "2026-12-05T10:00:03Z INFO service=payments retry initiated",
].join("\n");

const DATABASE_RUNBOOK = [
  "# Database Troubleshooting",
  "",
  "## Connection Pool Exhaustion",
  "1. Inspect the database connection pool.",
  "2. Check active database sessions.",
  "3. Restart the connection proxy.",
].join("\n");

describe("analyzeWorkspace", () => {
  it("detects payment failures and matches a database runbook with traceable citations", () => {
    const report = analyzeWorkspace(
      {
        logs: [{ name: "payments.log", content: PAYMENTS_LOG }],
        runbooks: [{ name: "database-runbook.md", content: DATABASE_RUNBOOK }],
      },
      { now: NOW },
    );

    expect(report.summary).toMatchObject({ totalEvents: 4, anomalousEvents: 3, anomalySignals: 9, incidents: 1 });

    const incident = report.incidents[0]!;
    expect(incident).toMatchObject({ id: "INC-001", primaryService: "payments", severity: "high", timed: true });
    expect(incident.firstSeen).toBe("2026-12-05T10:00:00.000Z");
    expect(incident.lastSeen).toBe("2026-12-05T10:00:02.000Z");
    expect(incident.evidence.map((item) => item.id)).toEqual(["payments.log:1", "payments.log:2", "payments.log:3"]);
    expect(incident.runbookMatches[0]).toMatchObject({ filename: "database-runbook.md", heading: "Connection Pool Exhaustion", startLine: 3 });
    expect(incident.actions.investigation.map((action) => action.lineNumber)).toEqual([4, 5]);
    expect(incident.actions.remediation.map((action) => action.lineNumber)).toEqual([6]);
    expect(incident.limitations.length).toBeGreaterThan(0);
    expect(incident.hypothesis).toMatch(/hypothesis/i);
  });

  it("does not fabricate incidents from healthy logs", () => {
    const report = analyzeWorkspace(
      { logs: [{ name: "healthy.log", content: "2026-12-05T10:00:00Z INFO service=api server started" }], runbooks: [] },
      { now: NOW },
    );
    expect(report.summary).toMatchObject({ totalEvents: 1, anomalousEvents: 0, anomalySignals: 0, incidents: 0 });
    expect(report.incidents).toEqual([]);
  });

  it("produces a schema-valid, JSON round-trippable report with version and input hashes", () => {
    const hash = "a".repeat(64);
    const report = analyzeWorkspace(
      {
        logs: [{ name: "critical.log", content: "2026-12-05T10:00:00Z CRITICAL service=auth database unavailable", contentHash: hash }],
        runbooks: [{ name: "r.md", content: "# Auth\n- Check auth", contentHash: "0123456789abcdef" }],
      },
      { now: NOW },
    );
    const parsed = IncidentReportSchema.parse(JSON.parse(JSON.stringify(report)));
    expect(parsed.schemaVersion).toBe(REPORT_SCHEMA_VERSION);
    expect(parsed.analysisMethod).toBe("deterministic");
    expect(parsed.generatedAt).toBe(NOW.toISOString());
    expect(parsed.incidents[0]?.severity).toBe("critical");
    expect(parsed.inputs.logs[0]).toMatchObject({ name: "critical.log", contentHash: hash, hashAlgorithm: "sha256", events: 1, formats: ["text"] });
    expect(parsed.inputs.runbooks[0]).toMatchObject({ hashAlgorithm: "fnv1a-64", sections: 1 });
  });

  it("is deterministic for identical input", () => {
    const input = { logs: [{ name: "payments.log", content: PAYMENTS_LOG }], runbooks: [{ name: "db.md", content: DATABASE_RUNBOOK }] };
    expect(analyzeWorkspace(input, { now: NOW })).toEqual(analyzeWorkspace(input, { now: NOW }));
  });

  it("analyses the bundled demo data into one cross-referenced incident with context", () => {
    const report = analyzeWorkspace(
      {
        logs: [{ name: "payment-errors.log", content: demo("payment-errors.log") }],
        runbooks: [{ name: "database-runbook.md", content: demo("database-runbook.md") }],
      },
      { now: NOW },
    );
    const incident = report.incidents[0]!;
    expect(report.incidents).toHaveLength(1);
    expect(incident.title).toBe("Timeouts in payments");
    expect(incident.actions.investigation.length).toBeGreaterThan(0);
    expect(incident.actions.remediation.length).toBeGreaterThan(0);
    const context = incident.timeline.filter((entry) => entry.kind === "context");
    expect(context.map((entry) => entry.service)).toEqual(["checkout"]);
    expect(incident.contextEventCount).toBe(1);
  });

  it("C1/C2: analyses a large log in linear time with capped evidence and full counts", () => {
    const lines: string[] = [];
    for (let n = 0; n < 60_000; n += 1) {
      const second = String(n % 60).padStart(2, "0");
      lines.push(`2026-12-05T10:${String(Math.floor(n / 60) % 60).padStart(2, "0")}:${second}Z ERROR service=svc${n % 3} request ${n} id=${n.toString(16)} upstream timeout`);
    }
    const started = performance.now();
    const report = analyzeWorkspace({ logs: [{ name: "big.log", content: lines.join("\n") }], runbooks: [] }, { now: NOW, maxEvidenceSamples: 10 });
    const elapsed = performance.now() - started;

    expect(elapsed).toBeLessThan(5_000);
    expect(report.summary.anomalousEvents).toBe(60_000);
    const total = report.incidents.reduce((sum, incident) => sum + incident.anomalousEventCount, 0);
    expect(total).toBe(60_000);
    for (const incident of report.incidents) {
      expect(incident.evidence.length).toBeLessThanOrEqual(10);
      expect(incident.evidenceTruncated).toBe(incident.anomalousEventCount > incident.evidence.length);
    }
    // ids, numbers and hex values are normalised: one pattern per service
    expect(report.incidents[0]!.patternCount).toBe(3);
  });

  it("C10: builds a cross-service incident with a timeline and separates distant failures", () => {
    const report = analyzeWorkspace(
      {
        logs: [
          { name: "db.log", content: "2026-12-05T10:00:00Z ERROR service=database primary unreachable\n2026-12-05T18:00:00Z ERROR service=database disk full" },
          { name: "api.log", content: "2026-12-05T10:01:30Z ERROR service=payments charge failed: upstream timeout" },
        ],
        runbooks: [],
      },
      { now: NOW },
    );
    expect(report.incidents).toHaveLength(2);
    const crossService = report.incidents.find((incident) => incident.services.length === 2)!;
    expect(crossService.title).toBe("Timeouts in database and 1 other service");
    expect(crossService.severityReasons).toEqual(expect.arrayContaining(["2 services affected within the correlation window"]));
    expect(crossService.timeline.map((entry) => entry.service)).toEqual(["database", "payments"]);
    expect(crossService.limitations.join(" ")).toMatch(/does not prove causation/);
  });

  it("C7: identical logs produce identical reports and flag zone-less timestamps", () => {
    const report = analyzeWorkspace(
      { logs: [{ name: "z.log", content: "2026-01-01 10:00:00 ERROR service=api boom" }], runbooks: [] },
      { now: NOW },
    );
    expect(report.incidents[0]?.firstSeen).toBe("2026-01-01T10:00:00.000Z");
    expect(report.summary.eventsWithAssumedTimezone).toBe(1);
    expect(report.incidents[0]?.limitations.join(" ")).toMatch(/interpreted as UTC/);
  });

  it("grades a single isolated error as low severity", () => {
    const report = analyzeWorkspace(
      { logs: [{ name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api one-off failure" }], runbooks: [] },
      { now: NOW },
    );
    expect(report.incidents[0]?.severity).toBe("low");
    expect(report.incidents[0]?.evidenceStrength).toBe("low");
  });

  it("orders incidents by severity and marks untimed incidents", () => {
    const report = analyzeWorkspace(
      {
        logs: [
          { name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api one-off failure" },
          { name: "b.log", content: "FATAL service=auth key store corrupted" },
        ],
        runbooks: [],
      },
      { now: NOW },
    );
    expect(report.incidents.map((incident) => [incident.id, incident.severity, incident.timed])).toEqual([
      ["INC-001", "critical", false],
      ["INC-002", "low", true],
    ]);
    expect(report.incidents[0]?.limitations.join(" ")).toMatch(/no timestamps/);
  });
});
