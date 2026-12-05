// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import type { AnalysisProgressEvent } from "@/lib/analysis/stages";
import { DEMO_SCENARIO, fetchDemoFiles } from "@/lib/demo";
import { downloadReport, reportFileName } from "@/lib/report-export";
import { demoFile } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

function stubDemoFetch() {
  const fetchMock = vi.fn(async (url: string) => {
    const name = url.replace("/demo/", "");
    const file = demoFile(name);
    return new Response(await file.text(), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("demo scenario", () => {
  it("fetches every bundled file as a File of the right channel", async () => {
    const fetchMock = stubDemoFetch();
    const files = await fetchDemoFiles();
    expect(fetchMock).toHaveBeenCalledTimes(DEMO_SCENARIO.files.length);
    expect(files.map((entry) => [entry.kind, entry.file.name])).toEqual(
      DEMO_SCENARIO.files.map((entry) => [entry.kind, entry.name]),
    );
  });

  it("reports a clear error when a demo file is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("missing", { status: 404 })));
    await expect(fetchDemoFiles()).rejects.toThrow(/Could not load demo file .* \(HTTP 404\)/);
  });
});

describe("report export", () => {
  const report = analyzeWorkspace(
    { logs: [{ name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api boom" }], runbooks: [] },
    { now: new Date("2026-12-05T12:00:00.000Z") },
  );

  it("names files by generation time without characters unsafe for file systems", () => {
    expect(reportFileName(report)).toBe("traceforge-report-2026-12-05T12-00-00-000Z.json");
  });

  it("downloads the validated report as JSON and revokes the object URL", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn((blob: Blob) => {
      void blob;
      return "blob:report";
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    downloadReport(report);

    expect(click).toHaveBeenCalledOnce();
    const blob = createObjectURL.mock.calls[0]![0];
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text()).schemaVersion).toBe(report.schemaVersion);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
    vi.useRealTimers();
  });
});

describe("runAnalysis worker transport", () => {
  const input = { logs: [{ name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api boom" }], runbooks: [] };

  it("runs inline when Web Workers are unavailable", async () => {
    vi.stubGlobal("Worker", undefined);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(report.summary.incidents).toBe(1);
  });

  it("uses the worker response when the worker succeeds", async () => {
    const posted: unknown[] = [];
    class FakeWorker extends EventTarget {
      postMessage(message: { id: number }) {
        posted.push(message);
        const report = analyzeWorkspace(input, { now: new Date("2026-12-05T12:00:00Z") });
        queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, ok: true, report } })));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", FakeWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(posted).toHaveLength(1);
    expect(report.incidents[0]?.id).toBe("INC-001");
  });

  it("forwards progress messages for its own request only, then resolves", async () => {
    class ProgressWorker extends EventTarget {
      postMessage(message: { id: number }) {
        const report = analyzeWorkspace(input, { now: new Date("2026-12-05T12:00:00Z") });
        queueMicrotask(() => {
          this.dispatchEvent(new MessageEvent("message", { data: { id: message.id + 99, progress: { stage: "parse", status: "running" } } }));
          this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, progress: { stage: "validate", status: "done", elapsedMs: 1 } } }));
          this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, ok: true, report } }));
        });
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", ProgressWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const events: AnalysisProgressEvent[] = [];
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"), (event) => events.push(event));
    expect(events).toEqual([{ stage: "validate", status: "done", elapsedMs: 1 }]);
    expect(report.summary.incidents).toBe(1);
  });

  it("reports real progress when running inline", async () => {
    vi.stubGlobal("Worker", undefined);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const events: AnalysisProgressEvent[] = [];
    await runAnalysis(input, new Date("2026-12-05T12:00:00Z"), (event) => events.push(event));
    expect(events.filter((event) => event.status === "done")).toHaveLength(6);
  });

  it("surfaces analysis errors reported by the worker", async () => {
    class FailingWorker extends EventTarget {
      postMessage(message: { id: number }) {
        queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, ok: false, error: "boom" } })));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", FailingWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    await expect(runAnalysis(input)).rejects.toThrow("boom");
  });

  it("falls back to inline analysis if the worker crashes", async () => {
    const terminate = vi.fn();
    class CrashingWorker extends EventTarget {
      postMessage() {
        queueMicrotask(() => this.dispatchEvent(new Event("error")));
      }
      terminate = terminate;
    }
    vi.stubGlobal("Worker", CrashingWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(terminate).toHaveBeenCalledOnce();
    expect(report.summary.incidents).toBe(1);
  });
});
