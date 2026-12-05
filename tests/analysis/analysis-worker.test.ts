import { afterEach, describe, expect, it, vi } from "vitest";
import type { AnalysisRequest } from "@/lib/analysis/analysis.worker";
import { analyzeWorkspace, type AnalysisInput } from "@/lib/analysis/incident-engine";

/** Loads the real worker module against a stand-in for the worker global scope. */
async function loadWorker() {
  const scope = { onmessage: null as ((message: MessageEvent<AnalysisRequest>) => void) | null, postMessage: vi.fn() };
  vi.stubGlobal("self", scope);
  vi.resetModules();
  await import("@/lib/analysis/analysis.worker");
  return scope;
}

afterEach(() => vi.unstubAllGlobals());

const input: AnalysisInput = {
  logs: [{ name: "app.log", content: "2026-12-05T10:00:00Z ERROR service=api Database connection timeout" }],
  runbooks: [],
};
const nowIso = "2026-12-05T12:00:00.000Z";

describe("analysis worker", () => {
  it("reports every stage for the request id, then the validated report", async () => {
    const scope = await loadWorker();
    scope.onmessage!(new MessageEvent<AnalysisRequest>("message", { data: { id: 7, input, nowIso } }));

    const messages = scope.postMessage.mock.calls.map(([message]) => message);
    const final = messages.at(-1);
    expect(final).toEqual({ id: 7, ok: true, report: analyzeWorkspace(input, { now: new Date(nowIso) }) });
    const progress = messages.slice(0, -1);
    expect(progress.every((message) => message.id === 7 && "progress" in message)).toBe(true);
    expect(progress.filter((message) => message.progress.status === "done").map((message) => message.progress.stage)).toEqual([
      "validate", "parse", "detect", "correlate", "match", "report",
    ]);
  });

  it("answers with the engine's error instead of throwing", async () => {
    const scope = await loadWorker();
    const duplicate = { logs: [input.logs[0]!, input.logs[0]!], runbooks: [] };
    scope.onmessage!(new MessageEvent<AnalysisRequest>("message", { data: { id: 3, input: duplicate, nowIso } }));
    expect(scope.postMessage.mock.calls.at(-1)![0]).toEqual({ id: 3, ok: false, error: 'Duplicate input file name "app.log": citations would be ambiguous.' });
  });
});
