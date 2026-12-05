"use client";

import { Card } from "@/components/ui/Card";
import {
  CheckCircleOutlineIcon,
  LogFileIcon,
  RunbookIcon,
  TrashOutlineIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, formatTimestamp } from "@/lib/format";

const MAX_EXCERPT_LINES = 6;
const MAX_EXCERPT_CHARS = 2000;

function getExcerpt(
  content: string,
  maxLines = MAX_EXCERPT_LINES,
  maxChars = MAX_EXCERPT_CHARS,
): { text: string; truncated: boolean } {
  const lines = content.split("\n");
  const lineSliced = lines.slice(0, maxLines).join("\n");
  const isLineTruncated = lines.length > maxLines;
  const isCharTruncated = lineSliced.length > maxChars;
  const text = isCharTruncated ? lineSliced.slice(0, maxChars) : lineSliced;

  return {
    text,
    truncated: isLineTruncated || isCharTruncated,
  };
}

export function StagedEvidenceView() {
  const { logFiles, runbooks, removeArtifact } = useWorkspace();
  const artifacts = [...logFiles, ...runbooks].sort((a, b) =>
    b.uploadedAt.localeCompare(a.uploadedAt),
  );

  return (
    <section
      aria-labelledby="staged-evidence-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[0.6875rem] font-medium tracking-[0.06em] text-[var(--text-muted)] uppercase">
            Evidence Manifest
          </p>
          <h2
            id="staged-evidence-heading"
            className="mt-1 text-base font-semibold tracking-tight text-[var(--text-primary)]"
          >
            Staged Evidence Files
          </h2>
        </div>

        <span className="tabular-mono rounded-md border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
          {artifacts.length} {artifacts.length === 1 ? "file" : "files"} retained
        </span>
      </div>

      {artifacts.length === 0 ? (
        <Card className="bg-[var(--bg-sidebar)] px-6 py-7">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div className="space-y-1">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                No evidence files staged yet
              </p>
              <p className="text-pretty-prose max-w-[62ch] text-xs leading-relaxed text-[var(--text-secondary)]">
                Uploaded log files (.log, .txt) and Markdown runbooks (.md)
                will appear here with verified line counts, SHA-256 digests, and
                expandable text excerpts.
              </p>
            </div>
            <span className="tabular-mono shrink-0 rounded-md border border-[var(--border-hairline)] bg-white px-2.5 py-1 text-[0.6875rem] text-[var(--text-muted)]">
              0 staged
            </span>
          </div>
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-[var(--border-hairline)]">
            {artifacts.map((item) => {
              const isLog = item.kind === "system-log";
              const Icon = isLog ? LogFileIcon : RunbookIcon;
              const hashLabel =
                item.contentHash.length === 64 ? "sha256" : "fnv1a";
              const excerpt = getExcerpt(item.content);

              return (
                <li key={item.id} className="p-4 sm:px-6 sm:py-4">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                          isLog
                            ? "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]"
                            : "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular-mono truncate text-sm font-medium text-[var(--text-primary)]">
                            {item.name}
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[0.6875rem] font-medium ${
                              isLog
                                ? "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]"
                                : "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]"
                            }`}
                          >
                            {isLog ? "Telemetry" : "Runbook"}
                          </span>
                          <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] px-1.5 py-0.5 text-[0.6875rem] font-medium text-[var(--pastel-sage-ink)]">
                            <CheckCircleOutlineIcon className="h-3 w-3" />
                            <span>Ready</span>
                          </span>
                        </div>

                        <div className="tabular-mono mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-[var(--text-muted)]">
                          <span>{formatBytes(item.sizeBytes)}</span>
                          <span>
                            {item.lineCount.toLocaleString()}{" "}
                            {item.lineCount === 1 ? "line" : "lines"}
                          </span>
                          <span>
                            {hashLabel}:{item.contentHash.slice(0, 8)}
                          </span>
                          <span>{formatTimestamp(item.uploadedAt)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeArtifact(item.kind, item.id)}
                      aria-label={`Remove ${item.name} from staged evidence`}
                      className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:self-center"
                    >
                      <TrashOutlineIcon className="h-3.5 w-3.5" />
                      <span>Remove</span>
                    </button>
                  </div>

                  {/* Read-only Excerpt Inspection */}
                  <details className="mt-3 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-sidebar)]">
                    <summary className="cursor-pointer px-3 py-2 text-xs font-medium text-[var(--text-secondary)] select-none hover:text-[var(--text-primary)]">
                      Inspect ingested excerpt
                    </summary>
                    <div className="border-t border-[var(--border-hairline)] bg-white p-3">
                      <pre
                        tabIndex={0}
                        aria-label={`Text excerpt of ${item.name}`}
                        className="tabular-mono max-h-64 overflow-auto text-[0.75rem] leading-relaxed text-[var(--text-primary)]"
                      >
                        <code>{excerpt.text}</code>
                      </pre>
                      {excerpt.truncated && (
                        <p className="mt-2 border-t border-[var(--border-hairline)] pt-2 text-[0.6875rem] text-[var(--text-muted)]">
                          Preview truncated (showing up to {MAX_EXCERPT_LINES}{" "}
                          lines / {MAX_EXCERPT_CHARS.toLocaleString()}{" "}
                          characters).
                        </p>
                      )}
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </section>
  );
}
