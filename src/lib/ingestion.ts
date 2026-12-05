import { stripAnsi } from "./ansi";
import { getFileExtension } from "./format";
import {
  createFileCandidateSchema,
  IngestedArtifactSchema,
  PreparedIngestionPayloadSchema,
} from "./schemas/intake";
import type {
  ArtifactKind,
  IngestedArtifact,
  PreparedIngestionPayload,
} from "../types/incident";

export interface IngestionBatchResult {
  added: IngestedArtifact[];
  errors: string[];
}

export type TextReadResult =
  | {
      ok: true;
      content: string;
      lineCount: number;
      characterCount: number;
      contentHash: string;
    }
  | {
      ok: false;
      error: string;
    };

function hasDisallowedControlChars(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    // Allow tab (9), LF (10), CR (13); reject NUL (0) and other C0 control chars (< 32) or DEL (127).
    if (
      (code < 32 && code !== 9 && code !== 10 && code !== 13) ||
      code === 127
    ) {
      return true;
    }
  }
  return false;
}

function fallbackFnv1aHex(bytes: Uint8Array): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (const byte of bytes) {
    hash ^= BigInt(byte);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, "0");
}

async function computeContentHash(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    try {
      const digestInput = new Uint8Array(bytes.byteLength);
      digestInput.set(bytes);
      const digest = await subtle.digest("SHA-256", digestInput);
      return Array.from(new Uint8Array(digest))
        .map((byte) => byte.toString(16).padStart(2, "0"))
        .join("");
    } catch {
      return fallbackFnv1aHex(bytes);
    }
  }
  return fallbackFnv1aHex(bytes);
}

export function countNormalizedLines(normalizedContent: string): number {
  if (!normalizedContent) return 0;
  const withoutTrailingNewline = normalizedContent.endsWith("\n")
    ? normalizedContent.slice(0, -1)
    : normalizedContent;
  if (!withoutTrailingNewline) return 1;
  return withoutTrailingNewline.split("\n").length;
}

export async function readAndValidateTextFile(
  file: File,
): Promise<TextReadResult> {
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return {
      ok: false,
      error: "Unable to read file contents from disk.",
    };
  }

  const bytes = new Uint8Array(buffer);
  if (bytes.byteLength === 0) {
    return {
      ok: false,
      error: "File is empty (0 bytes).",
    };
  }

  for (const byte of bytes) {
    if (byte === 0) {
      return {
        ok: false,
        error: "Binary content detected (NUL bytes are not allowed in text files).",
      };
    }
  }

  let decoded: string;
  try {
    // ANSI colour codes from container/CI output are stripped before the
    // control-character check so that coloured logs are not rejected.
    decoded = stripAnsi(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return {
      ok: false,
      error: "File is not valid UTF-8 text.",
    };
  }

  if (hasDisallowedControlChars(decoded)) {
    return {
      ok: false,
      error: "File contains unsupported binary or control characters.",
    };
  }

  const normalized = decoded
    .replace(/^\uFEFF/, "")
    .replace(/\r\n|\r/g, "\n");

  if (normalized.trim().length === 0) {
    return {
      ok: false,
      error: "File contains only whitespace and no readable content.",
    };
  }

  const contentHash = await computeContentHash(bytes);
  const lineCount = countNormalizedLines(normalized);

  return {
    ok: true,
    content: normalized,
    lineCount,
    characterCount: normalized.length,
    contentHash,
  };
}

function generateArtifactId(): string {
  if (
    typeof globalThis.crypto !== "undefined" &&
    typeof globalThis.crypto.randomUUID === "function"
  ) {
    return globalThis.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function ingestFiles(
  kind: ArtifactKind,
  files: FileList | readonly File[],
  existingArtifacts: readonly IngestedArtifact[],
): Promise<IngestionBatchResult> {
  const candidateFiles = Array.from(files);
  const candidateSchema = createFileCandidateSchema(kind);
  const added: IngestedArtifact[] = [];
  const errors: string[] = [];

  const seenNames = new Set(
    existingArtifacts.map((item) => item.name.trim().toLowerCase()),
  );
  const seenHashes = new Map<string, string>(
    existingArtifacts.map((item) => [
      `${item.sizeBytes}:${item.contentHash}`,
      item.name,
    ]),
  );

  for (const file of candidateFiles) {
    if (!(file instanceof File)) {
      errors.push("Invalid input: expected a File object.");
      continue;
    }

    const parsed = candidateSchema.safeParse({
      name: file.name,
      sizeBytes: file.size,
      mimeType: file.type || "",
    });

    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? "Invalid file.";
      const displayName = file.name.trim() || "(unnamed file)";
      errors.push(`${displayName}: ${message}`);
      continue;
    }

    const normalizedName = parsed.data.name.toLowerCase();
    if (seenNames.has(normalizedName)) {
      errors.push(
        `${parsed.data.name}: Duplicate file skipped — a file with this name is already uploaded.`,
      );
      continue;
    }

    const textResult = await readAndValidateTextFile(file);
    if (!textResult.ok) {
      errors.push(`${parsed.data.name}: ${textResult.error}`);
      continue;
    }

    const contentKey = `${parsed.data.sizeBytes}:${textResult.contentHash}`;
    const existingDuplicateName = seenHashes.get(contentKey);
    if (existingDuplicateName) {
      errors.push(
        `${parsed.data.name}: Duplicate content skipped — matches "${existingDuplicateName}".`,
      );
      continue;
    }

    const artifactCandidate = {
      id: generateArtifactId(),
      kind,
      file,
      name: parsed.data.name,
      sizeBytes: parsed.data.sizeBytes,
      mimeType: parsed.data.mimeType || "text/plain",
      extension: getFileExtension(parsed.data.name),
      content: textResult.content,
      lineCount: textResult.lineCount,
      characterCount: textResult.characterCount,
      contentHash: textResult.contentHash,
      status: "ready" as const,
      uploadedAt: new Date().toISOString(),
    };

    const validated = IngestedArtifactSchema.safeParse(artifactCandidate);
    if (!validated.success) {
      errors.push(`${parsed.data.name}: Failed ingested artifact validation.`);
      continue;
    }

    seenNames.add(normalizedName);
    seenHashes.set(contentKey, validated.data.name);
    added.push(validated.data);
  }

  return { added, errors };
}

export function prepareIngestionPayload(
  logFiles: readonly IngestedArtifact[],
  runbooks: readonly IngestedArtifact[],
): PreparedIngestionPayload {
  const toRecord = (artifact: IngestedArtifact) => ({
    id: artifact.id,
    kind: artifact.kind,
    name: artifact.name,
    extension: artifact.extension,
    sizeBytes: artifact.sizeBytes,
    lineCount: artifact.lineCount,
    characterCount: artifact.characterCount,
    contentHash: artifact.contentHash,
    content: artifact.content,
  });

  return PreparedIngestionPayloadSchema.parse({
    logs: logFiles.map(toRecord),
    runbooks: runbooks.map(toRecord),
    preparedAt: new Date().toISOString(),
  });
}
