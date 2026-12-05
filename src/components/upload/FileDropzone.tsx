"use client";

import { useId, useState, type ChangeEvent, type DragEvent } from "react";
import { Card } from "@/components/ui/Card";
import {
  AlertTriangleIcon,
  CheckCircleOutlineIcon,
  LogFileIcon,
  RunbookIcon,
  SpinnerIcon,
  TrashOutlineIcon,
  UploadCloudIcon,
} from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, pluralize } from "@/lib/format";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";
import type { ArtifactKind } from "@/types/incident";
import { STATUS_TONES } from "@/components/ui/tones";

interface FileDropzoneProps {
  kind: ArtifactKind;
  title: string;
  subtitle: string;
  headingLevel?: "h2" | "h3";
}

export function FileDropzone({ kind, title, subtitle, headingLevel = "h3" }: FileDropzoneProps) {
  const inputId = useId();
  const hintId = useId();
  const [isDragging, setIsDragging] = useState(false);
  const [isIngesting, setIsIngesting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState("");

  const { logFiles, runbooks, addArtifacts, removeArtifact, clearArtifacts } = useWorkspace();
  const config = INTAKE_CONFIG[kind];
  const items = kind === "system-log" ? logFiles : runbooks;
  const HeaderIcon = kind === "system-log" ? LogFileIcon : RunbookIcon;
  const Heading = headingLevel;
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    setErrors([]);
    setStatusMessage(`Validating ${pluralize(files.length, "file")}…`);
    setIsIngesting(true);
    try {
      const result = await addArtifacts(kind, files);
      setErrors(result.errors);
      const parts: string[] = [];
      if (result.added.length > 0) parts.push(`Added ${pluralize(result.added.length, "file")} to ${title}.`);
      if (result.errors.length > 0) parts.push(`Rejected ${pluralize(result.errors.length, "file")}.`);
      setStatusMessage(parts.join(" "));
    } catch {
      setErrors(["The files could not be read. Please try again."]);
      setStatusMessage("Upload failed.");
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
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    void handleFiles(event.dataTransfer.files);
  }

  return (
    <Card className="flex flex-col p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-inset text-accent">
          <HeaderIcon className="h-4 w-4" />
        </span>
        <div>
          <Heading className="text-sm font-semibold text-fg">{title}</Heading>
          <p className="mt-0.5 text-xs leading-relaxed text-fg-2">{subtitle}</p>
        </div>
      </div>

      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        aria-busy={isIngesting}
        className={`mt-5 rounded-xl border border-dashed px-4 py-7 text-center transition-colors has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-accent ${
          isDragging ? "border-accent bg-accent-soft" : "border-line-strong bg-inset hover:bg-hover"
        }`}
      >
        <input
          id={inputId}
          type="file"
          multiple
          accept={config.acceptAttribute}
          onChange={handleInputChange}
          aria-describedby={hintId}
          className="sr-only"
        />
        <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-raised text-fg-2">
          {isIngesting ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : <UploadCloudIcon className="h-4 w-4" />}
        </span>
        <p className="mt-3 text-sm text-fg">
          {isIngesting ? (
            "Validating and reading files…"
          ) : (
            <>
              Drag files here, or{" "}
              <label htmlFor={inputId} className="cursor-pointer font-semibold text-accent underline underline-offset-4 hover:text-fg">
                browse files
                <span className="sr-only"> for {title}</span>
              </label>
            </>
          )}
        </p>
        <p id={hintId} className="mt-1.5 text-xs text-fg-muted">
          {config.acceptedExtensions.join(", ")} · up to {config.maxSizeLabel} each · {config.maxFiles} files /{" "}
          {config.maxTotalLabel} total
        </p>
      </div>

      <div aria-live="polite" className="sr-only">{statusMessage}</div>

      {errors.length > 0 && (
        <div role="alert" className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${STATUS_TONES.danger.chip}`}>
          <p className="flex items-center gap-1.5 font-semibold">
            <AlertTriangleIcon className="h-3.5 w-3.5" />
            {pluralize(errors.length, "file")} not added
          </p>
          <ul className="mt-1.5 space-y-1">
            {errors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}
          </ul>
        </div>
      )}

      <div className="mt-5 border-t border-line pt-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-fg-2">
            Staged ({items.length}) · {formatBytes(totalBytes)}
          </p>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearArtifacts(kind);
                setErrors([]);
                setStatusMessage(`Cleared all files from ${title}.`);
              }}
              className="rounded px-1.5 py-0.5 text-xs font-medium text-fg-2 hover:bg-hover hover:text-fg"
            >
              Clear all
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="mt-2 text-xs text-fg-muted">Nothing staged yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line rounded-lg border border-line bg-inset">
            {items.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <CheckCircleOutlineIcon className={`h-3.5 w-3.5 shrink-0 ${STATUS_TONES.success.text}`} aria-hidden="true" />
                    <span className="truncate font-mono text-xs font-medium text-fg">{item.name}</span>
                  </p>
                  <p className="tabular mt-0.5 pl-5.5 text-[0.6875rem] text-fg-muted">
                    {formatBytes(item.sizeBytes)} · {pluralize(item.lineCount, "line")} · validated
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    removeArtifact(kind, item.id);
                    setStatusMessage(`Removed ${item.name}.`);
                  }}
                  aria-label={`Remove ${item.name}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-fg-muted hover:bg-hover hover:text-fg"
                >
                  <TrashOutlineIcon className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
