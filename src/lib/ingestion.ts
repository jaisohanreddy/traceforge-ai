import { stripAnsi } from "./ansi";
import { getFileExtension } from "./format";
import {
  createFileCandidateSchema,
  INTAKE_CONFIG,
  IngestedArtifactSchema,
} from "./schemas/intake";
import type { ArtifactKind, IngestedArtifact } from "../types/incident";

export interface RejectedFile {
  name: string;
  sizeBytes: number;
  /** Why the file was not staged, without the file name. */
  reason: string;
}

export interface IngestionBatchResult {
  added: IngestedArtifact[];
  /** `<name>: <reason>` strings, one per rejected file. */
  errors: string[];
  rejected: RejectedFile[];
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
  const limits = INTAKE_CONFIG[kind];
  let stagedCount = existingArtifacts.length;
  let stagedBytes = existingArtifacts.reduce((sum, item) => sum + item.sizeBytes, 0);
  const added: IngestedArtifact[] = [];
  const errors: string[] = [];
  const rejected: RejectedFile[] = [];
  /** Records a rejection both as a structured entry and as a display string. */
  const reject = (name: string, sizeBytes: number, reason: string, display = `${name}: ${reason}`) => {
    rejected.push({ name, sizeBytes, reason });
    errors.push(display);
  };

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
      reject("(invalid input)", 0, "Invalid input: expected a File object.", "Invalid input: expected a File object.");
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
      reject(displayName, file.size, message);
      continue;
    }

    if (stagedCount >= limits.maxFiles) {
      reject(parsed.data.name, parsed.data.sizeBytes, `File limit reached — at most ${limits.maxFiles} files can be staged in ${limits.label}.`);
      continue;
    }
    if (stagedBytes + parsed.data.sizeBytes > limits.maxTotalBytes) {
      reject(parsed.data.name, parsed.data.sizeBytes, `Adding this file would exceed the ${limits.maxTotalLabel} total for ${limits.label}.`);
      continue;
    }

    const normalizedName = parsed.data.name.toLowerCase();
    if (seenNames.has(normalizedName)) {
      reject(parsed.data.name, parsed.data.sizeBytes, `Duplicate file skipped — a file with this name is already uploaded.`);
      continue;
    }

    const textResult = await readAndValidateTextFile(file);
    if (!textResult.ok) {
      reject(parsed.data.name, parsed.data.sizeBytes, `${textResult.error}`);
      continue;
    }

    const contentKey = `${parsed.data.sizeBytes}:${textResult.contentHash}`;
    const existingDuplicateName = seenHashes.get(contentKey);
    if (existingDuplicateName) {
      reject(parsed.data.name, parsed.data.sizeBytes, `Duplicate content skipped — matches "${existingDuplicateName}".`);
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
      reject(parsed.data.name, parsed.data.sizeBytes, `Failed ingested artifact validation.`);
      continue;
    }

    seenNames.add(normalizedName);
    seenHashes.set(contentKey, validated.data.name);
    stagedCount += 1;
    stagedBytes += validated.data.sizeBytes;
    added.push(validated.data);
  }

  return { added, errors, rejected };
}

