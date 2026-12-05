import { analyzeWorkspace, type AnalysisInput } from "./incident-engine";

export interface AnalysisRequest {
  id: number;
  input: AnalysisInput;
  nowIso: string;
}

export type AnalysisResponse =
  | { id: number; ok: true; report: ReturnType<typeof analyzeWorkspace> }
  | { id: number; ok: false; error: string };

// Typed minimally: the project compiles against the DOM lib, not "webworker".
const scope = self as unknown as {
  onmessage: ((message: MessageEvent<AnalysisRequest>) => void) | null;
  postMessage: (response: AnalysisResponse) => void;
};

scope.onmessage = (message: MessageEvent<AnalysisRequest>) => {
  const { id, input, nowIso } = message.data;
  let response: AnalysisResponse;
  try {
    response = { id, ok: true, report: analyzeWorkspace(input, { now: new Date(nowIso) }) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : "Analysis failed." };
  }
  scope.postMessage(response);
};
