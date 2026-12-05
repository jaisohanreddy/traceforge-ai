"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckIcon } from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { AnalyzingStep } from "./AnalyzingStep";
import { ReportView } from "./report/ReportView";
import { ReviewStep } from "./ReviewStep";
import { UploadStep } from "./UploadStep";
import { WelcomeScreen } from "./WelcomeScreen";

export type Step = "welcome" | "logs" | "runbooks" | "review" | "analyzing" | "report";

const SCREEN_TITLES: Record<Step, string> = {
  welcome: "TRACEFORGE AI",
  logs: "Upload system logs",
  runbooks: "Add your runbooks",
  review: "Ready to analyze",
  analyzing: "Analyzing",
  report: "Investigation report",
};

type StepperId = "logs" | "runbooks" | "analyze" | "report";

const STEPPER: readonly { id: StepperId; label: string; screens: readonly Step[] }[] = [
  { id: "logs", label: "Logs", screens: ["logs"] },
  { id: "runbooks", label: "Runbooks", screens: ["runbooks"] },
  { id: "analyze", label: "Analyze", screens: ["review", "analyzing"] },
  { id: "report", label: "Report", screens: ["report"] },
];

/** The id each screen gives its <h1>, which receives focus after navigation. */
export const screenHeadingId = (step: Step) => `${step}-title`;

export function Workflow() {
  const { logFiles, report, analysis } = useWorkspace();
  const [step, setStep] = useState<Step>("welcome");
  const navigated = useRef(false);

  const go = useCallback((next: Step) => {
    navigated.current = true;
    setStep(next);
  }, []);

  useEffect(() => {
    document.title = step === "welcome" ? "TRACEFORGE AI · Incident investigation" : `${SCREEN_TITLES[step]} · TRACEFORGE AI`;
    if (!navigated.current) return;
    // Move focus to the new screen so keyboard and screen-reader users land on
    // its heading, which also announces the change.
    window.scrollTo({ top: 0 });
    document.getElementById(screenHeadingId(step))?.focus({ preventScroll: true });
  }, [step]);

  if (step === "welcome") {
    return (
      <main id="main-content" className="min-h-dvh">
        <WelcomeScreen onStart={() => go("logs")} />
      </main>
    );
  }

  const currentIndex = STEPPER.findIndex((item) => item.screens.includes(step));
  const reachable: Record<StepperId, boolean> = {
    logs: true,
    runbooks: logFiles.length > 0,
    analyze: logFiles.length > 0,
    report: report !== null,
  };
  // The Analyze step opens the progress screen while a run is in flight.
  const target: Record<StepperId, Step> = {
    logs: "logs",
    runbooks: "runbooks",
    analyze: analysis.status === "running" ? "analyzing" : "review",
    report: "report",
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <p className="text-[0.8125rem] font-semibold tracking-[0.14em] text-fg">
            TRACEFORGE<span className="text-fg-muted"> AI</span>
          </p>
          <nav aria-label="Workflow steps">
            <ol className="flex items-center gap-1 sm:gap-2">
              {STEPPER.map((item, index) => {
                const current = index === currentIndex;
                const done = index < currentIndex;
                const enabled = reachable[item.id] && !current;
                const marker = (
                  <span
                    aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[0.6875rem] font-medium tabular transition-colors duration-200 ${
                      current
                        ? "border-accent bg-accent text-accent-ink"
                        : done
                          ? "border-accent/50 bg-accent-soft text-accent"
                          : "border-line-strong/70 text-fg-muted"
                    }`}
                  >
                    {done ? <CheckIcon className="h-3 w-3" strokeWidth={2.25} /> : index + 1}
                  </span>
                );
                const label = (
                  <span className={`sr-only text-[0.8125rem] sm:not-sr-only ${current ? "font-medium text-fg" : "text-fg-2"}`}>{item.label}</span>
                );
                return (
                  <li key={item.id} className="flex items-center gap-1 sm:gap-2">
                    {index > 0 && <span aria-hidden="true" className={`h-px w-3 sm:w-6 ${index <= currentIndex ? "bg-accent/50" : "bg-line"}`} />}
                    {enabled ? (
                      <button
                        type="button"
                        onClick={() => go(target[item.id])}
                        className="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
                      >
                        {marker}
                        {label}
                        {done && <span className="sr-only"> (completed)</span>}
                      </button>
                    ) : (
                      <span className="flex items-center gap-2 px-1.5 py-1" aria-current={current ? "step" : undefined}>
                        {marker}
                        {label}
                        <span className="sr-only">{current ? " (current step)" : " (not available yet)"}</span>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
        </div>
      </header>

      <main id="main-content" className="flex-1">
        <div key={step} className="mx-auto w-full max-w-6xl animate-enter px-4 py-10 sm:px-6 sm:py-14">
          {step === "logs" && (
            <UploadStep kind="system-log" onBack={() => go("welcome")} onContinue={() => go("runbooks")} />
          )}
          {step === "runbooks" && (
            <UploadStep kind="markdown-runbook" onBack={() => go("logs")} onContinue={() => go("review")} />
          )}
          {step === "review" && (
            <ReviewStep
              onEdit={(kind) => go(kind === "system-log" ? "logs" : "runbooks")}
              onAnalyze={() => go("analyzing")}
            />
          )}
          {step === "analyzing" && <AnalyzingStep onComplete={() => go("report")} onBack={() => go("review")} />}
          {step === "report" && <ReportView onNewAnalysis={() => go("logs")} />}
        </div>
      </main>
    </div>
  );
}
