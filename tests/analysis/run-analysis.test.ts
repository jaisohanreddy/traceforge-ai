import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnalysisRequest, AnalysisResponse } from "@/lib/analysis/analysis.worker";
import { analyzeWorkspace, type AnalysisInput } from "@/lib/analysis/incident-engine";
import type { AnalysisProgressEvent } from "@/lib/analysis/stages";

/** Stands in for the browser Worker so the transport can be driven step by step. */
class FakeWorker {
  static instances: FakeWorker[] = [];
  readonly posted: AnalysisRequest[] = [];
  terminated = false;
  private readonly listeners = { message: new Set<EventListener>(), error: new Set<EventListener>() };

  constructor() {
    FakeWorker.instances.push(this);
  }
  addEventListener(type: "message" | "error", listener: EventListener) {
    this.listeners[type].add(listener);
  }
  removeEventListener(type: "message" | "error", listener: EventListener) {
    this.listeners[type].delete(listener);
  }
  postMessage(request: AnalysisRequest) {
    this.posted.push(request);
  }
  terminate() {
    this.terminated = true;
  }
  listenerCount() {
    return this.listeners.message.size + this.listeners.error.size;
  }
  reply(data: AnalysisResponse | { id: number; progress: AnalysisProgressEvent }) {
    for (const listener of [...this.listeners.message]) listener(new MessageEvent("message", { data }));
  }
  crash() {
    for (const listener of [...this.listeners.error]) listener(new Event("error"));
  }
}

const input: AnalysisInput = {
  logs: [{ name: "app.log", content: "2026-12-05T10:00:00Z ERROR service=api Database connection timeout" }],
  runbooks: [],
};
const now = new Date("2026-12-05T12:00:00Z");
const report = analyzeWorkspace(input, { now });

async function load() {
  vi.resetModules();
  return (await import("@/lib/analysis/run-analysis")).runAnalysis;
}

beforeEach(() => {
  FakeWorker.instances = [];
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

describe("runAnalysis (worker transport)", () => {
  it("forwards its own progress, ignores other runs' messages, and resolves with the report", async () => {
    const runAnalysis = await load();
    const progress: AnalysisProgressEvent[] = [];
    const run = runAnalysis(input, now, (event) => progress.push(event));
    const worker = FakeWorker.instances[0]!;
    const { id, nowIso } = worker.posted[0]!;
    expect(nowIso).toBe(now.toISOString());

    worker.reply({ id: id + 1, progress: { stage: "parse", status: "running" } });
    worker.reply({ id, progress: { stage: "validate", status: "done", elapsedMs: 1 } });
    worker.reply({ id, ok: true, report });

    await expect(run).resolves.toBe(report);
    expect(progress).toEqual([{ stage: "validate", status: "done", elapsedMs: 1 }]);
    expect(worker.listenerCount()).toBe(0);
  });

  it("rejects with the engine's message when the analysis fails", async () => {
    const runAnalysis = await load();
    const run = runAnalysis(input, now);
    const worker = FakeWorker.instances[0]!;
    worker.reply({ id: worker.posted[0]!.id, ok: false, error: "Duplicate input file name" });
    await expect(run).rejects.toThrow("Duplicate input file name");
  });

  it("falls back to the main thread when the worker crashes, and stops using workers", async () => {
    const runAnalysis = await load();
    const run = runAnalysis(input, now);
    FakeWorker.instances[0]!.crash();
    await expect(run).resolves.toEqual(report);
    expect(FakeWorker.instances[0]!.terminated).toBe(true);

    await expect(runAnalysis(input, now)).resolves.toEqual(report);
    expect(FakeWorker.instances).toHaveLength(1);
  });

  it("terminates the worker when aborted, and the next run starts a fresh worker", async () => {
    const runAnalysis = await load();
    const controller = new AbortController();
    const run = runAnalysis(input, now, undefined, controller.signal);
    const first = FakeWorker.instances[0]!;

    controller.abort();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(first.terminated).toBe(true);
    expect(first.listenerCount()).toBe(0);

    const next = runAnalysis(input, now);
    const second = FakeWorker.instances[1]!;
    expect(second).not.toBe(first);
    second.reply({ id: second.posted[0]!.id, ok: true, report });
    await expect(next).resolves.toBe(report);
  });

  it("does not start a run whose signal is already aborted", async () => {
    const runAnalysis = await load();
    await expect(runAnalysis(input, now, undefined, AbortSignal.abort())).rejects.toMatchObject({ name: "AbortError" });
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("reports the engine's error when the inline fallback after a crash also fails", async () => {
    const runAnalysis = await load();
    const duplicate = { logs: [input.logs[0]!, input.logs[0]!], runbooks: [] };
    const run = runAnalysis(duplicate, now);
    FakeWorker.instances[0]!.crash();
    await expect(run).rejects.toThrow('Duplicate input file name "app.log"');
  });

  it("runs inline, and keeps doing so, when the worker cannot be constructed", async () => {
    let constructed = 0;
    vi.stubGlobal("Worker", class {
      constructor() {
        constructed += 1;
        throw new Error("blocked by policy");
      }
    });
    const runAnalysis = await load();
    await expect(runAnalysis(input, now)).resolves.toEqual(report);
    await expect(runAnalysis(input, now)).resolves.toEqual(report);
    expect(constructed).toBe(1);
  });

  it("drops an inline run that is cancelled before it starts", async () => {
    vi.stubGlobal("Worker", undefined);
    const runAnalysis = await load();
    const controller = new AbortController();
    const progress = vi.fn();
    const run = runAnalysis(input, now, progress, controller.signal);
    controller.abort();
    await expect(run).rejects.toMatchObject({ name: "AbortError" });
    expect(progress).not.toHaveBeenCalled();
  });

  it("runs inline when workers are unavailable", async () => {
    vi.stubGlobal("Worker", undefined);
    const runAnalysis = await load();
    await expect(runAnalysis(input, now)).resolves.toEqual(report);
  });
});
