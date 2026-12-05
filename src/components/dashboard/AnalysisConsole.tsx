"use client";

import { useState } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { Card } from "@/components/ui/Card";
import {
  AlertTriangleIcon,
  CheckCircleOutlineIcon,
  DownloadIcon,
  FlaskIcon,
  PlayIcon,
  SpinnerIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { DEMO_SCENARIO } from "@/lib/demo";
import { pluralize } from "@/lib/format";
import { downloadReport } from "@/lib/report-export";

export const RESULTS_HEADING_ID = "analysis-results-heading";

type StageState = "pending" | "running" | "done";

function focusResults() {
  // Defer until the results section has rendered.
  window.requestAnimationFrame(() => {
    document.getElementById(RESULTS_HEADING_ID)?.focus();
  });
}

export function AnalysisConsole() {
  const { logFiles, runbooks, report, analysis, runAnalysis, loadDemoScenario } = useWorkspace();
  const [announcement, setAnnouncement] = useState("");
  const [demoState, setDemoState] = useState<"idle" | "loading" | "error">("idle");
  const [demoError, setDemoError] = useState("");

  const running = analysis.status === "running" || demoState === "loading";
  const canAnalyze = logFiles.length > 0 && !running;

  async function handleAnalyze() {
    setAnnouncement("Analysis started.");
    const result = await runAnalysis();
    if (result) {
      setAnnouncement(
        `Analysis complete: ${pluralize(result.summary.incidents, "incident")} from ${pluralize(result.summary.totalEvents, "event")}.`,
      );
      focusResults();
    }
  }

  async function handleDemo() {
    setDemoState("loading");
    setDemoError("");
    setAnnouncement("Loading demo scenario.");
    try {
      const result = await loadDemoScenario();
      setDemoState("idle");
      if (result.report) {
        setAnnouncement(
          `Demo scenario loaded and analysed: ${pluralize(result.report.summary.incidents, "incident")}.`,
        );
        focusResults();
      } else {
        setAnnouncement("Demo files are already staged.");
      }
    } catch (error) {
      setDemoState("error");
      setDemoError(error instanceof Error ? error.message : "The demo scenario could not be loaded.");
      setAnnouncement("The demo scenario could not be loaded.");
    }
  }

  const engineStatus =
    analysis.status === "running"
      ? { label: "Analysing", tone: "text-accent", icon: <SpinnerIcon className="h-3.5 w-3.5 animate-spin" /> }
      : analysis.status === "error"
        ? { label: "Analysis failed", tone: "text-sev-critical", icon: <AlertTriangleIcon className="h-3.5 w-3.5" /> }
        : report
          ? { label: "Report ready", tone: "text-sev-low", icon: <CheckCircleOutlineIcon className="h-3.5 w-3.5" /> }
          : logFiles.length > 0
            ? { label: "Ready to analyse", tone: "text-fg", icon: <span className="h-2 w-2 rounded-full bg-accent animate-pulse-dot" aria-hidden="true" /> }
            : { label: "Awaiting logs", tone: "text-fg-muted", icon: <span className="h-2 w-2 rounded-full bg-fg-muted" aria-hidden="true" /> };

  const stageState = (done: boolean): StageState =>
    analysis.status === "running" ? "running" : done ? "done" : "pending";

  const matchedIncidents = report?.incidents.filter((incident) => incident.runbookMatches.length > 0).length ?? 0;
  const sectionCount = report?.inputs.runbooks.reduce((sum, item) => sum + item.sections, 0) ?? 0;

  const stages = [
    {
      title: "Parse & normalise",
      detail: report
        ? `${pluralize(report.summary.totalEvents, "event")} from ${pluralize(report.inputs.logs.length, "file")}`
        : `${pluralize(logFiles.length, "log file")} staged`,
      state: stageState(Boolean(report)),
    },
    {
      title: "Detect anomalies",
      detail: report
        ? `${pluralize(report.summary.anomalousEvents, "anomalous event")} · ${pluralize(report.summary.anomalySignals, "signal")}`
        : "Severity, timeout and repetition signals",
      state: stageState(Boolean(report)),
    },
    {
      title: "Correlate in time",
      detail: report
        ? `${pluralize(report.summary.incidents, "incident")} across ${pluralize(report.summary.servicesAffected, "service")}`
        : "5-minute quiet-gap windows across services",
      state: stageState(Boolean(report)),
    },
    {
      title: "Match runbooks",
      detail: report
        ? `${matchedIncidents}/${report.summary.incidents} incidents matched · ${pluralize(sectionCount, "section")} indexed`
        : `${pluralize(runbooks.length, "runbook")} staged`,
      state: stageState(Boolean(report)),
    },
  ];

  return (
    <section aria-labelledby="console-heading">
      <Card className="overflow-hidden">
        <div className="relative flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          {running && (
            <div className="absolute inset-x-0 top-0 h-0.5 overflow-hidden bg-accent-soft" aria-hidden="true">
              <div className="h-full w-1/3 bg-accent animate-progress" />
            </div>
          )}
          <div className="min-w-0">
            <h2 id="console-heading" className="eyebrow">Triage engine</h2>
            <p className={`mt-2 flex items-center gap-2 text-lg font-semibold ${engineStatus.tone}`}>
              {engineStatus.icon}
              {engineStatus.label}
            </p>
            <p className="mt-1 text-sm text-fg-2">
              {pluralize(logFiles.length, "log file")} and {pluralize(runbooks.length, "runbook")} staged ·
              deterministic rules, runs entirely in this browser
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleDemo}
              disabled={running}
              className={buttonStyles.secondary}
              title={DEMO_SCENARIO.description}
            >
              <FlaskIcon className="h-4 w-4" />
              Load demo scenario
            </button>
            {report && (
              <button type="button" onClick={() => downloadReport(report)} className={buttonStyles.secondary}>
                <DownloadIcon className="h-4 w-4" />
                Export JSON report
              </button>
            )}
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={!canAnalyze}
              aria-describedby={logFiles.length === 0 ? "analyze-requirement" : undefined}
              className={buttonStyles.primary}
            >
              {analysis.status === "running" ? (
                <SpinnerIcon className="h-4 w-4 animate-spin" />
              ) : (
                <PlayIcon className="h-4 w-4" />
              )}
              {analysis.status === "running" ? "Analysing…" : report ? "Re-run analysis" : "Run analysis"}
            </button>
          </div>
        </div>

        {logFiles.length === 0 && (
          <p id="analyze-requirement" className="border-t border-line px-5 py-2.5 text-xs text-fg-muted sm:px-6">
            Stage at least one log file below, or load the demo scenario, to run an analysis.
          </p>
        )}

        <ol className="grid grid-cols-1 border-t border-line sm:grid-cols-2 xl:grid-cols-4" aria-label="Pipeline stages">
          {stages.map((stage, index) => (
            <li
              key={stage.title}
              className="flex gap-3 border-line p-4 sm:px-6 [&:not(:last-child)]:border-b sm:[&:nth-child(odd)]:border-r xl:[&:not(:last-child)]:border-b-0 xl:[&:not(:last-child)]:border-r"
            >
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border font-mono text-[0.6875rem] font-semibold ${
                  stage.state === "done"
                    ? "border-sev-low-line bg-sev-low-bg text-sev-low"
                    : stage.state === "running"
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-line-strong text-fg-muted"
                }`}
                aria-hidden="true"
              >
                {stage.state === "done" ? <CheckCircleOutlineIcon className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">
                  {stage.title}
                  <span className="sr-only">
                    {stage.state === "done" ? " (complete)" : stage.state === "running" ? " (in progress)" : " (not run)"}
                  </span>
                </p>
                <p className="tabular mt-0.5 text-xs text-fg-2">{stage.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </Card>

      {analysis.status === "error" && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-sev-critical-line bg-sev-critical-bg px-4 py-3 text-sm text-sev-critical">
          <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          {analysis.message}
        </p>
      )}
      {demoState === "error" && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-sev-critical-line bg-sev-critical-bg px-4 py-3 text-sm text-sev-critical">
          <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />
          {demoError}
        </p>
      )}

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>
    </section>
  );
}
