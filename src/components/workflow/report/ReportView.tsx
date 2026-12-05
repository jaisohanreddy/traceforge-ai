"use client";

import { useState } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { DocumentIcon, DownloadIcon, RefreshIcon } from "@/components/ui/Icons";
import { stagger } from "@/components/ui/motion";
import { INCIDENT_SEVERITY_ORDER, INCIDENT_TONES, STATUS_TONES } from "@/components/ui/tones";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatUtcDateTime, formatUtcTime, pluralize } from "@/lib/format";
import { systemHealth } from "@/lib/health";
import { downloadReport, type ReportFormat } from "@/lib/report-export";
import type { Incident } from "@/types/incident";
import { IncidentPanel } from "./IncidentPanel";

function IncidentListItem({ incident, selected, onSelect }: { incident: Incident; selected: boolean; onSelect: () => void }) {
  const tone = INCIDENT_TONES[incident.severity];
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={`w-full rounded-lg border px-4 py-3 text-left transition-colors duration-150 ${
          selected ? "border-line-strong/70 bg-raised" : "border-transparent hover:bg-surface"
        }`}
      >
        <span className={`flex items-center gap-2 text-xs font-medium ${tone.text}`}>
          <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${tone.fill}`} />
          {tone.label}
          <span className="font-mono font-normal text-fg-muted">{incident.id}</span>
        </span>
        <span className="mt-1 block text-sm font-medium text-fg">{incident.title}</span>
        <span className="tabular mt-1 block text-xs text-fg-muted">
          {pluralize(incident.anomalousEventCount, "event")}
          {incident.timed && ` · ${formatUtcTime(incident.firstSeen)}–${formatUtcTime(incident.lastSeen)} UTC`}
        </span>
      </button>
    </li>
  );
}

export function ReportView({ onNewAnalysis }: { onNewAnalysis: () => void }) {
  const { report, runbooks, resetWorkspace, aiInvestigations } = useWorkspace();
  const [selectedId, setSelectedId] = useState(report?.incidents[0]?.id ?? null);
  const [exported, setExported] = useState("");

  if (!report) {
    return (
      <section aria-labelledby="report-title" className="mx-auto max-w-xl text-center">
        <h1 id="report-title" tabIndex={-1} className="text-2xl font-semibold text-fg outline-none">No report yet</h1>
        <p className="mt-2 text-sm text-fg-2">Add log files and run the analysis to see an investigation report.</p>
        <button type="button" onClick={onNewAnalysis} className={`${buttonStyles.primary} mt-6`}>Add log files</button>
      </section>
    );
  }

  const health = systemHealth(report);
  const selected = report.incidents.find((incident) => incident.id === selectedId) ?? report.incidents[0] ?? null;
  const bar = health.worst ? INCIDENT_TONES[health.worst].fill : STATUS_TONES.success.fill;

  function exportAs(format: ReportFormat) {
    if (!report) return;
    downloadReport(report, format, Object.values(aiInvestigations));
    setExported(format === "json" ? "JSON report downloaded." : "Readable report downloaded.");
  }

  function select(id: string) {
    setSelectedId(id);
    // Bring the incident into view and give keyboard users its heading.
    requestAnimationFrame(() => {
      const heading = document.getElementById("incident-title");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: "nearest" });
    });
  }

  return (
    <section aria-labelledby="report-title">
      <header className="reveal flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between" style={stagger(0)}>
        <div>
          <p className="eyebrow">Step 4 of 4</p>
          <h1 id="report-title" tabIndex={-1} className="mt-2 text-3xl font-semibold tracking-[-0.015em] text-fg outline-none">
            Investigation report
          </h1>
          <p className="tabular mt-2 text-sm text-fg-muted">
            {formatUtcDateTime(report.generatedAt)} · {pluralize(report.inputs.logs.length, "log file")} ·{" "}
            {pluralize(report.inputs.runbooks.length, "runbook")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => exportAs("markdown")} className={buttonStyles.secondary}>
            <DocumentIcon className="h-4 w-4" />
            Download report
          </button>
          <button type="button" onClick={() => exportAs("json")} className={buttonStyles.secondary}>
            <DownloadIcon className="h-4 w-4" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={() => {
              resetWorkspace();
              onNewAnalysis();
            }}
            className={buttonStyles.ghost}
          >
            <RefreshIcon className="h-4 w-4" />
            New analysis
          </button>
        </div>
      </header>
      <p role="status" aria-live="polite" className="sr-only">{exported}</p>

      <div className="reveal panel relative mt-8 overflow-hidden px-6 py-5" style={stagger(1)}>
        <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${bar}`} />
        <h2 className="text-xl font-semibold text-fg">{health.headline}</h2>
        <p className="mt-1 text-sm text-fg-2">{health.detail}</p>
        {health.worst && (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Incidents by severity">
            {INCIDENT_SEVERITY_ORDER.filter((level) => health.counts[level] > 0).map((level) => (
              <li key={level} className={`flex items-center gap-1.5 ${INCIDENT_TONES[level].text}`}>
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${INCIDENT_TONES[level].fill}`} />
                {health.counts[level]} {INCIDENT_TONES[level].label.toLowerCase()}
              </li>
            ))}
          </ul>
        )}
      </div>

      {selected ? (
        <div className="mt-10 grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <nav aria-labelledby="incident-list-title" className="reveal lg:sticky lg:top-20 lg:self-start" style={stagger(2)}>
            <h2 id="incident-list-title" className="eyebrow px-1">
              Incidents ({report.incidents.length})
            </h2>
            <ul className="mt-3 space-y-1">
              {report.incidents.map((incident) => (
                <IncidentListItem
                  key={incident.id}
                  incident={incident}
                  selected={incident.id === selected.id}
                  onSelect={() => select(incident.id)}
                />
              ))}
            </ul>
          </nav>
          <IncidentPanel key={selected.id} incident={selected} runbooksProvided={runbooks.length > 0 || report.inputs.runbooks.length > 0} />
        </div>
      ) : (
        <div className="reveal mt-10 max-w-2xl text-sm leading-relaxed text-fg-2" style={stagger(2)}>
          <p>
            The engine looks for critical and error-level lines, timeouts and failure messages that repeat. None were found in
            these logs, and it does not invent incidents.
          </p>
          <p className="mt-2 text-fg-muted">
            Problems that only show up as slow responses or missing traffic need metrics, not logs, to detect.
          </p>
        </div>
      )}

      <p className="mt-16 border-t border-line pt-5 text-xs text-fg-muted">
        {Object.keys(aiInvestigations).length === 0
          ? "Generated by deterministic, rule-based analysis. No AI model was used, and your files were processed only in this browser."
          : "Findings were generated by deterministic, rule-based analysis in this browser. Sections marked AI hypothesis came from Google Gemini, using redacted excerpts you chose to send."}
      </p>
    </section>
  );
}
