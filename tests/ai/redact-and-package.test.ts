import { describe, expect, it } from "vitest";
import { AiCitationError, filterCitations, toInvestigation } from "@/lib/ai/citations";
import { buildEvidencePackage } from "@/lib/ai/evidence-package";
import { redact, Redactor } from "@/lib/ai/redact";
import { AI_LIMITS, AiEvidencePackageSchema } from "@/lib/ai/schema";
import { IncidentReportSchema, REPORT_SCHEMA_VERSION, runbookRef } from "@/lib/analysis/report-schema";
import { ExportedReportSchema, withAiInvestigations } from "@/lib/exported-report";
import { serializeReport } from "@/lib/report-export";
import { syntheticIncident, syntheticReport, validInsight } from "./fixtures";

describe("redact", () => {
  it.each([
    ["contact alice.smith+ops@example.co.uk now", "[redacted-email]", "alice.smith"],
    ["from 192.168.10.254:8443 to 8.8.8.8", "[redacted-ip]", "192.168"],
    ["peer 2001:db8::8a2e:370:7334 reset", "[redacted-ip]", "2001:db8"],
    ["password=hunter2 user=bob", "password=[redacted-secret]", "hunter2"],
    ['{"api_key": "abc-123", "ok": true}', '"api_key": "[redacted-secret]"', "abc-123"],
    ["GET /cb?code=1&access_token=ya29.xyz&state=2", "access_token=[redacted-secret]", "ya29.xyz"],
    ["Authorization: Basic dXNlcjpwYXNz", "Authorization: [redacted-authorization]", "dXNlcjpwYXNz"],
    ["sent Bearer abcdefghijklmnop.qrs", "[redacted-authorization]", "abcdefghijklmnop"],
    ["jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.c2lnbmF0dXJlX2hlcmU done", "[redacted-jwt]", "eyJhbGci"],
    ["key AKIAIOSFODNN7EXAMPLE used", "[redacted-api-key]", "AKIAIOSFODNN7EXAMPLE"],
    ["google AIzaSyA-FAKEfakeFAKEfakeFAKEfakeFAKE012 used", "[redacted-api-key]", "AIzaSy"],
    ["dsn postgres://svc:pa55word@db.internal:5432/app", "postgres://[redacted-url-credentials]@db.internal", "pa55word"],
    ["card 4111 1111 1111 1111 declined", "[redacted-card]", "4111"],
    ["session 9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08 expired", "[redacted-token]", "9f86d081"],
    ["-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----", "[redacted-private-key]", "MIIEow"],
  ])("redacts %j", (input, expected, leaked) => {
    const result = redact(input);
    expect(result.text).toContain(expected);
    expect(result.text).not.toContain(leaked);
    expect(result.count).toBeGreaterThan(0);
    // Idempotent: the server redacts the browser's output again, which must change nothing.
    expect(redact(result.text)).toEqual({ text: result.text, count: 0 });
  });

  it("keeps ordinary log text, clock times, versions and non-card numbers", () => {
    const line = "2026-12-05T10:00:02Z ERROR service=payments v1.2.3.4.5 retry 3 of 5 at 10:00:02 order 1234567890123 took 1500ms";
    expect(redact(line)).toEqual({ text: line, count: 0 });
  });
});

describe("Redactor.deep", () => {
  /** Every string leaf of a JSON value, with a setter, so a test can poison each one. */
  function stringLeaves(node: unknown, path: (string | number)[] = []): (string | number)[][] {
    if (typeof node === "string") return [path];
    if (Array.isArray(node)) return node.flatMap((child, index) => stringLeaves(child, [...path, index]));
    if (node && typeof node === "object") return Object.entries(node).flatMap(([key, child]) => stringLeaves(child, [...path, key]));
    return [];
  }

  it("redacts a secret placed in any string field of the package", () => {
    const pkg = buildEvidencePackage(syntheticIncident()).package;
    const leaves = stringLeaves(pkg);
    expect(leaves.length).toBeGreaterThan(20);
    for (const path of leaves) {
      const poisoned = structuredClone(pkg) as unknown as Record<string | number, unknown>;
      let parent = poisoned;
      for (const key of path.slice(0, -1)) parent = parent[key] as Record<string | number, unknown>;
      parent[path.at(-1)!] = `${String(parent[path.at(-1)!])} password=hunter2 ops@example.com`;
      const json = JSON.stringify(new Redactor().deep(poisoned));
      expect(json, `field ${path.join(".")}`).not.toContain("hunter2");
      expect(json, `field ${path.join(".")}`).not.toContain("ops@example.com");
    }
  });

  it("leaves an already-redacted package unchanged, so ids, enums and timestamps still match", () => {
    const pkg = buildEvidencePackage(syntheticIncident()).package;
    const redactor = new Redactor();
    expect(redactor.deep(pkg)).toEqual(pkg);
    expect(redactor.count).toBe(0);
  });
});

