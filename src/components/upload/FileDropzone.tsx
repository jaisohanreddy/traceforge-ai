"use client";

import {
  useId,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { Card } from "@/components/ui/Card";
import {
  CheckCircleOutlineIcon,
  LogFileIcon,
  RunbookIcon,
  TrashOutlineIcon,
  UploadCloudIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, formatTimestamp } from "@/lib/format";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";
import type { ArtifactKind, IngestedArtifact } from "@/types/incident";

interface FileDropzoneProps {
  kind: ArtifactKind;
  title: string;
  subtitle: string;
  tone: "blue" | "lavender";
}

const TONE_STYLES = {
  blue: {
    badge:
      "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]",
    dragActive: "border-[#7FAEDB] bg-[var(--pastel-blue-bg)]/60",
    iconBox:
      "border-[var(--pastel-blue-border)] bg-[var(--pastel-blue-bg)] text-[var(--pastel-blue-ink)]",
    tagText: "Telemetry",
  },
  lavender: {
    badge:
      "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]",
    dragActive: "border-[#A597D8] bg-[var(--pastel-lavender-bg)]/60",
    iconBox:
      "border-[var(--pastel-lavender-border)] bg-[var(--pastel-lavender-bg)] text-[var(--pastel-lavender-ink)]",
    tagText: "Runbook",
  },
} as const;

export function FileDropzone({
  kind,
  title,
  subtitle,
  tone,
}: FileDropzoneProps) {
  const inputId = useId();
  const hintId = useId();
  const [isDragging, setIsDragging] = useState(false);
  const [isIngesting, setIsIngesting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>("");

  const { logFiles, runbooks, addArtifacts, removeArtifact, clearArtifacts } =
    useWorkspace();

  const config = INTAKE_CONFIG[kind];
  const formatLabel = `Accepts ${config.acceptedExtensions.join(", ")}`;
  const limitLabel = `Max ${config.maxSizeLabel} per file`;

  const items: IngestedArtifact[] =
    kind === "system-log" ? logFiles : runbooks;
  const styles = TONE_STYLES[tone];
  const HeaderIcon = kind === "system-log" ? LogFileIcon : RunbookIcon;

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setErrors([]);
    setStatusMessage("Validating selected files...");
    setIsIngesting(true);

    try {
      const result = await addArtifacts(kind, fileList);
      if (result.errors.length > 0) {
        setErrors(result.errors);
      }
      if (result.added.length > 0) {
        setStatusMessage(
          `Uploaded ${result.added.length} ${result.added.length === 1 ? "file" : "files"} to ${title}.`,
        );
      } else if (result.errors.length > 0) {
        setStatusMessage(
          `Rejected ${result.errors.length} ${result.errors.length === 1 ? "file" : "files"}.`,
        );
      }
    } finally {
      setIsIngesting(false);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    void handleFiles(event.target.files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    void handleFiles(event.dataTransfer.files);
  }

  return (
    <Card className="flex flex-col p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${styles.iconBox}`}
          >
            <HeaderIcon className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </h3>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-muted)]">
              {subtitle}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium ${styles.badge}`}
        >
          {styles.tagText}
        </span>
      </div>

      {/* Dropzone with Accessible Label-Bound File Input */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        aria-busy={isIngesting}
        className={`mt-5 rounded-xl border border-dashed px-4 py-7 text-center transition-colors duration-150 ${
          isDragging
            ? styles.dragActive
            : "border-[var(--border-strong)] bg-[var(--bg-sidebar)] hover:border-[#B0B0B8] hover:bg-[#F3F3F6]"
        }`}
      >
        <input
          id={inputId}
          type="file"
          multiple
          accept={config.acceptAttribute}
          onChange={handleInputChange}
          aria-describedby={hintId}
          className="peer sr-only"
        />

        <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-white text-[var(--text-secondary)] shadow-[0_1px_2px_rgba(29,29,31,0.03)]">
          <UploadCloudIcon className="h-4 w-4" />
        </div>

        <p className="mt-3 text-xs font-medium text-[var(--text-primary)]">
          {isIngesting ? (
            "Validating and reading files..."
          ) : (
            <>
              Drag and drop files here, or{" "}
              <label
                htmlFor={inputId}
                className="inline-block cursor-pointer rounded-sm font-semibold text-[var(--text-primary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:decoration-[var(--text-primary)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--focus-ring)]"
              >
                browse files
                <span className="sr-only"> for {title}</span>
              </label>
            </>
          )}
        </p>

        <p id={hintId} className="mt-1.5 text-[11px] text-[var(--text-muted)]">
          {formatLabel} · {limitLabel}
        </p>
      </div>

      {/* Screen-reader status updates */}
      <div aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      {/* Validation & Rejection Errors */}
      {errors.length > 0 && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-[var(--pastel-peach-border)] bg-[var(--pastel-peach-bg)] px-3.5 py-2.5 text-xs text-[var(--pastel-peach-ink)]"
        >
          <ul className="space-y-1">
            {errors.map((err, index) => (
              <li key={`${index}-${err}`}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Staged Artifacts List */}
      <div className="mt-5 border-t border-[var(--border-hairline)] pt-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[var(--text-secondary)]">
            Staged files ({items.length})
          </span>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearArtifacts(kind);
                setErrors([]);
                setStatusMessage(`Cleared all files from ${title}.`);
              }}
              className="text-xs font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              Clear all
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="mt-2.5 text-xs text-[var(--text-muted)]">
            No {kind === "system-log" ? "log files" : "Markdown runbooks"} staged
            yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-hairline)] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-sidebar)]">
            {items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-3 px-3 py-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-mono text-xs font-medium text-[var(--text-primary)]">
                      {item.name}
                    </span>
                    <span className="shrink-0 rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-muted)] ring-1 ring-[var(--border-hairline)]">
                      {item.extension}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--pastel-sage-border)] bg-[var(--pastel-sage-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--pastel-sage-ink)]">
                      <CheckCircleOutlineIcon className="h-3 w-3" />
                      <span>
                        {item.status === "ready" ? "Ready" : item.status}
                      </span>
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                    {formatBytes(item.sizeBytes)} ·{" "}
                    {item.lineCount.toLocaleString()}{" "}
                    {item.lineCount === 1 ? "line" : "lines"} ·{" "}
                    {formatTimestamp(item.uploadedAt)}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    removeArtifact(kind, item.id);
                    setStatusMessage(`Removed ${item.name}.`);
                  }}
                  aria-label={`Remove ${item.name}`}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-white hover:text-[var(--text-primary)]"
                >
                  <TrashOutlineIcon className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
