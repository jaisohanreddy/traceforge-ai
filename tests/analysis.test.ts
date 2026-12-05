
import test from "node:test";
import assert from "node:assert/strict";
import { analyzeWorkspace } from "../src/lib/analysis/incident-engine";

test("detects payment failures and matches a database runbook", () => {
  const report = analyzeWorkspace({
    logs: [
      {
        name: "payments.log",
        content: [
          "2026-12-05T10:00:00Z ERROR service=payments database connection timeout",
          "2026-12-05T10:00:01Z ERROR service=payments database connection timeout",
          "2026-12-05T10:00:02Z ERROR service=payments database connection timeout",
          "2026-12-05T10:00:03Z INFO service=payments retry initiated",
        ].join("\n"),
      },
    ],
    runbooks: [
      {
        name: "database-runbook.md",
        content: [
          "# Database Troubleshooting",
          "",
          "## Connection Pool Exhaustion",
          "1. Inspect the database connection pool.",
          "2. Check active database sessions.",
          "3. Verify database availability.",
        ].join("\n"),
      },
    ],
  });

  assert.equal(report.totalEvents, 4);
  assert.ok(report.totalAnomalies >= 4);
  assert.equal(report.incidents.length, 1);

  const incident = report.incidents[0]!;

  assert.equal(incident.service, "payments");
  assert.equal(incident.severity, "high");
  assert.ok(incident.evidence.length >= 3);
  assert.ok(incident.runbookMatches.length > 0);
  assert.ok(incident.remediation.length > 0);

  assert.equal(incident.evidence[0]?.sourceFile, "payments.log");
  assert.equal(incident.evidence[0]?.lineNumber, 1);

  assert.ok(
    report.incidents.every((item) =>
      item.limitations.length > 0
    ),
  );
});

test("does not fabricate incidents from healthy logs", () => {
  const report = analyzeWorkspace({
    logs: [
      {
        name: "healthy.log",
        content:
          "2026-12-05T10:00:00Z INFO service=api server started",
      },
    ],
    runbooks: [],
  });

  assert.equal(report.totalEvents, 1);
  assert.equal(report.totalAnomalies, 0);
  assert.equal(report.incidents.length, 0);
});

test("produces valid JSON-compatible report data", () => {
  const report = analyzeWorkspace({
    logs: [
      {
        name: "critical.log",
        content:
          "2026-12-05T10:00:00Z CRITICAL service=auth database unavailable",
      },
    ],
    runbooks: [],
  });

  const serialized = JSON.stringify(report);
  const parsed = JSON.parse(serialized);

  assert.equal(parsed.analysisMethod, "deterministic");
  assert.equal(parsed.incidents[0].severity, "critical");
});