describe("evidence package", () => {
  it("contains a compact, redacted excerpt with opaque ids and no file names", () => {
    const incident = syntheticIncident();
    const built = buildEvidencePackage(incident);
    const json = JSON.stringify(built.package);

    expect(AiEvidencePackageSchema.parse(built.package)).toEqual(built.package);
    expect(built.bytes).toBeLessThanOrEqual(AI_LIMITS.maxPackageBytes);
    for (const secret of ["alice@example.com", "10.20.30.40", "hunter2", "abc123secret", "sk-test-FAKE", "pa55word"]) {
      expect(json).not.toContain(secret);
    }
    expect(built.redactions).toBeGreaterThanOrEqual(6);
    expect(json).not.toContain("synthetic-payments.log");
    expect(json).not.toContain("synthetic-database-runbook.md");
    expect(built.package.evidence.map((item) => item.id)).toEqual(incident.evidence.slice(0, AI_LIMITS.maxEvidence).map((_, i) => `E${i + 1}`));
    expect(built.evidenceIds.E1).toBe(incident.evidence[0]!.id);
    expect(built.runbookRefs.R1).toBe(runbookRef(incident.runbookMatches[0]!));
  });

  it("caps evidence, patterns and message length", () => {
    const incident = syntheticIncident();
    const many = {
      ...incident,
      evidence: Array.from({ length: 40 }, (_, i) => ({ ...incident.evidence[0]!, id: `f.log:${i + 1}`, lineNumber: i + 1, message: "x ".repeat(2_000) })),
    };
    const built = buildEvidencePackage(many);
    expect(built.package.evidence).toHaveLength(AI_LIMITS.maxEvidence);
    expect(built.package.evidence[0]!.message.length).toBeLessThanOrEqual(AI_LIMITS.messageChars);
  });
});

describe("citation checks", () => {
  const ids = { evidence: new Set(["E1", "E2"]), runbooks: new Set(["R1"]) };

  it("discards whole items that cite an unknown evidence id or runbook section", () => {
    const insight = validInsight({
      hypotheses: [
        validInsight().hypotheses[0]!,
        { statement: "Fabricated", confidence: "high", evidenceIds: ["E1", "E99"], runbookSectionIds: [], reasoning: "" },
        { statement: "Bad runbook", confidence: "low", evidenceIds: ["E2"], runbookSectionIds: ["R7"], reasoning: "" },
      ],
      nextChecks: [
        { action: "ok", evidenceIds: [], runbookSectionIds: ["R1"] },
        { action: "bad", evidenceIds: ["E5"], runbookSectionIds: [] },
      ],
    });
    const { value, rejected } = filterCitations(insight, ids.evidence, ids.runbooks);
    expect(value.hypotheses.map((item) => item.statement)).toEqual([insight.hypotheses[0]!.statement]);
    expect(value.nextChecks.map((item) => item.action)).toEqual(["ok"]);
    expect(rejected).toBe(3);
  });

  it("maps package ids back to report ids and validates the result against the report", () => {
    const report = syntheticReport();
    const incident = report.incidents[0]!;
    const built = buildEvidencePackage(incident);
    const investigation = toInvestigation({
      incident,
      built,
      insight: validInsight(),
      model: "gemini-3.5-flash-lite",
      generatedAt: "2026-12-05T12:00:00.000Z",
      consentGivenAt: "2026-12-05T11:59:59.000Z",
      rejectedOnServer: 1,
    });
    expect(investigation.hypotheses[0]!.evidenceIds).toEqual([incident.evidence[0]!.id, incident.evidence[1]!.id]);
    expect(investigation.hypotheses[0]!.runbookRefs).toEqual([runbookRef(incident.runbookMatches[0]!)]);
    expect(investigation.rejectedItems).toBe(1);

    const combined = withAiInvestigations(report, [investigation]);
    expect(combined.analysisMethod).toBe("deterministic");
    expect(combined.schemaVersion).toBe(REPORT_SCHEMA_VERSION);
    expect(combined.incidents).toEqual(report.incidents);

    const markdown = serializeReport(combined, "markdown").body;
    expect(markdown).toContain("### AI-assisted hypotheses (unverified)");
    expect(markdown).toContain("by deterministic, rule-based analysis (no AI model)");

    // A citation that is not in the deterministic report fails validation.
    const forged = { ...investigation, hypotheses: [{ ...investigation.hypotheses[0]!, evidenceIds: ["other.log:1"] }] };
    expect(ExportedReportSchema.safeParse({ ...report, aiInvestigations: [forged] }).success).toBe(false);
    const forgedRunbook = { ...investigation, hypotheses: [{ ...investigation.hypotheses[0]!, runbookRefs: ["x.md:1-2"] }] };
    expect(ExportedReportSchema.safeParse({ ...report, aiInvestigations: [forgedRunbook] }).success).toBe(false);
    const unknownIncident = { ...investigation, incidentId: "INC-999" };
    expect(ExportedReportSchema.safeParse({ ...report, aiInvestigations: [unknownIncident] }).success).toBe(false);
    // Attaching drops investigations of incidents that are not in the report.
    expect(withAiInvestigations(report, [unknownIncident]).aiInvestigations).toEqual([]);

    // The deterministic contract knows nothing about AI: it strips the field.
    expect("aiInvestigations" in IncidentReportSchema.parse(combined)).toBe(false);
  });

  it("rejects a response with no hypothesis citing known evidence", () => {
    const incident = syntheticIncident();
    const built = buildEvidencePackage(incident);
    expect(() =>
      toInvestigation({
        incident,
        built,
        insight: validInsight({ hypotheses: [{ statement: "x", confidence: "low", evidenceIds: ["E42"], runbookSectionIds: [], reasoning: "" }] }),
        model: "m",
        generatedAt: "2026-12-05T12:00:00.000Z",
        consentGivenAt: "2026-12-05T12:00:00.000Z",
        rejectedOnServer: 0,
      }),
    ).toThrow(AiCitationError);
  });

  it("leaves a report without AI investigations unchanged", () => {
    const report = syntheticReport();
    expect(withAiInvestigations(report, [])).toBe(report);
    expect("aiInvestigations" in report).toBe(false);
  });
});
