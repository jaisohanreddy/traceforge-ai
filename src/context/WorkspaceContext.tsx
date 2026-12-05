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
import { runAnalysis as runAnalysisInWorker } from "@/lib/analysis/run-analysis";
import { fetchDemoFiles } from "@/lib/demo";
import { ingestFiles, type IngestionBatchResult } from "@/lib/ingestion";
import type {
  ArtifactKind,
  Incident,
  IncidentReport,
  IngestedArtifact,
} from "@/types/incident";

export type AnalysisState =
  | { status: "idle" }
  | { status: "running" }
  | { status: "error"; message: string };

export interface DemoLoadResult {
  added: number;
  errors: string[];
  report: IncidentReport | null;
}

interface WorkspaceContextValue {
  logFiles: IngestedArtifact[];
  runbooks: IngestedArtifact[];
  /** The single source of truth for analysis output; null until analysed. */
  report: IncidentReport | null;
  incidents: Incident[];
  analysis: AnalysisState;
  addArtifacts: (kind: ArtifactKind, files: FileList | readonly File[]) => Promise<IngestionBatchResult>;
  removeArtifact: (kind: ArtifactKind, id: string) => void;
  clearArtifacts: (kind: ArtifactKind) => void;
  runAnalysis: () => Promise<IncidentReport | null>;
  loadDemoScenario: () => Promise<DemoLoadResult>;
  /** Lines of an uploaded file (1-based line N is index N-1), for citation previews. */
  getSourceLines: (fileName: string) => readonly string[] | null;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [logFiles, setLogFiles] = useState<IngestedArtifact[]>([]);
  const [runbooks, setRunbooks] = useState<IngestedArtifact[]>([]);
  const [report, setReport] = useState<IncidentReport | null>(null);
  const [analysis, setAnalysis] = useState<AnalysisState>({ status: "idle" });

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
  // Incremented whenever inputs change; a running analysis whose inputs
  // changed underneath it is discarded instead of showing a stale report.
  const inputsVersionRef = useRef(0);
  const linesCacheRef = useRef(new Map<string, readonly string[]>());

  const commit = useCallback((kind: ArtifactKind, next: IngestedArtifact[]) => {
    artifactsRef.current[kind] = next;
    if (kind === "system-log") setLogFiles(next);
    else setRunbooks(next);
    inputsVersionRef.current += 1;
    setReport(null);
    setAnalysis({ status: "idle" });
  }, []);

  const addArtifacts = useCallback(
    (kind: ArtifactKind, files: FileList | readonly File[]) => {
      const snapshot = Array.from(files);
      const task = ingestionQueueRef.current[kind].then(async () => {
        const result = await ingestFiles(kind, snapshot, artifactsRef.current[kind]);
        if (result.added.length > 0) {
          commit(kind, [...result.added, ...artifactsRef.current[kind]]);
        }
        return result;
      });
      ingestionQueueRef.current[kind] = task.catch(() => undefined);
      return task;
    },
    [commit],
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

  const runAnalysis = useCallback(async (): Promise<IncidentReport | null> => {
    const logs = artifactsRef.current["system-log"];
    if (logs.length === 0) return null;

    const version = inputsVersionRef.current;
    setAnalysis({ status: "running" });
    try {
      const result = await runAnalysisInWorker({
        logs: logs.map(({ name, content, contentHash }) => ({ name, content, contentHash })),
        runbooks: artifactsRef.current["markdown-runbook"].map(({ name, content, contentHash }) => ({
          name,
          content,
          contentHash,
        })),
      });
      if (version !== inputsVersionRef.current) return null;
      setReport(result);
      setAnalysis({ status: "idle" });
      return result;
    } catch (error) {
      if (version === inputsVersionRef.current) {
        setAnalysis({
          status: "error",
          message: error instanceof Error ? error.message : "Analysis failed.",
        });
      }
      return null;
    }
  }, []);

  const loadDemoScenario = useCallback(async (): Promise<DemoLoadResult> => {
    const files = await fetchDemoFiles();
    const errors: string[] = [];
    let added = 0;
    for (const kind of ["system-log", "markdown-runbook"] as const) {
      const batch = files.filter((entry) => entry.kind === kind).map((entry) => entry.file);
      const result = await addArtifacts(kind, batch);
      added += result.added.length;
      errors.push(...result.errors);
    }
    const analysed = await runAnalysis();
    return { added, errors, report: analysed };
  }, [addArtifacts, runAnalysis]);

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

  const incidents = useMemo(() => report?.incidents ?? [], [report]);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      logFiles,
      runbooks,
      report,
      incidents,
      analysis,
      addArtifacts,
      removeArtifact,
      clearArtifacts,
      runAnalysis,
      loadDemoScenario,
      getSourceLines,
    }),
    [logFiles, runbooks, report, incidents, analysis, addArtifacts, removeArtifact, clearArtifacts, runAnalysis, loadDemoScenario, getSourceLines],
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
