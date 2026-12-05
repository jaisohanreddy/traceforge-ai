"use client";

import { useWorkspace } from "@/context/WorkspaceContext";

interface SourceExcerptProps {
  fileName: string;
  /** 1-based inclusive range of cited lines. */
  startLine: number;
  endLine?: number;
  /** Extra lines shown before and after the cited range. */
  context?: number;
  maxLines?: number;
  label: string;
}

/**
 * Shows the exact cited lines of an uploaded file, read from the in-browser
 * workspace, so every citation can be verified against its source.
 */
export function SourceExcerpt({
  fileName,
  startLine,
  endLine = startLine,
  context = 3,
  maxLines = 40,
  label,
}: SourceExcerptProps) {
  const { getSourceLines } = useWorkspace();

  return (
    <details className="disclosure group mt-2 rounded-md border border-line bg-inset">
      <summary className="flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-fg-2 select-none hover:text-fg">
        <span className="transition-transform group-open:rotate-90" aria-hidden="true">›</span>
        {label}
      </summary>
      <ExcerptBody
        lines={getSourceLines(fileName)}
        fileName={fileName}
        startLine={startLine}
        endLine={endLine}
        context={context}
        maxLines={maxLines}
      />
    </details>
  );
}

function ExcerptBody({
  lines,
  fileName,
  startLine,
  endLine,
  context,
  maxLines,
}: {
  lines: readonly string[] | null;
  fileName: string;
  startLine: number;
  endLine: number;
  context: number;
  maxLines: number;
}) {
  if (!lines) {
    return (
      <p className="border-t border-line px-3 py-2 text-xs text-fg-muted">
        {fileName} is no longer staged in this workspace, so the source cannot be shown.
      </p>
    );
  }

  const from = Math.max(1, startLine - context);
  const to = Math.min(lines.length, endLine + context, from + maxLines - 1);
  const rows = [];
  for (let number = from; number <= to; number += 1) {
    rows.push({ number, text: lines[number - 1] ?? "", cited: number >= startLine && number <= endLine });
  }

  return (
    <div className="overflow-x-auto border-t border-line" tabIndex={0} aria-label={`Source lines ${from} to ${to} of ${fileName}`}>
      <pre className="min-w-max py-2 font-mono text-[0.75rem] leading-relaxed">
        {rows.map((row) => (
          <div
            key={row.number}
            className={`flex gap-3 px-3 ${row.cited ? "bg-accent-soft text-fg" : "text-fg-muted"}`}
          >
            <span className="tabular w-10 shrink-0 text-right select-none" aria-hidden="true">
              {row.number}
            </span>
            <code>
              {row.cited && <span className="sr-only">Cited line {row.number}: </span>}
              {row.text || " "}
            </code>
          </div>
        ))}
      </pre>
      {to < endLine && (
        <p className="border-t border-line px-3 py-1.5 text-[0.6875rem] text-fg-muted">
          Showing the first {maxLines} lines of the cited range (lines {startLine}–{endLine}).
        </p>
      )}
    </div>
  );
}
