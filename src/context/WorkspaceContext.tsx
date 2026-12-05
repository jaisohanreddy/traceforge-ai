
"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ingestFiles,
  prepareIngestionPayload,
  type IngestionBatchResult,
} from "@/lib/ingestion";
import { analyzeWorkspace as runIncidentAnalysis } from "@/lib/analysis/incident-engine";
import type { IncidentReport } from "@/lib/analysis/incident-engine";
import type {
  ArtifactKind,
  IncidentCard,
  IngestedArtifact,
  PreparedIngestionPayload,
} from "@/types/incident";

interface WorkspaceContextValue {
  logFiles: IngestedArtifact[];
  runbooks: IngestedArtifact[];
  incidents: IncidentCard[];
  analysisReport: IncidentReport | null;
  addArtifacts: (
    kind: ArtifactKind,
    files: FileList | readonly File[],
  ) => Promise<IngestionBatchResult>;
  removeArtifact: (kind: ArtifactKind, id: string) => void;
  clearArtifacts: (kind: ArtifactKind) => void;
  prepareBackendPayload: () => PreparedIngestionPayload;
  analyzeWorkspace: () => IncidentReport;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

function mergeUniqueArtifacts(
  existing: readonly IngestedArtifact[],
  incoming: readonly IngestedArtifact[],
): IngestedArtifact[] {
  const seenNames = new Set(
    existing.map((item) => item.name.trim().toLowerCase()),
  );
  const seenContent = new Set(
    existing.map((item) => `${item.sizeBytes}:${item.contentHash}`),
  );

  const accepted: IngestedArtifact[] = [];

  for (const item of incoming) {
    const normalizedName = item.name.trim().toLowerCase();
    const contentKey = `${item.sizeBytes}:${item.contentHash}`;

    if (seenNames.has(normalizedName) || seenContent.has(contentKey)) {
      continue;
    }

    seenNames.add(normalizedName);
    seenContent.add(contentKey);
    accepted.push(item);
  }

  return [...accepted, ...existing];
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [logFiles, setLogFiles] = useState<IngestedArtifact[]>([]);
  const [runbooks, setRunbooks] = useState<IngestedArtifact[]>([]);
  const [incidents, setIncidents] = useState<IncidentCard[]>([]);
  const [analysisReport, setAnalysisReport] =
    useState<IncidentReport | null>(null);

  const logFilesRef = useRef<IngestedArtifact[]>(logFiles);
  const runbooksRef = useRef<IngestedArtifact[]>(runbooks);

  useEffect(() => {
    logFilesRef.current = logFiles;
  }, [logFiles]);

  useEffect(() => {
    runbooksRef.current = runbooks;
  }, [runbooks]);

  const addArtifacts = useCallback(
    async (
      kind: ArtifactKind,
      files: FileList | readonly File[],
    ): Promise<IngestionBatchResult> => {
      const existing =
        kind === "system-log" ? logFilesRef.current : runbooksRef.current;

      const result = await ingestFiles(kind, files, existing);

      if (result.added.length > 0) {
        if (kind === "system-log") {
          setLogFiles((prev) => {
            const next = mergeUniqueArtifacts(prev, result.added);
            logFilesRef.current = next;
            return next;
          });
        } else {
          setRunbooks((prev) => {
            const next = mergeUniqueArtifacts(prev, result.added);
            runbooksRef.current = next;
            return next;
          });
        }

        setIncidents([]);
        setAnalysisReport(null);
      }

      return result;
    },
    [],
  );

  const removeArtifact = useCallback((kind: ArtifactKind, id: string) => {
    if (kind === "system-log") {
      setLogFiles((prev) => {
        const next = prev.filter((item) => item.id !== id);
        logFilesRef.current = next;
        return next;
      });
    } else {
      setRunbooks((prev) => {
        const next = prev.filter((item) => item.id !== id);
        runbooksRef.current = next;
        return next;
      });
    }

    setIncidents([]);
    setAnalysisReport(null);
  }, []);

  const clearArtifacts = useCallback((kind: ArtifactKind) => {
    if (kind === "system-log") {
      logFilesRef.current = [];
      setLogFiles([]);
    } else {
      runbooksRef.current = [];
      setRunbooks([]);
    }

    setIncidents([]);
    setAnalysisReport(null);
  }, []);

  const prepareBackendPayload = useCallback((): PreparedIngestionPayload => {
    return prepareIngestionPayload(
      logFilesRef.current,
      runbooksRef.current,
    );
  }, []);

  const analyzeWorkspace = useCallback((): IncidentReport => {
    const report = runIncidentAnalysis({
      logs: logFilesRef.current.map((file) => ({
        name: file.name,
        content: file.content,
      })),
      runbooks: runbooksRef.current.map((file) => ({
        name: file.name,
        content: file.content,
      })),
    });

    setAnalysisReport(report);

    setIncidents(
      report.incidents.map((incident) => ({
        id: incident.id,
        title: incident.title,
        severity: incident.severity,
        service: incident.service,
        summary: incident.summary,
        matchedRunbook: incident.runbookMatches[0]?.filename,
        status: "open" as const,
        createdAt: report.generatedAt,
      })),
    );

    return report;
  }, []);

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      logFiles,
      runbooks,
      incidents,
      analysisReport,
      addArtifacts,
      removeArtifact,
      clearArtifacts,
      prepareBackendPayload,
      analyzeWorkspace,
    }),
    [
      logFiles,
      runbooks,
      incidents,
      analysisReport,
      addArtifacts,
      removeArtifact,
      clearArtifacts,
      prepareBackendPayload,
      analyzeWorkspace,
    ],
  );

  return (
    <WorkspaceContext.Provider value={value}>
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);

  if (!ctx) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider.");
  }

  return ctx;
}
