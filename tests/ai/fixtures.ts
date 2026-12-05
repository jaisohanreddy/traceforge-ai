import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import type { AiInsight } from "@/lib/ai/schema";
import type { Incident, IncidentReport } from "@/types/incident";

/**
 * Synthetic incident data only: invented services, documentation IP ranges,
 * example.com addresses and fake credentials. Safe to send to a real API.
 */
export const SYNTHETIC_LOG = [
  "2026-12-05T10:00:00Z ERROR service=payments Database connection timeout host=10.20.30.40 user=alice@example.com",
  "2026-12-05T10:00:05Z ERROR service=payments Database connection timeout password=hunter2 token=abc123secret",
  "2026-12-05T10:00:10Z ERROR service=payments Database connection timeout Authorization: Bearer sk-test-FAKEFAKEFAKEFAKEFAKE1234",
  "2026-12-05T10:00:15Z ERROR service=payments Database connection timeout db=postgres://svc:pa55word@db.internal:5432/pay",
  "2026-12-05T10:00:20Z ERROR service=checkout Upstream payments request failed after 3 retries",
  "2026-12-05T10:01:00Z WARN service=checkout Payment request delayed",
  "2026-12-05T10:02:00Z INFO service=frontend User opened checkout",
].join("\n");

export const SYNTHETIC_RUNBOOK = [
  "# Database Connection Failures",
  "",
  "## Symptoms",
  "Payment requests fail when the database is unreachable or connections time out.",
  "",
  "## Investigation",
  "- Check database availability and connection pool saturation.",
  "- Inspect database connection timeout errors.",
  "",
  "## Remediation",
  "- Restore database connectivity.",
  "- Verify connection pool settings.",
].join("\n");

export function syntheticReport(): IncidentReport {
  return analyzeWorkspace(
    {
      logs: [{ name: "synthetic-payments.log", content: SYNTHETIC_LOG }],
      runbooks: [{ name: "synthetic-database-runbook.md", content: SYNTHETIC_RUNBOOK }],
    },
    { now: new Date("2026-12-05T12:00:00Z") },
  );
}

export function syntheticIncident(): Incident {
  const incident = syntheticReport().incidents[0];
  if (!incident) throw new Error("The synthetic logs should produce an incident.");
  return incident;
}

export function validInsight(overrides: Partial<AiInsight> = {}): AiInsight {
  return {
    summary: "Payments lost its database connection; checkout failures follow.",
    hypotheses: [
      {
        statement: "The payments database became unreachable or its connection pool was exhausted.",
        confidence: "medium",
        evidenceIds: ["E1", "E2"],
        runbookSectionIds: ["R1"],
        reasoning: "Repeated connection timeouts in payments precede checkout failures.",
      },
    ],
    nextChecks: [{ action: "Check database availability and pool saturation.", evidenceIds: ["E1"], runbookSectionIds: [] }],
    caveats: ["Only a sample of events was provided."],
    ...overrides,
  };
}

/** A generateContent response whose text is `insight` as JSON. */
export function geminiResponse(insight: unknown, init: { finishReason?: string } = {}): Response {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { role: "model", parts: [{ text: JSON.stringify(insight) }] }, finishReason: init.finishReason ?? "STOP" }],
      usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 200 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}
