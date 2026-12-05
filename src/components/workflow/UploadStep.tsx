"use client";

import { useId, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { buttonStyles } from "@/components/ui/button-styles";
import { ArrowLeftIcon, ArrowRightIcon, FlaskIcon, SpinnerIcon, UploadCloudIcon } from "@/components/ui/Icons";
import { STATUS_TONES } from "@/components/ui/tones";
import { useWorkspace } from "@/context/WorkspaceContext";
import { formatBytes, pluralize } from "@/lib/format";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";
import type { ArtifactKind } from "@/types/incident";
import { PendingFileTile, RejectedFileTile, StagedFileTile } from "./FileTile";

const COPY: Record<ArtifactKind, { heading: string; lead: string; drop: string; noun: string; formats: string }> = {
  "system-log": {
    heading: "Upload system logs",
    lead: "Add the logs from around the time of the problem. Files are read in this browser and never uploaded to a server.",
    drop: "Drop log files here",
    noun: "log file",
    formats: "Plain text, JSON lines, Cloud Logging exports, syslog and web access logs",
  },
  "markdown-runbook": {
    heading: "Add your runbooks",
    lead: "Runbooks connect detected incidents to your team's operational guidance.",
    drop: "Drop Markdown runbooks here",
    noun: "runbook",
    formats: "Markdown with one heading per failure mode works best",
  },
};

interface Pending {
  key: string;
  name: string;
  sizeBytes: number;
}

interface Rejection {
  key: string;
  name: string;
  reason: string;
}

let keySeed = 0;
const nextKey = () => `k${(keySeed += 1)}`;

export function UploadStep({
  kind,
  onBack,
  onContinue,
}: {
  kind: ArtifactKind;
  onBack: () => void;
  onContinue: () => void;
}) {
  const { logFiles, runbooks, addArtifacts, replaceArtifact, removeArtifact, loadDemoFiles } = useWorkspace();
  const items = kind === "system-log" ? logFiles : runbooks;
  const copy = COPY[kind];
  const config = INTAKE_CONFIG[kind];
  const hintId = useId();
  const addInput = useRef<HTMLInputElement>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const replaceTarget = useRef<{ id: string; name: string } | null>(null);

  const [dragging, setDragging] = useState(false);
  const [pending, setPending] = useState<Pending[]>([]);
  const [rejected, setRejected] = useState<Rejection[]>([]);
  const [replacingId, setReplacingId] = useState<string | null>(null);
  const [demo, setDemo] = useState<{ state: "idle" | "loading" | "error"; message?: string }>({ state: "idle" });
  const [status, setStatus] = useState("");

  const busy = pending.length > 0 || replacingId !== null || demo.state === "loading";
  const totalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
  const headingId = kind === "system-log" ? "logs-title" : "runbooks-title";

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    setPending(files.map((file) => ({ key: nextKey(), name: file.name, sizeBytes: file.size })));
    setStatus(`Validating ${pluralize(files.length, "file")}…`);
    try {
      const result = await addArtifacts(kind, files);
      setRejected((previous) => [
        ...result.rejected.map((entry) => ({ key: nextKey(), name: entry.name, reason: entry.reason })),
        ...previous,
      ]);
      const parts = [];
      if (result.added.length > 0) parts.push(`${pluralize(result.added.length, copy.noun)} added.`);
      if (result.rejected.length > 0) parts.push(`${pluralize(result.rejected.length, "file")} not added.`);
      setStatus(parts.join(" "));
    } catch {
      setRejected((previous) => [{ key: nextKey(), name: "Upload", reason: "The files could not be read. Please try again." }, ...previous]);
      setStatus("The files could not be read.");
    } finally {
      setPending([]);
    }
  }

  async function replaceWith(file: File) {
    const target = replaceTarget.current;
    replaceTarget.current = null;
    if (!target) return;
    setReplacingId(target.id);
    setStatus(`Validating ${file.name}…`);
    try {
      const result = await replaceArtifact(kind, target.id, file);
      const failure = result.rejected[0];
      if (failure) {
        setRejected((previous) => [{ key: nextKey(), name: failure.name, reason: `${failure.reason} ${target.name} was kept.` }, ...previous]);
        setStatus(`${file.name} was not accepted; ${target.name} was kept.`);
      } else {
        setStatus(`Replaced ${target.name} with ${file.name}.`);
      }
    } finally {
      setReplacingId(null);
    }
  }

  async function tryDemo() {
    setDemo({ state: "loading" });
    setStatus("Loading demo files…");
    try {
      const result = await loadDemoFiles();
      setDemo({ state: "idle" });
      setStatus(`Demo loaded: ${pluralize(result.added, "file")} validated.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Demo files could not be loaded.";
      setDemo({ state: "error", message });
      setStatus(message);
    }
  }

  function onInput(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    void addFiles(files);
  }

  function onReplaceInput(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void replaceWith(file);
    else replaceTarget.current = null;
  }

  function onDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (!busy) void addFiles(Array.from(event.dataTransfer.files));
  }

  const canContinue = kind === "markdown-runbook" ? !busy : items.length > 0 && !busy;
  const continueLabel = kind === "markdown-runbook" && items.length === 0 ? "Continue without runbooks" : "Continue";

  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-2xl">
      <p className="eyebrow">Step {kind === "system-log" ? 1 : 2} of 4</p>
      <h1 id={headingId} tabIndex={-1} className="mt-2 text-3xl font-semibold tracking-[-0.015em] text-fg outline-none">
        {copy.heading}
      </h1>
      <p className="mt-2 text-[0.9375rem] leading-relaxed text-fg-2">{copy.lead}</p>

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={onDrop}
        aria-busy={busy}
        className={`mt-8 flex flex-col items-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors duration-200 ${
          dragging ? "border-accent bg-accent-soft" : "border-line-strong/50 bg-surface"
        }`}
      >
        <span className={`flex h-11 w-11 items-center justify-center rounded-lg border border-line bg-raised transition-transform duration-200 ${dragging ? "-translate-y-0.5 text-accent" : "text-fg-2"}`}>
          {pending.length > 0 ? <SpinnerIcon className="h-5 w-5 animate-spin" /> : <UploadCloudIcon className="h-5 w-5" />}
        </span>
        <p className="mt-4 text-[0.9375rem] font-medium text-fg">{dragging ? "Release to add" : copy.drop}</p>
        <p className="mt-1 text-sm text-fg-muted">or</p>
        <button type="button" onClick={() => addInput.current?.click()} disabled={busy} className={`${buttonStyles.secondary} mt-3`}>
          Browse files
        </button>
        <p id={hintId} className="mt-5 max-w-sm text-xs leading-relaxed text-fg-muted">
          {copy.formats}. {config.acceptedExtensions.join(", ")}, up to {config.maxSizeLabel} each, {config.maxFiles} files and{" "}
          {config.maxTotalLabel} in total.
        </p>
        <input
          ref={addInput}
          type="file"
          multiple
          accept={config.acceptAttribute}
          onChange={onInput}
          aria-label={kind === "system-log" ? "Choose log files" : "Choose runbook files"}
          aria-describedby={hintId}
          tabIndex={-1}
          className="sr-only"
        />
        <input
          ref={replaceInput}
          type="file"
          accept={config.acceptAttribute}
          onChange={onReplaceInput}
          aria-label="Choose a replacement file"
          tabIndex={-1}
          className="sr-only"
        />
      </div>

      {kind === "system-log" && items.length === 0 && (
        <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-fg-2">
          <span>No logs to hand?</span>
          <button type="button" onClick={tryDemo} disabled={busy} className={buttonStyles.secondary}>
            {demo.state === "loading" ? <SpinnerIcon className="h-4 w-4 animate-spin" /> : <FlaskIcon className="h-4 w-4" />}
            Try with demo files
          </button>
        </div>
      )}
      {demo.state === "error" && (
        <p role="alert" className={`mt-3 text-center text-sm ${STATUS_TONES.danger.text}`}>{demo.message}</p>
      )}

      <div aria-live="polite" role="status" className="sr-only">{status}</div>

      {(items.length > 0 || pending.length > 0 || rejected.length > 0) && (
        <div className="mt-8">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-medium text-fg">
              {items.length > 0 ? `${pluralize(items.length, copy.noun)} ready` : "Files"}
            </h2>
            {items.length > 0 && <p className="tabular text-xs text-fg-muted">{formatBytes(totalBytes)}</p>}
          </div>
          <ul className="mt-3 space-y-2" aria-label={kind === "system-log" ? "Log files" : "Runbooks"}>
            {items.map((item) => (
              <StagedFileTile
                key={item.id}
                item={item}
                busy={replacingId === item.id}
                onReplace={() => {
                  replaceTarget.current = { id: item.id, name: item.name };
                  replaceInput.current?.click();
                }}
                onRemove={() => {
                  removeArtifact(kind, item.id);
                  setStatus(`Removed ${item.name}.`);
                }}
              />
            ))}
            {pending.map((entry) => <PendingFileTile key={entry.key} name={entry.name} sizeBytes={entry.sizeBytes} />)}
            {rejected.map((entry) => (
              <RejectedFileTile
                key={entry.key}
                name={entry.name}
                reason={entry.reason}
                onDismiss={() => setRejected((previous) => previous.filter((item) => item.key !== entry.key))}
              />
            ))}
          </ul>
        </div>
      )}

      {kind === "markdown-runbook" && items.length === 0 && (
        <p className="mt-8 rounded-lg border border-line bg-surface px-4 py-3 text-sm leading-relaxed text-fg-2">
          You can continue without runbooks. Incidents will still be detected and cited, but the report cannot recommend
          actions or link to operational guidance.
        </p>
      )}

      <div className="mt-10 flex items-center justify-between gap-3 border-t border-line pt-6">
        <button type="button" onClick={onBack} className={buttonStyles.ghost}>
          <ArrowLeftIcon className="h-4 w-4" />
          Back
        </button>
        <button type="button" onClick={onContinue} disabled={!canContinue} className={buttonStyles.primary}>
          {continueLabel}
          <ArrowRightIcon className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
}
