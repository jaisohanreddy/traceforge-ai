import { z } from "zod";

export const LOG_ACCEPTED_EXTENSIONS = [".log", ".txt"] as const;
export const RUNBOOK_ACCEPTED_EXTENSIONS = [".md"] as const;

export const MAX_LOG_SIZE_BYTES = 10 * 1024 * 1024;
export const MAX_RUNBOOK_SIZE_BYTES = 5 * 1024 * 1024;

export const ArtifactKindSchema = z.enum(["system-log", "markdown-runbook"]);
export const ArtifactUploadStatusSchema = z.enum(["ready"]);

export const INTAKE_CONFIG = {
  "system-log": {
    label: "System Log Files",
    acceptedExtensions: LOG_ACCEPTED_EXTENSIONS,
    acceptAttribute: LOG_ACCEPTED_EXTENSIONS.join(","),
    maxSizeBytes: MAX_LOG_SIZE_BYTES,
    maxSizeLabel: "10 MB",
  },
  "markdown-runbook": {
    label: "Markdown Runbooks",
    acceptedExtensions: RUNBOOK_ACCEPTED_EXTENSIONS,
    acceptAttribute: RUNBOOK_ACCEPTED_EXTENSIONS.join(","),
    maxSizeBytes: MAX_RUNBOOK_SIZE_BYTES,
    maxSizeLabel: "5 MB",
  },
} as const;

const DISALLOWED_MIME_PREFIXES = [
  "image/",
  "audio/",
  "video/",
  "font/",
] as const;

const DISALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/gzip",
  "application/x-tar",
  "application/x-msdownload",
  "application/x-executable",
]);

export const IncidentSeveritySchema = z.enum([
  "low",
  "medium",
  "high",
  "critical",
]);

export function hasValidFileName(
  fileName: string,
  allowedExtensions: readonly string[],
): boolean {
  const trimmed = fileName.trim();
  if (!trimmed || trimmed.includes("/") || trimmed.includes("\\")) {
    return false;
  }
  const lastDot = trimmed.lastIndexOf(".");
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  return allowedExtensions.some((ext) => lower.endsWith(ext));
}

export function isSupportedTextMimeType(mimeType: string): boolean {
  const normalized = mimeType.trim().toLowerCase();
  if (!normalized) return true;
  if (DISALLOWED_MIME_PREFIXES.some((prefix) => normalized.startsWith(prefix))) {
    return false;
  }
  return !DISALLOWED_MIME_TYPES.has(normalized);
}

export function createFileCandidateSchema(
  kind: z.infer<typeof ArtifactKindSchema>,
) {
  const config = INTAKE_CONFIG[kind];
  const acceptedText = config.acceptedExtensions.join(", ");

  return z.object({
    name: z
      .string()
      .trim()
      .min(1, "File name cannot be empty.")
      .refine(
        (name) => hasValidFileName(name, config.acceptedExtensions),
        `Unsupported file format. Accepted extensions: ${acceptedText}.`,
      ),
    sizeBytes: z
      .number()
      .int("File size must be an integer number of bytes.")
      .positive("File is empty (0 bytes).")
      .max(
        config.maxSizeBytes,
        `File exceeds the ${config.maxSizeLabel} intake limit.`,
      ),
    mimeType: z
      .string()
      .refine(
        isSupportedTextMimeType,
        "Binary or non-text MIME types are not supported.",
      ),
  });
}

export const LogFileCandidateSchema = createFileCandidateSchema("system-log");
export const RunbookFileCandidateSchema =
  createFileCandidateSchema("markdown-runbook");

const FileInstanceSchema = z.custom<File>(
  (val) => typeof File !== "undefined" && val instanceof File,
  "Expected a valid browser File object.",
);

export const IngestedArtifactSchema = z.object({
  id: z.string().min(1),
  kind: ArtifactKindSchema,
  file: FileInstanceSchema,
  name: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  mimeType: z.string(),
  extension: z.string().min(1),
  content: z.string().min(1),
  lineCount: z.number().int().positive(),
  characterCount: z.number().int().positive(),
  contentHash: z.string().min(1),
  status: ArtifactUploadStatusSchema,
  uploadedAt: z.string().datetime(),
});

export const PreparedArtifactRecordSchema = z.object({
  id: z.string().min(1),
  kind: ArtifactKindSchema,
  name: z.string().min(1),
  extension: z.string().min(1),
  sizeBytes: z.number().int().positive(),
  lineCount: z.number().int().positive(),
  characterCount: z.number().int().positive(),
  contentHash: z.string().min(1),
  content: z.string().min(1),
});

export const PreparedIngestionPayloadSchema = z.object({
  logs: z.array(PreparedArtifactRecordSchema),
  runbooks: z.array(PreparedArtifactRecordSchema),
  preparedAt: z.string().datetime(),
});

/**
 * Contract reserved for the AI Incident Triage Engine phase.
 * No synthetic incidents are generated during foundation initialization.
 */
export const IncidentCardSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  severity: IncidentSeveritySchema,
  service: z.string().min(1),
  summary: z.string().min(1),
  matchedRunbook: z.string().optional(),
  status: z.enum(["open", "investigating", "mitigated"]),
  createdAt: z.string().datetime(),
});
