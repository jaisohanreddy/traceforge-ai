
"use client";

import { useState } from "react";
import { FileDropzone } from "./FileDropzone";
import { useWorkspace } from "@/context/WorkspaceContext";

export function UploadSection() {
  const {
    logFiles,
    runbooks,
    analyzeWorkspace,
    analysisReport,
  } = useWorkspace();

  const [error, setError] = useState("");

  function handleAnalyze() {
    setError("");

    try {
      analyzeWorkspace();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Analysis failed. Please check your uploaded files.",
      );
    }
  }

  return (
    <section aria-labelledby="intake-upload-heading" className="space-y-4">
      <div>
        <h2
          id="intake-upload-heading"
          className="text-sm font-semibold tracking-tight text-[var(--text-primary)]"
        >
          Intake Sources
        </h2>
        <p className="mt-0.5 text-xs text-[var(--text-muted)]">
          Upload raw system telemetry and Markdown remediation runbooks in
          separate channels
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FileDropzone
          kind="system-log"
          title="System Log Files"
          subtitle="Application logs, container stdout, or plain-text event streams."
          tone="blue"
        />

        <FileDropzone
          kind="markdown-runbook"
          title="Markdown Runbooks"
          subtitle="Operational playbooks, rollback procedures, and escalation guides."
          tone="lavender"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-4">
        <div>
          <p className="text-sm font-semibold text-[var(--text-primary)]">
            Ready to investigate?
          </p>
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {logFiles.length} log file(s) and {runbooks.length} runbook(s) staged
          </p>
        </div>

        <button
          type="button"
          onClick={handleAnalyze}
          disabled={logFiles.length === 0}
          className="rounded-lg bg-[var(--text-primary)] px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {analysisReport ? "Run Analysis Again" : "Analyze Incidents"}
        </button>
      </div>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
    </section>
  );
}
