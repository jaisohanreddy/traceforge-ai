"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { AiInvestigation } from "@/lib/ai/schema";
import { runAnalysis as runAnalysisInWorker } from "@/lib/analysis/run-analysis";
import type { AnalysisProgressEvent, AnalysisStageId } from "@/lib/analysis/stages";
import { fetchDemoFiles } from "@/lib/demo";
import { ingestFiles, type IngestionBatchResult } from "@/lib/ingestion";
import type {
  ArtifactKind,
  Incident,
  IncidentReport,
  IngestedArtifact,
} from "@/types/incident";

/** Progress assembled only from events the engine actually reported. */
export interface StageProgress {
  completed: Partial<Record<AnalysisStageId, { elapsedMs: number; detail?: string }>>;
  running: { stage: AnalysisStageId; fraction?: number; detail?: string } | null;
}

export type AnalysisState =
  | { status: "idle" }
  | { status: "running"; progress: StageProgress }
  /** `progress` holds the stages reported before the failure, when any ran. */
  | { status: "error"; message: string; progress?: StageProgress };

export interface DemoLoadResult {
  added: number;
  errors: string[];
}

interface WorkspaceContextValue {
  logFiles: IngestedArtifact[];
  runbooks: IngestedArtifact[];
  /** The single source of truth for analysis output; null until analysed. */
  report: IncidentReport | null;
  incidents: Incident[];
  analysis: AnalysisState;
  /** Progress of the most recent successful run, kept so the UI can show real timings. */
  lastProgress: StageProgress | null;
  addArtifacts: (kind: ArtifactKind, files: FileList | readonly File[]) => Promise<IngestionBatchResult>;
  /** Validates `file` first; the old file is only replaced if the new one is accepted. */
  replaceArtifact: (kind: ArtifactKind, id: string, file: File) => Promise<IngestionBatchResult>;
  removeArtifact: (kind: ArtifactKind, id: string) => void;
  clearArtifacts: (kind: ArtifactKind) => void;
  /** Removes every file and the report, to start a new analysis. */
  resetWorkspace: () => void;
  /** Starts analysis; a second call while one is running returns the same run. */
  runAnalysis: () => Promise<IncidentReport | null>;
  /** Stops waiting for the current run; its result will be discarded. */
  cancelAnalysis: () => void;
  /** Stages the bundled demo logs and runbooks through normal validation. */
  loadDemoFiles: () => Promise<DemoLoadResult>;
  /** Lines of an uploaded file (1-based line N is index N-1), for citation previews. */
  getSourceLines: (fileName: string) => readonly string[] | null;
  /**
   * Optional AI-assisted hypotheses per incident id, kept apart from the
   * deterministic report and cleared whenever the report changes.
   */
  aiInvestigations: Readonly<Record<string, AiInvestigation>>;
  saveAiInvestigation: (investigation: AiInvestigation) => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

const EMPTY_PROGRESS: StageProgress = { completed: {}, running: null };

function applyProgress(progress: StageProgress, event: AnalysisProgressEvent): StageProgress {
  if (event.status === "done") {
    return {
      completed: { ...progress.completed, [event.stage]: { elapsedMs: event.elapsedMs, detail: event.detail } },
      running: progress.running?.stage === event.stage ? null : progress.running,
    };
  }
  return { ...progress, running: { stage: event.stage, fraction: event.fraction, detail: event.detail } };
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [logFiles, setLogFiles] = useState<IngestedArtifact[]>([]);
  const [runbooks, setRunbooks] = useState<IngestedArtifact[]>([]);
  const [report, setReport] = useState<IncidentReport | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisState>({ status: "idle" });
  const [lastProgress, setLastProgress] = useState<StageProgress | null>(null);
  const [aiInvestigations, setAiInvestigations] = useState<Readonly<Record<string, AiInvestigation>>>({});

  // Refs hold the authoritative artifact lists so async operations never read
  // stale state; React state mirrors them for rendering.
  const artifactsRef = useRef<Record<ArtifactKind, IngestedArtifact[]>>({
    "system-log": [],
    "markdown-runbook": [],
  });
  // Ingestion for each channel is serialised so concurrent drops cannot race.
  const ingestionQueueRef = useRef<Record<ArtifactKind, Promise<unknown>>>({
    "system-log": Promise.resolve(),
    "markdown-runbook": Promise.resolve(),
  });
  // Incremented whenever inputs change (or a run is cancelled); a running
  // analysis whose inputs changed underneath it is discarded instead of
  // showing a stale report.
  const inputsVersionRef = useRef(0);
  const inFlightRef = useRef<Promise<IncidentReport | null> | null>(null);
  // Aborting stops the worker of a run whose result is no longer wanted.
  const abortRef = useRef<AbortController | null>(null);
  const abortRun = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);
  const runCounterRef = useRef(0);
  const linesCacheRef = useRef(new Map<string, readonly string[]>());

  const commit = useCallback((kind: ArtifactKind, next: IngestedArtifact[]) => {
    artifactsRef.current[kind] = next;
    if (kind === "system-log") setLogFiles(next);
    else setRunbooks(next);
    inputsVersionRef.current += 1;
    abortRun();
    inFlightRef.current = null;
    setReport(null);
    setAiInvestigations({});
    setLastProgress(null);
    setAnalysis({ status: "idle" });
  }, [abortRun]);

  const enqueue = useCallback((kind: ArtifactKind, work: () => Promise<IngestionBatchResult>) => {
    const task = ingestionQueueRef.current[kind].then(work);
    ingestionQueueRef.current[kind] = task.catch(() => undefined);
    return task;
  }, []);

