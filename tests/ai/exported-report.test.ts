import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AI_NOTICE, type AiInvestigation } from "@/lib/ai/schema";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { runbookRef, type Incident } from "@/lib/analysis/report-schema";
import { ExportedReportSchema, withAiInvestigations } from "@/lib/exported-report";
import { serializeReport } from "@/lib/report-export";

/**
 * The demo workspace has two incidents with different evidence and runbook
 * matches, so citations that are real but belong to the other incident can
 * be tested.
 */
const demo = (name: string) => ({ name, content: readFileSync(join(process.cwd(), "public", "demo", name), "utf8") });
const report = analyzeWorkspace(
  {
    logs: [demo("checkout-platform.log"), demo("payment-errors.log"), demo("cloud-run-gateway.json")],
    runbooks: [demo("connection-pool-exhaustion.md"), demo("database-runbook.md"), demo("auth-signing-keys.md")],
  },
  { now: new Date("2026-12-05T18:00:00.000Z") },
);
const [first, second] = report.incidents as [Incident, Incident];

function investigation(incident: Incident, overrides: Partial<AiInvestigation> = {}): AiInvestigation {
  return {
    incidentId: incident.id,
    kind: "ai-hypothesis",
    provider: "gemini-developer-api",
    model: "gemini-test",
    generatedAt: "2026-12-05T18:01:00.000Z",
    consentGivenAt: "2026-12-05T18:00:30.000Z",
    excerpt: { evidenceLines: 1, patterns: 1, runbookSections: 1, redactions: 0 },
    summary: `Synthetic summary for ${incident.id}.`,
    hypotheses: [
      {
        statement: `Synthetic hypothesis for ${incident.id}.`,
        confidence: "medium",
        evidenceIds: [incident.evidence[0]!.id],
        runbookRefs: [runbookRef(incident.runbookMatches[0]!)],
        reasoning: "Synthetic reasoning.",
      },
    ],
    nextChecks: [{ action: `Synthetic check for ${incident.id}.`, evidenceIds: [incident.evidence[0]!.id], runbookRefs: [] }],
    caveats: ["Synthetic caveat."],
    rejectedItems: 0,
    notice: AI_NOTICE,
    ...overrides,
  };
}

const firstEvidence = new Set(first.evidence.map((item) => item.id));
const firstRunbooks = new Set(first.runbookMatches.map(runbookRef));
const otherEvidence = second.evidence.map((item) => item.id).find((id) => !firstEvidence.has(id))!;
const otherRunbook = second.runbookMatches.map(runbookRef).find((ref) => !firstRunbooks.has(ref))!;

describe("exported report with AI investigations", () => {
  it("has two incidents with evidence and a runbook section the other does not share", () => {
    expect(report.incidents).toHaveLength(2);
    expect(otherEvidence).toBeDefined();
    expect(otherRunbook).toBeDefined();
  });

  it("includes valid investigations in both formats and leaves the deterministic fields unchanged", () => {
    const investigations = [investigation(first), investigation(second)];
    const exported = withAiInvestigations(report, investigations);

    const json = JSON.parse(serializeReport(exported, "json").body);
    expect(json.aiInvestigations).toEqual(investigations);
    const { aiInvestigations: _ai, ...deterministic } = json;
    expect(deterministic).toEqual(report);

    const markdown = serializeReport(exported, "markdown").body;
    for (const item of investigations) {
      expect(markdown).toContain(item.summary);
      expect(markdown).toContain(item.hypotheses[0]!.statement);
      expect(markdown).toContain(item.nextChecks[0]!.action);
    }
    expect(markdown.match(/### AI-assisted hypotheses \(unverified\)/g)).toHaveLength(2);
  });

  it("drops investigations of unknown incidents and keeps the valid ones", () => {
    const unknown = investigation(first, { incidentId: "INC-999", summary: "Investigation of an unknown incident." });
    const exported = withAiInvestigations(report, [investigation(first), unknown]);
    expect(exported.aiInvestigations?.map((item) => item.incidentId)).toEqual([first.id]);
    expect(serializeReport(exported, "json").body).not.toContain("INC-999");
    expect(serializeReport(exported, "markdown").body).not.toContain(unknown.summary);
  });

  const hypothesis = () => investigation(first).hypotheses[0]!;
  const crossIncident: Record<string, () => AiInvestigation> = {
    "a hypothesis citing another incident's evidence": () =>
      investigation(first, { hypotheses: [{ ...hypothesis(), evidenceIds: [otherEvidence] }] }),
    "a next check citing another incident's evidence": () =>
      investigation(first, { nextChecks: [{ action: "Check.", evidenceIds: [otherEvidence], runbookRefs: [] }] }),
    "a hypothesis citing another incident's runbook section": () =>
      investigation(first, { hypotheses: [{ ...hypothesis(), runbookRefs: [otherRunbook] }] }),
    "a next check citing another incident's runbook section": () =>
      investigation(first, { nextChecks: [{ action: "Check.", evidenceIds: [], runbookRefs: [otherRunbook] }] }),
  };

  for (const [name, build] of Object.entries(crossIncident)) {
    it(`refuses to export ${name}`, () => {
      const forged = build();
      expect(ExportedReportSchema.safeParse({ ...report, aiInvestigations: [forged] }).success).toBe(false);
      expect(() => withAiInvestigations(report, [forged])).toThrow();
      // A valid investigation alongside does not let the forged one through.
      expect(() => withAiInvestigations(report, [investigation(second), forged])).toThrow();
    });
  }
});
