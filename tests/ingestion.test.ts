import { test } from "vitest";
import assert from "node:assert/strict";
import {
  ingestFiles,
  prepareIngestionPayload,
} from "../src/lib/ingestion";
import {
  MAX_LOG_SIZE_BYTES,
  MAX_RUNBOOK_SIZE_BYTES,
} from "../src/lib/schemas/intake";

function makeFile(
  content: string | Uint8Array,
  name: string,
  type = "text/plain",
): File {
  const blobPart: BlobPart =
    typeof content === "string"
      ? content
      : new Uint8Array(content);
  return new File([blobPart], name, { type });
}

test("accepts valid .log and .txt files and retains File + normalized content", async () => {
  const logFile = makeFile(
    "2026-12-05T08:00:00Z ERROR auth failed\r\n2026-12-05T08:00:01Z INFO retry\r\n",
    "gateway.log",
  );
  const txtFile = makeFile(
    "line 1\nline 2\nline 3",
    "kernel-trace.txt",
  );

  const result = await ingestFiles("system-log", [logFile, txtFile], []);

  assert.equal(result.errors.length, 0);
  assert.equal(result.added.length, 2);

  const first = result.added[0]!;
  assert.equal(first.name, "gateway.log");
  assert.equal(first.extension, ".log");
  assert.equal(first.status, "ready");
  assert.equal(first.lineCount, 2);
  assert.equal(first.file, logFile);
  assert.equal(
    first.content,
    "2026-12-05T08:00:00Z ERROR auth failed\n2026-12-05T08:00:01Z INFO retry\n",
  );

  const second = result.added[1]!;
  assert.equal(second.name, "kernel-trace.txt");
  assert.equal(second.extension, ".txt");
  assert.equal(second.lineCount, 3);
  assert.equal(second.file, txtFile);
});

test("accepts valid .md runbook files and prepares backend payload", async () => {
  const logFile = makeFile("ERROR db timeout\n", "api.log");
  const mdFile = makeFile(
    "# DB Timeout Runbook\n\n1. Inspect connection pool.\n2. Restart read replica.\n",
    "db-timeout.md",
    "text/markdown",
  );

  const logResult = await ingestFiles("system-log", [logFile], []);
  const runbookResult = await ingestFiles("markdown-runbook", [mdFile], []);

  assert.equal(logResult.errors.length, 0);
  assert.equal(runbookResult.errors.length, 0);
  assert.equal(runbookResult.added.length, 1);
  assert.equal(runbookResult.added[0]?.extension, ".md");
  assert.equal(runbookResult.added[0]?.lineCount, 4);
  assert.equal(runbookResult.added[0]?.file, mdFile);

  const payload = prepareIngestionPayload(logResult.added, runbookResult.added);
  assert.equal(payload.logs.length, 1);
  assert.equal(payload.runbooks.length, 1);
  assert.equal(payload.logs[0]?.name, "api.log");
  assert.equal(payload.runbooks[0]?.content, "# DB Timeout Runbook\n\n1. Inspect connection pool.\n2. Restart read replica.\n");
});

test("rejects invalid extensions, dotfiles, oversized files, and binary/malformed inputs", async () => {
  const badLogExt = makeFile('{"msg":"ok"}', "events.json", "application/json");
  const badRunbookExt = makeFile("# Runbook", "guide.markdown", "text/markdown");
  const dotfileLog = makeFile("hello", ".log");
  const binaryAsLog = makeFile(new Uint8Array([0x41, 0x00, 0x42]), "evil.log");
  const invalidUtf8 = makeFile(new Uint8Array([0xff, 0xfe, 0xfd]), "corrupt.md");
  const binaryMime = makeFile("fake", "photo.log", "image/png");

  const oversizedLog = {
    name: "huge.log",
    size: MAX_LOG_SIZE_BYTES + 1,
    type: "text/plain",
  };
  Object.setPrototypeOf(oversizedLog, File.prototype);

  const oversizedRunbook = {
    name: "huge.md",
    size: MAX_RUNBOOK_SIZE_BYTES + 1,
    type: "text/markdown",
  };
  Object.setPrototypeOf(oversizedRunbook, File.prototype);

  const logRes = await ingestFiles(
    "system-log",
    [badLogExt, dotfileLog, binaryAsLog, binaryMime, oversizedLog as unknown as File],
    [],
  );
  assert.equal(logRes.added.length, 0);
  assert.equal(logRes.errors.length, 5);
  assert.match(logRes.errors[0]!, /Accepted extensions: \.log, \.txt/);
  assert.match(logRes.errors[1]!, /Unsupported file format/);
  assert.match(logRes.errors[2]!, /Binary content detected/);
  assert.match(logRes.errors[3]!, /Binary or non-text MIME/);
  assert.match(logRes.errors[4]!, /exceeds the 10 MB/);

  const mdRes = await ingestFiles(
    "markdown-runbook",
    [badRunbookExt, invalidUtf8, oversizedRunbook as unknown as File],
    [],
  );
  assert.equal(mdRes.added.length, 0);
  assert.equal(mdRes.errors.length, 3);
  assert.match(mdRes.errors[0]!, /Accepted extensions: \.md/);
  assert.match(mdRes.errors[1]!, /not valid UTF-8/);
  assert.match(mdRes.errors[2]!, /exceeds the 5 MB/);
});

