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

/**
 * Runs the analysis off the main thread in a Web Worker so large logs never
 * freeze the interface. Falls back to running in the current thread when
 * workers are unavailable (tests, older browsers) or fail to start.
 */
export function runAnalysis(
  input: AnalysisInput,
  now: Date = new Date(),
  onProgress?: ProgressListener,
): Promise<IncidentReport> {
  const instance = getWorker();
  if (!instance) {
    return Promise.resolve().then(() => analyzeWorkspace(input, { now, onProgress }));
  }

  const id = nextRequestId++;
  return new Promise<IncidentReport>((resolve, reject) => {
    const cleanup = () => {
      instance.removeEventListener("message", onMessage);
      instance.removeEventListener("error", onError);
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
      worker = null;
      workerUnavailable = true;
      try {
        resolve(analyzeWorkspace(input, { now, onProgress }));
      } catch (error) {
        reject(error instanceof Error ? error : new Error("Analysis failed."));
      }
    };
    instance.addEventListener("message", onMessage);
    instance.addEventListener("error", onError);
    const request: AnalysisRequest = { id, input, nowIso: now.toISOString() };
    instance.postMessage(request);
  });
}
