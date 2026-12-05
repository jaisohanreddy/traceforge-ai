import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { IncidentReportSchema } from "@/lib/analysis/report-schema";
import { withAiInvestigations } from "@/lib/exported-report";
import { serializeReport } from "@/lib/report-export";

/**
 * Golden exports of the demo workspace without AI investigations. The files
 * were checked byte for byte against the output of the previous commit
 * (61907f3) when they were recorded, so any change to the deterministic report
 * or its rendering shows up here. If a change is intended, review the diff of
 * the golden files and update them with `vitest -u`.
 */
const demo = (name: string) => ({ name, content: readFileSync(join(process.cwd(), "public", "demo", name), "utf8") });
const report = analyzeWorkspace(
  {
    logs: [demo("checkout-platform.log"), demo("payment-errors.log"), demo("cloud-run-gateway.json")],
    runbooks: [demo("connection-pool-exhaustion.md"), demo("database-runbook.md"), demo("auth-signing-keys.md")],
  },
  { now: new Date("2026-12-05T18:00:00.000Z") },
);

describe("deterministic export compatibility", () => {
  it("exports the demo report as the recorded JSON, byte for byte", async () => {
    await expect(serializeReport(report, "json").body).toMatchFileSnapshot("./__golden__/demo-report.json");
  });

  it("exports the demo report as the recorded Markdown, byte for byte", async () => {
    await expect(serializeReport(report, "markdown").body).toMatchFileSnapshot("./__golden__/demo-report.md");
  });

  it("serialises the JSON export as the report itself, with no added fields", () => {
    expect(serializeReport(report, "json").body).toBe(`${JSON.stringify(report, null, 2)}\n`);
    expect(Object.keys(JSON.parse(serializeReport(report, "json").body))).toEqual(Object.keys(report));
  });

  it("leaves the export unchanged, without an aiInvestigations field, when no investigations are attached", () => {
    for (const exported of [withAiInvestigations(report), withAiInvestigations(report, [])]) {
      expect(exported).toBe(report);
      expect("aiInvestigations" in exported).toBe(false);
      expect(serializeReport(exported, "json").body).toBe(serializeReport(report, "json").body);
      expect(serializeReport(exported, "markdown").body).toBe(serializeReport(report, "markdown").body);
    }
  });

  it("keeps the deterministic report valid against its own schema, unchanged by parsing", () => {
    expect(IncidentReportSchema.parse(report)).toEqual(report);
    expect("aiInvestigations" in IncidentReportSchema.shape).toBe(false);
  });
});