test("rejects 0-byte and whitespace-only empty files", async () => {
  const zeroByteLog = makeFile("", "empty.log");
  const whitespaceLog = makeFile("   \r\n\t\n  ", "spaces.txt");
  const bomOnlyMd = makeFile("\uFEFF  \n", "bom.md");

  const logRes = await ingestFiles("system-log", [zeroByteLog, whitespaceLog], []);
  assert.equal(logRes.added.length, 0);
  assert.equal(logRes.errors.length, 2);
  assert.match(logRes.errors[0]!, /0 bytes/);
  assert.match(logRes.errors[1]!, /only whitespace/);

  const mdRes = await ingestFiles("markdown-runbook", [bomOnlyMd], []);
  assert.equal(mdRes.added.length, 0);
  assert.equal(mdRes.errors.length, 1);
  assert.match(mdRes.errors[0]!, /only whitespace/);
});

test("prevents duplicate files by name or content and allows re-upload after removal", async () => {
  const initialFile = makeFile("ERROR timeout\n", "service.log");
  const firstIngest = await ingestFiles("system-log", [initialFile], []);
  assert.equal(firstIngest.added.length, 1);

  let staged = [...firstIngest.added];

  // Duplicate by name (case-insensitive) and duplicate by identical content under new name
  const sameNameDiffCase = makeFile("Different content\n", "SERVICE.LOG");
  const diffNameSameContent = makeFile("ERROR timeout\n", "service-copy.log");
  const dupResult = await ingestFiles(
    "system-log",
    [sameNameDiffCase, diffNameSameContent],
    staged,
  );

  assert.equal(dupResult.added.length, 0);
  assert.equal(dupResult.errors.length, 2);
  assert.match(dupResult.errors[0]!, /Duplicate file skipped/);
  assert.match(dupResult.errors[1]!, /Duplicate content skipped/);

  // Remove uploaded file from state
  const removedId = staged[0]!.id;
  staged = staged.filter((item) => item.id !== removedId);
  assert.equal(staged.length, 0);

  // Re-adding after removal succeeds
  const reupload = await ingestFiles("system-log", [initialFile], staged);
  assert.equal(reupload.errors.length, 0);
  assert.equal(reupload.added.length, 1);
  assert.equal(reupload.added[0]?.name, "service.log");
});

test("C13: accepts logs containing ANSI colour codes and stores them stripped", async () => {
  const coloured = makeFile(
    "\u001b[31m2026-12-05T10:00:00Z ERROR\u001b[0m service=api boom\n\u001b[32mINFO ok\u001b[0m\n",
    "container.log",
  );
  const result = await ingestFiles("system-log", [coloured], []);

  assert.equal(result.errors.length, 0);
  assert.equal(result.added[0]?.content, "2026-12-05T10:00:00Z ERROR service=api boom\nINFO ok\n");
});

test("still rejects other control characters after ANSI stripping", async () => {
  const withBell = makeFile("ERROR boom \u0007 bell\n", "bell.log");
  const result = await ingestFiles("system-log", [withBell], []);

  assert.equal(result.added.length, 0);
  assert.match(result.errors[0]!, /control characters/);
});
