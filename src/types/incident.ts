import type { z } from "zod";
import type {
  ArtifactKindSchema,
  ArtifactUploadStatusSchema,
  IncidentCardSchema,
  IncidentSeveritySchema,
  IngestedArtifactSchema,
  PreparedArtifactRecordSchema,
  PreparedIngestionPayloadSchema,
} from "../lib/schemas/intake";

export type IncidentSeverity = z.infer<typeof IncidentSeveritySchema>;
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;
export type ArtifactUploadStatus = z.infer<typeof ArtifactUploadStatusSchema>;
export type IngestedArtifact = z.infer<typeof IngestedArtifactSchema>;
export type PreparedArtifactRecord = z.infer<
  typeof PreparedArtifactRecordSchema
>;
export type PreparedIngestionPayload = z.infer<
  typeof PreparedIngestionPayloadSchema
>;
export type IncidentCard = z.infer<typeof IncidentCardSchema>;
