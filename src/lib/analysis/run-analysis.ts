import type { AnalysisProgressMessage, AnalysisRequest, AnalysisResponse } from "./analysis.worker";
import { analyzeWorkspace, type AnalysisInput } from "./incident-engine";
import type { IncidentReport } from "./report-schema";
import type { ProgressListener } from "./stages";

let worker: Worker | null = null;
let workerUnavailable = false;
let nextRequestId = 1;

function getWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === "undefined") return null;
  if (!worker) {
    try {
      worker = new Worker(new URL("./analysis.worker.ts", import.meta.url), { type: "module" });
    } catch {
      workerUnavailable = true;
      return null;
    }
  }
  return worker;
}

const cancelled = () => new DOMException("The analysis was cancelled.", "AbortError");

/**
 * Runs the analysis off the main thread in a Web Worker so large logs never
 * freeze the interface. Falls back to running in the current thread when
 * workers are unavailable (tests, older browsers) or fail to start.
 *
 * Aborting `signal` rejects with an `AbortError` and terminates the worker:
 * the engine is synchronous and cannot be interrupted, so this is the only way
 * to stop a cancelled run from delaying the next one, which starts a fresh
 * worker. The inline fallback cannot be interrupted once it has started.
 */
export function runAnalysis(
  input: AnalysisInput,
  now: Date = new Date(),
  onProgress?: ProgressListener,
  signal?: AbortSignal,
): Promise<IncidentReport> {
  if (signal?.aborted) return Promise.reject(cancelled());
  const instance = getWorker();
  if (!instance) {
    return Promise.resolve().then(() => {
      if (signal?.aborted) throw cancelled();
      return analyzeWorkspace(input, { now, onProgress });
    });
  }

  const id = nextRequestId++;
  return new Promise<IncidentReport>((resolve, reject) => {
    const cleanup = () => {
      instance.removeEventListener("message", onMessage);
      instance.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onAbort = () => {
      cleanup();
      instance.terminate();
      if (worker === instance) worker = null;
      reject(cancelled());
    };
    const onMessage = (event: MessageEvent<AnalysisResponse | AnalysisProgressMessage>) => {
      if (event.data.id !== id) return;
      if ("progress" in event.data) {
        onProgress?.(event.data.progress);
        return;
      }
      cleanup();
      if (event.data.ok) resolve(event.data.report);
      else reject(new Error(event.data.error));
    };
    const onError = () => {
      cleanup();
      // The worker script failed to load or crashed: disable it and retry inline.
      instance.terminate();
      if (worker === instance) worker = null;
      workerUnavailable = true;
      try {
        resolve(analyzeWorkspace(input, { now, onProgress }));
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Analysis failed."));
      }
    };
    instance.addEventListener("message", onMessage);
    instance.addEventListener("error", onError);
    signal?.addEventListener("abort", onAbort, { once: true });
    const request: AnalysisRequest = { id, input, nowIso: now.toISOString() };
    instance.postMessage(request);
  });
}
