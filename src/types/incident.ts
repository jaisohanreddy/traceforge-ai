import type { z } from "zod";
import type {
  ArtifactKindSchema,
  ArtifactUploadStatusSchema,
  IngestedArtifactSchema,
} from "../lib/schemas/intake";

export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;
export type ArtifactUploadStatus = z.infer<typeof ArtifactUploadStatusSchema>;
export type IngestedArtifact = z.infer<typeof IngestedArtifactSchema>;

export type {
  ActionKind,
  Evidence,
  Incident,
  IncidentAction,
  IncidentReport,
  IncidentSeverityLevel,
  TimelineEntry,
} from "../lib/analysis/report-schema";
