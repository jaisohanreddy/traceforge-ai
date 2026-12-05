/**
 * The real stages of the analysis pipeline, in execution order. The engine
 * reports each one as it starts and finishes (see `AnalysisOptions.onProgress`),
 * so any progress shown in the UI reflects work that has actually happened.
 */
export const ANALYSIS_STAGES = [
  { id: "validate", label: "Validating input" },
  { id: "parse", label: "Parsing log events" },
  { id: "detect", label: "Detecting anomalies" },
  { id: "correlate", label: "Correlating incidents" },
  { id: "match", label: "Matching runbooks" },
  { id: "report", label: "Preparing the investigation report" },
] as const;

export type AnalysisStageId = (typeof ANALYSIS_STAGES)[number]["id"];

export type AnalysisProgressEvent =
  | {
      stage: AnalysisStageId;
      status: "running";
      /** Fraction of this stage completed so far (0–1), when the stage can measure it. */
      fraction?: number;
      /** Short human-readable detail, e.g. the file being parsed. */
      detail?: string;
    }
  | {
      stage: AnalysisStageId;
      status: "done";
      /** Wall-clock time the stage took, measured where it ran. */
      elapsedMs: number;
      detail?: string;
    };

export type ProgressListener = (event: AnalysisProgressEvent) => void;

/**
 * Overall completion (0–1) derived only from reported events: each finished
 * stage counts fully and the running stage contributes its reported fraction.
 */
export function overallProgress(
  completed: ReadonlySet<AnalysisStageId>,
  running: { stage: AnalysisStageId; fraction?: number } | null,
): number {
  const share = 1 / ANALYSIS_STAGES.length;
  let total = completed.size * share;
  if (running && !completed.has(running.stage)) total += (running.fraction ?? 0) * share;
  return Math.min(1, total);
}
