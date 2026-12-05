import { analyzeWorkspace, type AnalysisInput } from "./incident-engine";
import type { AnalysisProgressEvent } from "./stages";

export interface AnalysisRequest {
  id: number;
  input: AnalysisInput;
  nowIso: string;
}

export type AnalysisResponse =
  | { id: number; ok: true; report: ReturnType<typeof analyzeWorkspace> }
  | { id: number; ok: false; error: string };

/** Sent zero or more times before the final response for the same id. */
export interface AnalysisProgressMessage {
  id: number;
  progress: AnalysisProgressEvent;
}

// Typed minimally: the project compiles against the DOM lib, not "webworker".
const scope = self as unknown as {
  onmessage: ((message: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage: (message: AnalysisResponse | AnalysisProgressMessage) => void;
};

scope.onmessage = (message: MessageEvent<AnalysisRequest>) => {
  const { id, input, nowIso } = message.data;
  let response: AnalysisResponse;
  try {
    const report = analyzeWorkspace(input, {
      now: new Date(nowIso),
      onProgress: (progress) => scope.postMessage({ id, progress }),
    });
    response = { id, ok: true, report };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : "Analysis failed." };
  }
  scope.postMessage(response);
};