  const addArtifacts = useCallback(
    (kind: ArtifactKind, files: FileList | readonly File[]) => {
      const snapshot = Array.from(files);
      return enqueue(kind, async () => {
        const result = await ingestFiles(kind, snapshot, artifactsRef.current[kind]);
        if (result.added.length > 0) {
          commit(kind, [...artifactsRef.current[kind], ...result.added]);
        }
        return result;
      });
    },
    [commit, enqueue],
  );

  const replaceArtifact = useCallback(
    (kind: ArtifactKind, id: string, file: File) =>
      enqueue(kind, async () => {
        const current = artifactsRef.current[kind];
        // Validate against the other files only, so a newer version of the
        // same file name is accepted as a replacement.
        const result = await ingestFiles(kind, [file], current.filter((item) => item.id !== id));
        const replacement = result.added[0];
        if (replacement && current.some((item) => item.id === id)) {
          linesCacheRef.current.delete(id);
          commit(kind, current.map((item) => (item.id === id ? replacement : item)));
        }
        return result;
      }),
    [commit, enqueue],
  );

  const removeArtifact = useCallback(
    (kind: ArtifactKind, id: string) => {
      linesCacheRef.current.delete(id);
      commit(kind, artifactsRef.current[kind].filter((item) => item.id !== id));
    },
    [commit],
  );

  const clearArtifacts = useCallback(
    (kind: ArtifactKind) => {
      for (const item of artifactsRef.current[kind]) linesCacheRef.current.delete(item.id);
      commit(kind, []);
    },
    [commit],
  );

  const resetWorkspace = useCallback(() => {
    linesCacheRef.current.clear();
    commit("system-log", []);
    commit("markdown-runbook", []);
  }, [commit]);

  const runAnalysis = useCallback((): Promise<IncidentReport | null> => {
    if (inFlightRef.current) return inFlightRef.current;
    const logs = artifactsRef.current["system-log"];
    if (logs.length === 0) return Promise.resolve(null);

    const version = inputsVersionRef.current;
    let progress = EMPTY_PROGRESS;
    setLastProgress(null);
    setAnalysis({ status: "running", progress });

    const runId = (runCounterRef.current += 1);
    const controller = new AbortController();
    abortRef.current = controller;
    const run = (async () => {
      try {
        const result = await runAnalysisInWorker(
          {
            logs: logs.map(({ name, content, contentHash }) => ({ name, content, contentHash })),
            runbooks: artifactsRef.current["markdown-runbook"].map(({ name, content, contentHash }) => ({
              name,
              content,
              contentHash,
            })),
          },
          new Date(),
          (event) => {
            if (version !== inputsVersionRef.current) return;
            progress = applyProgress(progress, event);
            setAnalysis({ status: "running", progress });
          },
          controller.signal,
        );
        if (version !== inputsVersionRef.current) return null;
        setReport(result);
        setAiInvestigations({});
        setLastProgress(progress);
        setAnalysis({ status: "idle" });
        return result;
      } catch (error) {
        if (version === inputsVersionRef.current) {
          setAnalysis({
            status: "error",
            message: error instanceof Error ? error.message : "Analysis failed.",
            progress,
          });
        }
        return null;
      } finally {
        if (runCounterRef.current === runId) inFlightRef.current = null;
        if (abortRef.current === controller) abortRef.current = null;
      }
    })();
    inFlightRef.current = run;
    return run;
  }, []);

  const cancelAnalysis = useCallback(() => {
    if (!inFlightRef.current) return;
    inputsVersionRef.current += 1;
    abortRun();
    inFlightRef.current = null;
    setAnalysis({ status: "idle" });
  }, [abortRun]);

  const loadDemoFiles = useCallback(async (): Promise<DemoLoadResult> => {
    const files = await fetchDemoFiles();
    const errors: string[] = [];
    let added = 0;
    for (const kind of ["system-log", "markdown-runbook"] as const) {
      const batch = files.filter((entry) => entry.kind === kind).map((entry) => entry.file);
      const result = await addArtifacts(kind, batch);
      added += result.added.length;
      errors.push(...result.errors);
    }
    return { added, errors };
  }, [addArtifacts]);

  const getSourceLines = useCallback((fileName: string): readonly string[] | null => {
    const artifact = [...artifactsRef.current["system-log"], ...artifactsRef.current["markdown-runbook"]]
      .find((item) => item.name === fileName);
    if (!artifact) return null;
    let lines = linesCacheRef.current.get(artifact.id);
    if (!lines) {
      lines = artifact.content.split("\n");
      linesCacheRef.current.set(artifact.id, lines);
    }
    return lines;
  }, []);

  const saveAiInvestigation = useCallback((investigation: AiInvestigation) => {
    setAiInvestigations((current) => ({ ...current, [investigation.incidentId]: investigation }));
  }, []);

  const incidents = useMemo(() => report?.incidents ?? [], [report]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      logFiles,
      runbooks,
      report,
      incidents,
      analysis,
      lastProgress,
      addArtifacts,
      replaceArtifact,
      removeArtifact,
      clearArtifacts,
      resetWorkspace,
      runAnalysis,
      cancelAnalysis,
      loadDemoFiles,
      getSourceLines,
      aiInvestigations,
      saveAiInvestigation,
    }),
    [
      logFiles, runbooks, report, incidents, analysis, lastProgress, addArtifacts, replaceArtifact,
      removeArtifact, clearArtifacts, resetWorkspace, runAnalysis, cancelAnalysis, loadDemoFiles, getSourceLines,
      aiInvestigations, saveAiInvestigation,
    ],
  );

  return <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  }
  return ctx;
}
