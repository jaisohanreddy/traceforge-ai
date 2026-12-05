import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { ANALYSIS_STAGES, overallProgress, type AnalysisProgressEvent } from "@/lib/analysis/stages";
import { systemHealth } from "@/lib/health";
import { ingestFiles } from "@/lib/ingestion";
import { reportToMarkdown } from "@/lib/report-markdown";
import { reportFileName, serializeReport } from "@/lib/report-export";

const demo = (name: string) => ({ name, content: readFileSync(join(process.cwd(), "public", "demo", name), "utf8") });
const NOW = new Date("2026-12-05T18:00:00.000Z");
const DEMO_INPUT = {
  logs: [demo("checkout-platform.log"), demo("payment-errors.log"), demo("cloud-run-gateway.json")],
  runbooks: [demo("connection-pool-exhaustion.md"), demo("database-runbook.md"), demo("auth-signing-keys.md")],
};

describe("engine progress events", () => {
  it("reports every stage in pipeline order, each started before it finished, with measured timings", () => {
    const events: AnalysisProgressEvent[] = [];
    analyzeWorkspace(DEMO_INPUT, { now: NOW, onProgress: (event) => events.push(event) });

    const finished = events.filter((event) => event.status === "done");
    expect(finished.map((event) => event.stage)).toEqual(ANALYSIS_STAGES.map((stage) => stage.id));
    for (const done of finished) {
      const started = events.findIndex((event) => event.stage === done.stage && event.status === "running");
      expect(started).toBeGreaterThanOrEqual(0);
      expect(started).toBeLessThan(events.indexOf(done));
      expect(done.status === "done" && done.elapsedMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("reports per-file parsing progress and real stage results", () => {
    const events: AnalysisProgressEvent[] = [];
    const report = analyzeWorkspace(DEMO_INPUT, { now: NOW, onProgress: (event) => events.push(event) });
    const parsing = events.filter((event) => event.stage === "parse" && event.status === "running" && event.detail);
    expect(parsing.map((event) => event.detail)).toEqual(DEMO_INPUT.logs.map((log) => log.name));
    expect(events.find((event) => event.stage === "parse" && event.status === "done")?.detail).toBe(`${report.summary.totalEvents} events`);
    expect(events.find((event) => event.stage === "correlate" && event.status === "done")?.detail).toBe("2 incidents");
  });

  it("does not change the report", () => {
    const withProgress = analyzeWorkspace(DEMO_INPUT, { now: NOW, onProgress: () => {} });
    expect(withProgress).toEqual(analyzeWorkspace(DEMO_INPUT, { now: NOW }));
  });

  it("rejects ambiguous input at the validation stage and reports no later stage", () => {
    const events: AnalysisProgressEvent[] = [];
    const input = { logs: [demo("payment-errors.log"), demo("payment-errors.log")], runbooks: [] };
    expect(() => analyzeWorkspace(input, { now: NOW, onProgress: (event) => events.push(event) })).toThrow(/Duplicate input file name/);
    expect(new Set(events.map((event) => event.stage))).toEqual(new Set(["validate"]));
  });

  it("derives overall progress only from reported stages", () => {
    expect(overallProgress(new Set(), null)).toBe(0);
    expect(overallProgress(new Set(["validate"]), { stage: "parse", fraction: 0.5 })).toBeCloseTo(1.5 / 6);
    expect(overallProgress(new Set(ANALYSIS_STAGES.map((stage) => stage.id)), null)).toBe(1);
  });
});

describe("structured ingestion rejections", () => {
  it("names each rejected file with its reason", async () => {
    const result = await ingestFiles(
      "system-log",
      [new File(["ok\n"], "a.log"), new File(["x"], "image.png"), new File([""], "empty.log")],
      [],
    );
    expect(result.added.map((item) => item.name)).toEqual(["a.log"]);
    expect(result.rejected.map(({ name }) => name)).toEqual(["image.png", "empty.log"]);
    expect(result.rejected[0]!.reason).toMatch(/Unsupported file format/);
    expect(result.errors).toEqual(result.rejected.map(({ name, reason }) => `${name}: ${reason}`));
  });
});

describe("system health", () => {
  it("summarises the worst severity in plain language", () => {
    const health = systemHealth(analyzeWorkspace(DEMO_INPUT, { now: NOW }));
    expect(health.worst).toBe("critical");
    expect(health.headline).toBe("Critical problems found");
    expect(health.counts).toEqual({ critical: 1, high: 1, medium: 0, low: 0 });
    expect(health.detail).toMatch(/^2 incidents across \d+ services, from 31 events from 3 log files\.$/);
  });

  it("states plainly when nothing was found", () => {
    const report = analyzeWorkspace({ logs: [{ name: "ok.log", content: "2026-12-05T10:00:00Z INFO service=api fine" }], runbooks: [] }, { now: NOW });
    expect(systemHealth(report)).toMatchObject({ worst: null, headline: "No problems detected" });
  });
});

describe("readable Markdown report", () => {
  const report = analyzeWorkspace(DEMO_INPUT, { now: NOW });
  const markdown = reportToMarkdown(report);

  it("contains every incident, evidence citation, runbook reference and quoted action from the report", () => {
    for (const incident of report.incidents) {
      expect(markdown).toContain(`## ${incident.id} · ${incident.severity.toUpperCase()}`);
      for (const item of incident.evidence) expect(markdown).toContain(`\`${item.sourceFile}:${item.lineNumber}\``);
      for (const match of incident.runbookMatches) expect(markdown).toContain(`${match.filename}:${match.startLine}-${match.endLine}`);
      for (const action of Object.values(incident.actions).flat()) expect(markdown).toContain(`${action.sourceFile}:${action.lineNumber}`);
    }
    expect(markdown).toContain("no AI model");
    expect(markdown).toContain(report.schemaVersion);
  });

  it("separates inferred explanations from detected facts", () => {
    expect(markdown).toContain("**Inferred explanation** (rule-based, not verified):");
    expect(markdown).toContain("**Detected facts:**");
  });

  it("escapes log text that would otherwise break Markdown", () => {
    const tricky = analyzeWorkspace(
      { logs: [{ name: "t.log", content: "2026-12-05T10:00:00Z ERROR service=api bad | pipe `tick` <b>html</b>" }], runbooks: [] },
      { now: NOW },
    );
    const output = reportToMarkdown(tricky);
    expect(output).toContain("``2026-12-05T10:00:00Z ERROR service=api bad | pipe `tick` <b>html</b>``");
    expect(output).not.toMatch(/\| [^|`]*<b>/);
  });

  it("exports both formats from the same report with matching file names", () => {
    expect(JSON.parse(serializeReport(report, "json").body)).toEqual(report);
    expect(serializeReport(report, "markdown").body).toBe(markdown);
    expect(reportFileName(report, "markdown")).toBe("traceforge-report-2026-12-05T18-00-00-000Z.md");
  });
});
