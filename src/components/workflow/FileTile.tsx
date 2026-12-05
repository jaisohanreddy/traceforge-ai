"use client";

import type { ReactNode } from "react";

import {
  AlertTriangleIcon,
  CheckIcon,
  CloseOutlineIcon,
  LogFileIcon,
  RunbookIcon,
  SpinnerIcon,
  SwapIcon,
  TrashOutlineIcon,
} from "@/components/ui/Icons";
import { buttonStyles } from "@/components/ui/button-styles";
import { STATUS_TONES } from "@/components/ui/tones";
import { formatBytes, pluralize } from "@/lib/format";
import type { IngestedArtifact } from "@/types/incident";

const PREVIEW_LINES = 14;

function TileShell({ children, tone = "default" }: { children: ReactNode; tone?: "default" | "danger" }) {
  return (
    <li
      className={`animate-enter-tile rounded-lg border px-3.5 py-3 ${
        tone === "danger" ? STATUS_TONES.danger.surface : "border-line bg-surface"
      }`}
    >
      {children}
    </li>
  );
}

export function StagedFileTile({
  item,
  busy,
  onReplace,
  onRemove,
}: {
  item: IngestedArtifact;
  /** True while a replacement for this file is being validated. */
  busy: boolean;
  onReplace: () => void;
  onRemove: () => void;
}) {
  const isRunbook = item.kind === "markdown-runbook";
  const Icon = isRunbook ? RunbookIcon : LogFileIcon;
  const lines = isRunbook ? item.content.split("\n") : [];
  const sections = lines.filter((line) => /^#{1,6}\s/.test(line)).length;

  return (
    <TileShell>
      <div className="flex items-center gap-3">
        <Icon className="h-4 w-4 shrink-0 text-fg-muted" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[0.8125rem] text-fg" title={item.name}>{item.name}</p>
          <p className="tabular mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-muted">
            <span>{formatBytes(item.sizeBytes)}</span>
            <span aria-hidden="true">·</span>
            <span>{isRunbook ? pluralize(sections, "section") : pluralize(item.lineCount, "line")}</span>
            <span aria-hidden="true">·</span>
            {busy ? (
              <span className="inline-flex items-center gap-1 text-fg-2">
                <SpinnerIcon className="h-3 w-3 animate-spin" /> Validating replacement…
              </span>
            ) : (
              <span className={`inline-flex items-center gap-1 ${STATUS_TONES.success.text}`}>
                <CheckIcon className="h-3 w-3" strokeWidth={2.25} /> Validated
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 items-center">
          <button type="button" onClick={onReplace} disabled={busy} className={buttonStyles.icon} aria-label={`Replace ${item.name}`} title="Replace">
            <SwapIcon className="h-4 w-4" />
          </button>
          <button type="button" onClick={onRemove} disabled={busy} className={buttonStyles.icon} aria-label={`Remove ${item.name}`} title="Remove">
            <TrashOutlineIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
      {isRunbook && (
        <details className="disclosure group mt-2">
          <summary className="inline-flex items-center gap-1.5 rounded text-xs text-fg-2 hover:text-fg">
            <span aria-hidden="true" className="transition-transform duration-200 group-open:rotate-90">›</span>
            Preview<span className="sr-only"> {item.name}</span>
          </summary>
          <pre
            tabIndex={0}
            aria-label={`First lines of ${item.name}`}
            className="mt-2 max-h-56 overflow-auto rounded-md border border-line bg-inset px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-fg-2"
          >
            {lines.slice(0, PREVIEW_LINES).join("\n")}
            {lines.length > PREVIEW_LINES && `\n… ${lines.length - PREVIEW_LINES} more lines`}
          </pre>
        </details>
      )}
    </TileShell>
  );
}

export function PendingFileTile({ name, sizeBytes }: { name: string; sizeBytes: number }) {
  return (
    <TileShell>
      <div className="flex items-center gap-3">
        <SpinnerIcon className="h-4 w-4 shrink-0 animate-spin text-fg-muted" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[0.8125rem] text-fg-2">{name}</p>
          <p className="tabular mt-0.5 text-xs text-fg-muted">{formatBytes(sizeBytes)} · Reading and validating…</p>
        </div>
      </div>
    </TileShell>
  );
}

export function RejectedFileTile({ name, reason, onDismiss }: { name: string; reason: string; onDismiss: () => void }) {
  return (
    <TileShell tone="danger">
      <div className="flex items-start gap-3">
        <AlertTriangleIcon className={`mt-0.5 h-4 w-4 shrink-0 ${STATUS_TONES.danger.text}`} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-[0.8125rem] text-fg">{name}</p>
          <p className={`mt-0.5 text-xs ${STATUS_TONES.danger.text}`}>Not added: {reason}</p>
        </div>
        <button type="button" onClick={onDismiss} className={buttonStyles.icon} aria-label={`Dismiss message about ${name}`}>
          <CloseOutlineIcon className="h-4 w-4" />
        </button>
      </div>
    </TileShell>
  );
}
