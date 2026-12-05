"use client";

import { LogFileIcon, RunbookIcon } from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, formatTimestamp, pluralize } from "@/lib/format";

const MAX_EXCERPT_LINES = 8;
const MAX_EXCERPT_CHARS = 2_000;

function getExcerpt(content: string): { text: string; truncated: boolean } {
  const lines = content.split("\n", MAX_EXCERPT_LINES + 1);
  const joined = lines.slice(0, MAX_EXCERPT_LINES).join("\n");
  return {
    text: joined.slice(0, MAX_EXCERPT_CHARS),
    truncated: lines.length > MAX_EXCERPT_LINES || joined.length > MAX_EXCERPT_CHARS,
  };
}

export function StagedEvidenceView() {
  const { logFiles, runbooks, removeArtifact } = useWorkspace();
  const artifacts = [...logFiles, ...runbooks];
  if (artifacts.length === 0) return null;

  return (
    <section aria-labelledby="manifest-heading" className="space-y-4">
      <div>
        <p className="eyebrow">Evidence manifest</p>
        <h2 id="manifest-heading" className="mt-0.5 text-lg font-semibold text-fg">
          Staged files ({artifacts.length})
        </h2>
        <p className="mt-1 text-sm text-fg-2">Content hashes are recorded in the exported report for traceability.</p>
      </div>
      <ul className="card divide-y divide-line overflow-hidden">
        {artifacts.map((item) => {
          const isLog = item.kind === "system-log";
          const Icon = isLog ? LogFileIcon : RunbookIcon;
          const hashLabel = item.contentHash.length === 64 ? "sha256" : "fnv1a-64";
          const excerpt = getExcerpt(item.content);
          return (
            <li key={item.id} className="p-4 sm:px-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="flex min-w-0 items-start gap-3">
                  <Icon className="mt-0.5 h-4 w-4 shrink-0 text-fg-muted" />
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-medium text-fg">{item.name}</span>
                      <span className="rounded border border-line px-1.5 text-[0.6875rem] text-fg-2">
                        {isLog ? "Log" : "Runbook"}
                      </span>
                    </p>
                    <p className="tabular mt-0.5 flex flex-wrap gap-x-3 font-mono text-[0.6875rem] text-fg-muted">
                      <span>{formatBytes(item.sizeBytes)}</span>
                      <span>{pluralize(item.lineCount, "line")}</span>
                      <span title={item.contentHash}>{hashLabel}:{item.contentHash.slice(0, 12)}</span>
                      <span>added {formatTimestamp(item.uploadedAt)}</span>
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeArtifact(item.kind, item.id)}
                  aria-label={`Remove ${item.name}`}
                  className="self-start rounded-md border border-line px-2.5 py-1 text-xs font-medium text-fg-2 hover:bg-hover hover:text-fg sm:self-center"
                >
                  Remove
                </button>
              </div>
              <details className="group mt-3 rounded-lg border border-line bg-inset">
                <summary className="px-3 py-1.5 text-xs font-medium text-fg-2 select-none hover:text-fg">
                  Preview first lines
                </summary>
                <pre
                  tabIndex={0}
                  aria-label={`First lines of ${item.name}`}
                  className="max-h-64 overflow-auto border-t border-line p-3 font-mono text-xs leading-relaxed text-fg-2"
                >
                  <code>{excerpt.text}</code>
                </pre>
                {excerpt.truncated && (
                  <p className="border-t border-line px-3 py-1.5 text-[0.6875rem] text-fg-muted">
                    Preview truncated to {MAX_EXCERPT_LINES} lines.
                  </p>
                )}
              </details>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
