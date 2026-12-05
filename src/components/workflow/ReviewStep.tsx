"use client";

import { buttonStyles } from "@/components/ui/button-styles";
import { ArrowRightIcon, LogFileIcon, RunbookIcon } from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, pluralize } from "@/lib/format";
import type { ArtifactKind, IngestedArtifact } from "@/types/incident";

const SHOWN_NAMES = 4;

function InputRow({
  kind,
  items,
  onEdit,
}: {
  kind: ArtifactKind;
  items: readonly IngestedArtifact[];
  onEdit: () => void;
}) {
  const isLogs = kind === "system-log";
  const Icon = isLogs ? LogFileIcon : RunbookIcon;
  const bytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
  const label = isLogs ? "System logs" : "Runbooks";

  return (
    <li className="flex items-start gap-4 px-5 py-4">
      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-fg-muted" />
      <div className="min-w-0 flex-1">
        <h2 className="text-sm font-medium text-fg">{label}</h2>
        <div className="mt-0.5 text-sm text-fg-2">
          {items.length === 0 ? (
            isLogs ? "None yet: add at least one log file." : "None. Incidents will be detected, but no actions can be recommended."
          ) : (
            <>
              <span className="tabular">
                {pluralize(items.length, isLogs ? "file" : "runbook")} · {formatBytes(bytes)}
              </span>
              <span className="mt-1.5 flex flex-wrap gap-1.5">
                {items.slice(0, SHOWN_NAMES).map((item) => (
                  <span key={item.id} className="max-w-full truncate rounded border border-line bg-inset px-1.5 py-0.5 font-mono text-xs text-fg-2">
                    {item.name}
                  </span>
                ))}
                {items.length > SHOWN_NAMES && <span className="px-1 text-xs text-fg-muted">+{items.length - SHOWN_NAMES} more</span>}
              </span>
            </>
          )}
        </div>
      </div>
      <button type="button" onClick={onEdit} className={`${buttonStyles.ghost} -my-1 shrink-0`}>
        {items.length === 0 ? "Add" : "Edit"}
        <span className="sr-only"> {label.toLowerCase()}</span>
      </button>
    </li>
  );
}

export function ReviewStep({
  onEdit,
  onAnalyze,
}: {
  onEdit: (kind: ArtifactKind) => void;
  onAnalyze: () => void;
}) {
  const { logFiles, runbooks, analysis, runAnalysis } = useWorkspace();
  const running = analysis.status === "running";

  function analyze() {
    if (logFiles.length === 0 || running) return;
    void runAnalysis();
    onAnalyze();
  }

  return (
    <section aria-labelledby="review-title" className="mx-auto max-w-2xl">
      <p className="eyebrow">Step 3 of 4</p>
      <h1 id="review-title" tabIndex={-1} className="mt-2 text-3xl font-semibold tracking-[-0.015em] text-fg outline-none">
        Ready to analyze
      </h1>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-fg-2">Check your files, then start the analysis.</p>

      <ul className="panel mt-8 divide-y divide-line" aria-label="Selected files">
        <InputRow kind="system-log" items={logFiles} onEdit={() => onEdit("system-log")} />
        <InputRow kind="markdown-runbook" items={runbooks} onEdit={() => onEdit("markdown-runbook")} />
      </ul>

      <div className="mt-10 flex flex-col items-center gap-3">
        <button type="button" onClick={analyze} disabled={logFiles.length === 0 || running} className={`${buttonStyles.primaryLarge} group min-w-48`}>
          Analyze
          <ArrowRightIcon className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
        </button>
        <p className="text-xs text-fg-muted">Rule-based analysis runs in this browser. Nothing is uploaded.</p>
      </div>
    </section>
  );
}
