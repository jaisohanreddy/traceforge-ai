import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { describe, expect, it } from "vitest";
import { toInvestigation } from "@/lib/ai/citations";
import { buildEvidencePackage } from "@/lib/ai/evidence-package";
import { generateInsight, readGeminiConfig } from "@/lib/ai/gemini";
import { IncidentReportSchema } from "@/lib/analysis/report-schema";
import { syntheticReport } from "./fixtures";

/**
 * One real request to the Gemini Developer API, with synthetic data only.
 * Skipped unless run with `npm run test:ai-live`, which sets
 * GEMINI_LIVE_TEST=1. CI never runs it.
 *
 * GEMINI_API_KEY and GEMINI_MODEL come from .env.local when it sets them, even
 * if the shell exports other values (a stale exported key otherwise wins and
 * Google answers INVALID_ARGUMENT). Values are never printed, only their source.
 */
const live = process.env.GEMINI_LIVE_TEST === "1";
const sources: string[] = [];
if (live) {
  const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  for (const name of ["GEMINI_API_KEY", "GEMINI_MODEL"] as const) {
    if (local[name]) {
      if (process.env[name] && process.env[name] !== local[name]) sources.push(`${name}: .env.local (overrides a different shell value)`);
      else sources.push(`${name}: .env.local`);
      process.env[name] = local[name];
    } else {
      sources.push(`${name}: ${process.env[name] ? "shell" : "unset"}`);
    }
  }
}

describe.runIf(live)("Gemini Developer API (live, synthetic data)", () => {
  it("returns a structured, citation-checked investigation", async () => {
    const config = readGeminiConfig();
    console.info(`[live] ${sources.join("; ")}`);
    if (!config) throw new Error("Set GEMINI_API_KEY in .env.local to run the live check.");

    const report = syntheticReport();
    const incident = report.incidents[0]!;
    const built = buildEvidencePackage(incident);
    const insight = await generateInsight(config, built.package);
    const investigation = toInvestigation({
      incident,
      built,
      insight,
      model: config.model,
      generatedAt: new Date().toISOString(),
      consentGivenAt: new Date().toISOString(),
      rejectedOnServer: 0,
    });
    const combined = IncidentReportSchema.parse({ ...report, aiInvestigations: [investigation] });

    expect(combined.analysisMethod).toBe("deterministic");
    expect(investigation.hypotheses.length).toBeGreaterThan(0);
    const evidence = new Set(incident.evidence.map((item) => item.id));
    for (const hypothesis of investigation.hypotheses) {
      expect(hypothesis.evidenceIds.length).toBeGreaterThan(0);
      for (const id of hypothesis.evidenceIds) expect(evidence.has(id)).toBe(true);
    }
    console.info(
      `[live] model=${config.model} hypotheses=${investigation.hypotheses.length} checks=${investigation.nextChecks.length} rejected=${investigation.rejectedItems} redactions=${built.redactions}`,
    );
  }, 60_000);
});
