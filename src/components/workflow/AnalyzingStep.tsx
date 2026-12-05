"use client";

import { useEffect, useRef, useState } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { AlertTriangleIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon, RefreshIcon, SpinnerIcon } from "@/components/ui/Icons";
import { STATUS_TONES } from "@/components/ui/tones";
import { useWorkspace, type StageProgress } from "@/context/WorkspaceContext";
import { ANALYSIS_STAGES, overallProgress, type AnalysisStageId } from "@/lib/analysis/stages";
import { pluralize } from "@/lib/format";

/** Time the finished state stays on screen before the report opens. */
export const REPORT_HANDOFF_MS = 1_100;

function formatMs(ms: number): string {
  return ms < 1 ? "<1 ms" : `${Math.round(ms).toLocaleString("en-US")} ms`;
}

/** Eases the displayed number towards the real value; jumps when motion is reduced. */
function useEasedNumber(target: number): number {
  const [value, setValue] = useState(target);
  const fromRef = useRef(target);
  useEffect(() => {
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const from = fromRef.current;
    if (reduced || typeof requestAnimationFrame === "undefined" || from === target) {
      fromRef.current = target;
      setValue(target);
      return;
    }
    const started = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, (now - started) / 280);
      const next = from + (target - from) * (1 - (1 - t) ** 3);
      fromRef.current = next;
      setValue(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return value;
}

function StageList({ progress, failed }: { progress: StageProgress; failed: boolean }) {
  return (
    <ol className="mt-8 space-y-1" aria-label="Analysis stages">
      {ANALYSIS_STAGES.map((stage) => {
        const done = progress.completed[stage.id];
        const running = !done && progress.running?.stage === stage.id;
        const state = done ? "done" : running ? (failed ? "failed" : "running") : "waiting";
        return (
          <li
            key={stage.id}
            className={`flex items-center gap-3 rounded-md px-3 py-2 transition-colors duration-300 ${running ? "bg-raised" : ""}`}
          >
            <span
              aria-hidden="true"
              className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-300 ${
                state === "done"
                  ? "border-accent/50 bg-accent-soft text-accent"
                  : state === "running"
                    ? "border-accent text-accent"
                    : state === "failed"
                      ? `border-current ${STATUS_TONES.danger.text}`
                      : "border-line-strong/60 text-fg-muted"
              }`}
            >
              {state === "done" && <CheckIcon className="h-3 w-3" strokeWidth={2.25} />}
              {state === "running" && <SpinnerIcon className="h-3 w-3 animate-spin" />}
              {state === "failed" && <AlertTriangleIcon className="h-3 w-3" />}
            </span>
            <span className={`flex-1 text-sm ${state === "waiting" ? "text-fg-muted" : "text-fg"}`}>
              {stage.label}
              <span className="sr-only">
                {state === "done" ? " (complete)" : state === "running" ? " (running)" : state === "failed" ? " (failed)" : " (waiting)"}
              </span>
            </span>
            <span className="tabular truncate text-right text-xs text-fg-muted">
              {done ? (
                <>
                  {done.detail && <span className="text-fg-2">{done.detail}</span>}
                  {done.detail && " · "}
                  {formatMs(done.elapsedMs)}
                </>
              ) : running ? (
                (progress.running?.detail ?? (failed ? "Stopped" : "Running"))
              ) : (
                ""
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

export function AnalyzingStep({ onComplete, onBack }: { onComplete: () => void; onBack: () => void }) {
  const { analysis, report, lastProgress, runAnalysis, cancelAnalysis } = useWorkspace();
  const finished = analysis.status === "idle" && report !== null;
  const failed = analysis.status === "error";
  const shown: StageProgress =
    analysis.status === "running"
      ? analysis.progress
      : analysis.status === "error" && analysis.progress
        ? analysis.progress
        : finished && lastProgress
          ? lastProgress
          : { completed: {}, running: null };

  const completed = new Set(Object.keys(shown.completed) as AnalysisStageId[]);
  const percent = Math.round(overallProgress(completed, shown.running) * 100);
  const eased = Math.round(useEasedNumber(percent));
  // The finished state always reads 100%, never a value still easing upwards.
  const displayed = finished ? 100 : eased;
  const currentLabel = ANALYSIS_STAGES.find((stage) => stage.id === shown.running?.stage)?.label;
  const totalMs = Object.values(shown.completed).reduce((sum, stage) => sum + (stage?.elapsedMs ?? 0), 0);

  // The handoff timer starts once when the run finishes; re-renders (such as
  // the easing counter) must not restart it, so the latest callback is read
  // through a ref instead of being an effect dependency.
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);
  useEffect(() => {
    if (!finished) return;
    const timer = window.setTimeout(() => onCompleteRef.current(), REPORT_HANDOFF_MS);
    return () => window.clearTimeout(timer);
  }, [finished]);

  const title = failed ? "Analysis failed" : finished ? "Analysis complete" : "Analyzing your logs";

  return (
    <section aria-labelledby="analyzing-title" className="mx-auto max-w-xl">
      <p className="eyebrow">Step 3 of 4</p>
      <h1 id="analyzing-title" tabIndex={-1} className="mt-2 text-3xl font-semibold tracking-[-0.015em] text-fg outline-none">
        {title}
      </h1>

      <div className="mt-10 flex items-end justify-between gap-4">
        <p className="tabular text-6xl font-light tracking-tight text-fg" aria-hidden="true">
          {displayed}
          <span className="text-3xl text-fg-muted">%</span>
        </p>
        <p className="pb-2 text-right text-sm text-fg-2">
          {failed
            ? "Stopped"
            : finished
              ? `${pluralize(report.incidents.length, "incident")} found in ${formatMs(totalMs)}`
              : (currentLabel ?? "Starting")}
        </p>
      </div>

      <div
        role="progressbar"
        aria-label="Analysis progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={failed ? "Analysis failed" : finished ? "Complete" : `${percent}%, ${currentLabel ?? "starting"}`}
        className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-raised"
      >
        <div
          className={`relative h-full overflow-hidden rounded-full transition-[width] duration-300 ease-out ${failed ? STATUS_TONES.danger.fill : "bg-accent"}`}
          style={{ width: `${percent}%` }}
        >
          {analysis.status === "running" && <span className="progress-sheen" aria-hidden="true" />}
        </div>
      </div>

      <StageList progress={shown} failed={failed} />

      <div role="status" aria-live="polite" className="sr-only">
        {finished ? `Analysis complete: ${pluralize(report.incidents.length, "incident")} found. Opening the report.` : ""}
      </div>

      {failed && (
        <div role="alert" className={`mt-8 rounded-lg border px-4 py-3 text-sm ${STATUS_TONES.danger.chip}`}>
          {analysis.message}
        </div>
      )}

      <div className="mt-10 flex items-center justify-between gap-3 border-t border-line pt-6">
        {analysis.status === "running" ? (
          <button
            type="button"
            onClick={() => {
              cancelAnalysis();
              onBack();
            }}
            className={buttonStyles.ghost}
          >
            Cancel
          </button>
        ) : (
          <button type="button" onClick={onBack} className={buttonStyles.ghost}>
            <ArrowLeftIcon className="h-4 w-4" />
            Back to files
          </button>
        )}
        {failed && (
          <button type="button" onClick={() => void runAnalysis()} className={buttonStyles.primary}>
            <RefreshIcon className="h-4 w-4" />
            Try again
          </button>
        )}
        {finished && (
          <button type="button" onClick={onComplete} className={buttonStyles.primary}>
            View report
            <ArrowRightIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}
