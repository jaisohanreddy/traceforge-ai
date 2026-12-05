import { stripAnsi } from "../ansi";
import {
  findTimestampInText,
  parseClfDate,
  parseIsoLike,
  parseSyslogDate,
  parseTimestampValue,
  type ParsedTimestamp,
  type TimestampAssumption,
} from "./timestamps";

/** Log levels, most to least severe. The report schema is built from this list. */
export const LOG_SEVERITIES = ["critical", "error", "warn", "info", "debug", "unknown"] as const;
export type LogSeverity = (typeof LOG_SEVERITIES)[number];

export const LOG_FORMATS = ["cloud-logging", "json", "syslog", "web-access", "text"] as const;
export type LogFormat = (typeof LOG_FORMATS)[number];

/** How the severity of an event was determined, for explainability. */
export type SeveritySource = "field" | "header" | "keyword" | "status-code" | "none";

export interface ParsedEvent {
  /** Stable identifier: `<file>:<line>`. */
  id: string;
  sourceFile: string;
  /** 1-based line on which the entry starts. */
  lineNumber: number;
  epochMs: number | null;
  timestampAssumption: TimestampAssumption | null;
  severity: LogSeverity;
  severitySource: SeveritySource;
  service: string;
  /** Human-readable message (extracted from structured payloads). */
  message: string;
  format: LogFormat;
  /** Number of indented / stack-trace lines folded into this entry. */
  continuationLines: number;
}

/**
 * The one ordering rule for events everywhere in the engine: by time, with
 * events that have no timestamp last, then by file name, then by line.
 */
export function compareEvents(a: ParsedEvent, b: ParsedEvent): number {
  const delta = (a.epochMs ?? Number.MAX_SAFE_INTEGER) - (b.epochMs ?? Number.MAX_SAFE_INTEGER);
  if (delta !== 0) return delta;
  if (a.sourceFile !== b.sourceFile) return a.sourceFile < b.sourceFile ? -1 : 1;
  return a.lineNumber - b.lineNumber;
}

export interface ParseOptions {
  /** Reference instant for formats that omit the year (classic syslog). */
  referenceDate: Date;
}

export const MAX_MESSAGE_CHARS = 1_000;

const SEVERITY_RANK: Readonly<Record<LogSeverity, number>> = {
  unknown: 0, debug: 1, info: 2, warn: 3, error: 4, critical: 5,
};

export function severityRank(severity: LogSeverity): number {
  return SEVERITY_RANK[severity];
}

const LEVEL_WORDS: Readonly<Record<string, LogSeverity>> = {
  emerg: "critical", emergency: "critical", alert: "critical",
  crit: "critical", critical: "critical", fatal: "critical", panic: "critical",
  severe: "error", error: "error", err: "error",
  warn: "warn", warning: "warn",
  notice: "info", info: "info", information: "info", informational: "info",
  debug: "debug", trace: "debug", verbose: "debug", fine: "debug",
  default: "unknown",
};

/** pino / bunyan numeric levels. */
function severityFromNumber(level: number): LogSeverity {
  if (level >= 60) return "critical";
  if (level >= 50) return "error";
  if (level >= 40) return "warn";
  if (level >= 30) return "info";
  if (level >= 10) return "debug";
  return "unknown";
}

function severityFromValue(value: unknown): LogSeverity | null {
  if (typeof value === "number") return severityFromNumber(value);
  if (typeof value !== "string") return null;
  const mapped = LEVEL_WORDS[value.trim().toLowerCase()];
  return mapped ?? null;
}

const KEY_VALUE_LEVEL =
  /\b(?:level|lvl|severity|loglevel|log_level)\s*[=:]\s*"?([A-Za-z]+)/i;
const NEGATED_FAILURE =
  /\b(?:no|zero|0|without|ignoring)\s+(?:errors?|failures?|exceptions?)\b|\b(?:errors?|err|failed|failures?)\s*[=:]\s*(?:nil|null|none|0|false)\b/gi;
const CRITICAL_KEYWORDS =
  /\b(?:panic|fatal error|out of memory|oom[- ]?kill(?:ed|er)?|kernel panic|segmentation fault|segfault)\b/i;
const ERROR_KEYWORDS =
  /\b(?:error|exception|traceback|unhandled|uncaught|failed|failure)\b/i;

/**
 * Determines severity for free-text lines, in order of reliability:
 * 1. an explicit `level=` / `severity=` field;
 * 2. a level token in the line header (UPPERCASE, bracketed, or followed by a
 *    colon) within the first few tokens: so "Sent alert email" is not critical;
 * 3. failure keywords in the message, ignoring negations such as `err=nil`
 *    or "0 errors".
 */
export function detectTextSeverity(line: string): {
  severity: LogSeverity;
  source: SeveritySource;
} {
  const kv = KEY_VALUE_LEVEL.exec(line);
  const kvLevel = kv ? severityFromValue(kv[1]) : null;
  if (kvLevel) return { severity: kvLevel, source: "field" };

  const headerTokens = line.slice(0, 160).split(/[\s|]+/).slice(0, 6);
  for (const token of headerTokens) {
    const cleaned = token.replace(/^[[(<{]+|[\])>}:,.]+$/g, "");
    const level = LEVEL_WORDS[cleaned.toLowerCase()];
    if (!level || level === "unknown") continue;
    const isUpper = cleaned.length > 1 && cleaned === cleaned.toUpperCase();
    const isDelimited = /^[[(<{]/.test(token) || /[:\]>)}]$/.test(token);
    if (isUpper || isDelimited) return { severity: level, source: "header" };
  }

  const withoutNegations = line.replace(NEGATED_FAILURE, " ");
  if (CRITICAL_KEYWORDS.test(withoutNegations)) {
    return { severity: "critical", source: "keyword" };
  }
  if (ERROR_KEYWORDS.test(withoutNegations)) {
    return { severity: "error", source: "keyword" };
  }
  return { severity: "unknown", source: "none" };
}

const SERVICE_FIELD =
  /\b(?:service|svc|service_name|component|app|application|pod|container)\s*[=:]\s*["']?([A-Za-z0-9][A-Za-z0-9_.\-/]*)/i;

function fileStem(filename: string): string {
  return filename.replace(/\.[^.]+$/, "") || "unknown-service";
}

function truncate(text: string, max = MAX_MESSAGE_CHARS): string {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function getPath(record: unknown, path: readonly string[]): unknown {
  let current: unknown = record;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function firstString(record: unknown, paths: readonly (readonly string[])[]): string | null {
  for (const path of paths) {
    const value = getPath(record, path);
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return null;
}

function isCloudLoggingEntry(record: Record<string, unknown>): boolean {
  return (
    typeof record.logName === "string" ||
    typeof record.insertId === "string" ||
    (typeof record.resource === "object" &&
      record.resource !== null &&
      typeof (record.resource as Record<string, unknown>).type === "string")
  );
}

const CLOUD_SERVICE_PATHS = [
  ["resource", "labels", "service_name"],
  ["resource", "labels", "function_name"],
  ["resource", "labels", "container_name"],
  ["resource", "labels", "module_id"],
  ["resource", "labels", "job_name"],
  ["labels", "k8s-pod/app"],
  ["labels", "service"],
  ["jsonPayload", "service"],
  ["jsonPayload", "serviceContext", "service"],
] as const;

const GENERIC_SERVICE_PATHS = [
  ["service"],
  ["service", "name"],
  ["serviceName"],
  ["service_name"],
  ["app"],
  ["application"],
  ["component"],
  ["logger"],
  ["name"],
] as const;

const MESSAGE_PATHS = [
  ["textPayload"],
  ["jsonPayload", "message"],
  ["jsonPayload", "msg"],
  ["jsonPayload", "error"],
  ["protoPayload", "status", "message"],
  ["message"],
  ["msg"],
  ["error", "message"],
  ["error"],
  ["err", "message"],
] as const;

const TIMESTAMP_KEYS = [
  "timestamp", "time", "ts", "@timestamp", "datetime", "date", "receiveTimestamp",
] as const;

function eventFromStructured(
  record: Record<string, unknown>,
  filename: string,
): Omit<ParsedEvent, "id" | "sourceFile" | "lineNumber" | "continuationLines"> {
  const cloud = isCloudLoggingEntry(record);

  let timestamp: ParsedTimestamp | null = null;
  for (const key of TIMESTAMP_KEYS) {
    if (key in record) {
      timestamp = parseTimestampValue(record[key]);
      if (timestamp) break;
    }
  }

  const httpStatus = Number(getPath(record, ["httpRequest", "status"]));
  let message = firstString(record, MESSAGE_PATHS);
  if (!message && Number.isFinite(httpStatus) && httpStatus > 0) {
    const method = firstString(record, [["httpRequest", "requestMethod"]]) ?? "";
    const url = firstString(record, [["httpRequest", "requestUrl"]]) ?? "";
    message = `${method} ${url} ${httpStatus}`.trim();
  }
  if (!message) {
    const payload = record.jsonPayload ?? record.protoPayload ?? record;
    message = JSON.stringify(payload);
  }

  let severity: LogSeverity | null = null;
  let source: SeveritySource = "none";
  for (const value of [
    record.severity, record.level, record.lvl, record.loglevel,
    getPath(record, ["log", "level"]), record["log.level"],
  ]) {
    const mapped = severityFromValue(value);
    if (mapped && mapped !== "unknown") {
      severity = mapped;
      source = "field";
      break;
    }
  }
  if (!severity && Number.isFinite(httpStatus) && httpStatus >= 500) {
    severity = "error";
    source = "status-code";
  }
  if (!severity) {
    const detected = detectTextSeverity(message);
    severity = detected.severity;
    source = detected.source;
  }

  const service =
    (cloud ? firstString(record, CLOUD_SERVICE_PATHS) : null) ??
    firstString(record, GENERIC_SERVICE_PATHS) ??
    (cloud ? firstString(record, [["resource", "type"]]) : null) ??
    SERVICE_FIELD.exec(message)?.[1] ??
    fileStem(filename);

  return {
    epochMs: timestamp?.epochMs ?? null,
    timestampAssumption: timestamp?.assumption ?? null,
    severity,
    severitySource: source,
    service,
    message: truncate(message),
    format: cloud ? "cloud-logging" : "json",
  };
}

const RFC5424 =
  /^<(\d{1,3})>1 (\S+) (\S+) (\S+) (\S+) (\S+) (?:-|(?:\[[^\]]*\])+)\s?(.*)$/;
const RFC3164 =
  /^(?:<(\d{1,3})>)?[A-Z][a-z]{2}\s+\d{1,2} \d{2}:\d{2}:\d{2} (\S+) ([^\s:[]+)(?:\[\d+\])?:\s?(.*)$/;
const WEB_ACCESS =
  /^(\S+) \S+ \S+ \[[^\]]+\] "([A-Z]+) (\S+)[^"]*" (\d{3}) \S+/;

function severityFromSyslogPriority(priority: string | undefined): LogSeverity | null {
  if (priority === undefined) return null;
  const level = Number(priority) % 8;
  if (level <= 2) return "critical";
  if (level === 3) return "error";
  if (level === 4) return "warn";
  if (level <= 6) return "info";
  return "debug";
}

function severityFromHttpStatus(status: number): LogSeverity {
  if (status >= 500) return "error";
  if (status === 429) return "warn";
  return "info";
}

function eventFromLine(
  line: string,
  filename: string,
  options: ParseOptions,
): Omit<ParsedEvent, "id" | "sourceFile" | "lineNumber" | "continuationLines"> {
  const trimmed = line.trim();

  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return eventFromStructured(parsed as Record<string, unknown>, filename);
      }
    } catch {
      // Not JSON: fall through to text parsing.
    }
  }

  const rfc5424 = RFC5424.exec(trimmed);
  if (rfc5424) {
    const [, priority, ts, , appName, , , msg] = rfc5424;
    const timestamp = parseIsoLike(ts!);
    const prioritySeverity = severityFromSyslogPriority(priority);
    const textSeverity = detectTextSeverity(msg ?? "");
    const useText = textSeverity.source === "field" || textSeverity.source === "header";
    return {
      epochMs: timestamp?.epochMs ?? null,
      timestampAssumption: timestamp?.assumption ?? null,
      severity: useText ? textSeverity.severity : (prioritySeverity ?? textSeverity.severity),
      severitySource: useText ? textSeverity.source : prioritySeverity ? "field" : textSeverity.source,
      service: appName && appName !== "-" ? appName : fileStem(filename),
      message: truncate(trimmed),
      format: "syslog",
    };
  }

  const rfc3164 = RFC3164.exec(trimmed);
  if (rfc3164) {
    const [, priority, , program, msg] = rfc3164;
    const timestamp = parseSyslogDate(trimmed, options.referenceDate);
    const prioritySeverity = severityFromSyslogPriority(priority);
    const textSeverity = detectTextSeverity(msg ?? "");
    const useText = textSeverity.source !== "none" || !prioritySeverity;
    return {
      epochMs: timestamp?.epochMs ?? null,
      timestampAssumption: timestamp?.assumption ?? null,
      severity: useText ? textSeverity.severity : prioritySeverity,
      severitySource: useText ? textSeverity.source : "field",
      service: program ?? fileStem(filename),
      message: truncate(trimmed),
      format: "syslog",
    };
  }

  const access = WEB_ACCESS.exec(trimmed);
  if (access) {
    const status = Number(access[4]);
    const timestamp = parseClfDate(trimmed);
    return {
      epochMs: timestamp?.epochMs ?? null,
      timestampAssumption: timestamp?.assumption ?? null,
      severity: severityFromHttpStatus(status),
      severitySource: "status-code",
      service: fileStem(filename),
      message: truncate(trimmed),
      format: "web-access",
    };
  }

  const timestamp = findTimestampInText(trimmed, options.referenceDate);
  const { severity, source } = detectTextSeverity(trimmed);
  return {
    epochMs: timestamp?.epochMs ?? null,
    timestampAssumption: timestamp?.assumption ?? null,
    severity,
    severitySource: source,
    service: SERVICE_FIELD.exec(trimmed)?.[1] ?? fileStem(filename),
    message: truncate(trimmed),
    format: "text",
  };
}

const CONTINUATION = /^(?:\s+\S|at\s|Caused by:|\.\.\.\s\d+\s(?:more|common frames))/;

/**
 * Records the 1-based line on which each top-level element of a JSON array
 * starts, by scanning brackets outside of string literals. Linear time.
 */
function findArrayElementLines(content: string): number[] {
  const lines: number[] = [];
  let line = 1;
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < content.length; i += 1) {
    const char = content[i];
    if (char === "\n") line += 1;
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === "\"") inString = false;
      continue;
    }
    if (char === "\"") inString = true;
    else if (char === "[" || char === "{") {
      if (depth === 1 && char === "{") lines.push(line);
      depth += 1;
    } else if (char === "]" || char === "}") depth -= 1;
  }
  return lines;
}

function parseJsonArrayExport(
  filename: string,
  content: string,
): ParsedEvent[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  if (!parsed.every((item) => item && typeof item === "object" && !Array.isArray(item))) {
    return null;
  }

  const startLines = findArrayElementLines(content);
  return parsed.map((record, index) => {
    const lineNumber = startLines[index] ?? 1;
    return {
      id: `${filename}:${lineNumber}`,
      sourceFile: filename,
      lineNumber,
      continuationLines: 0,
      ...eventFromStructured(record as Record<string, unknown>, filename),
    };
  });
}

/**
 * Parses one log file into normalised events.
 *
 * Supported formats (detected per line, so mixed files work):
 * Google Cloud Logging entries (JSON array export or JSON lines), generic JSON
 * lines, RFC 5424 / RFC 3164 syslog, Common/Combined web access logs, and free
 * text with ISO or `YYYY/MM/DD` timestamps.
 *
 * Indented and stack-trace lines are folded into the preceding entry. Lines
 * without a timestamp inherit the preceding entry's timestamp (marked
 * `inherited`), which is standard practice for multi-line log records.
 */
export function parseLogFile(
  filename: string,
  content: string,
  options: ParseOptions = { referenceDate: new Date() },
): ParsedEvent[] {
  const clean = stripAnsi(content).replace(/\r\n?/g, "\n");

  if (clean.trimStart().startsWith("[")) {
    const exported = parseJsonArrayExport(filename, clean);
    if (exported) return exported;
  }

  const events: ParsedEvent[] = [];
  const lines = clean.split("\n");
  let previous: ParsedEvent | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (!line.trim()) continue;

    if (previous && previous.format === "text" && CONTINUATION.test(line)) {
      previous.continuationLines += 1;
      if (previous.message.length < MAX_MESSAGE_CHARS) {
        previous.message = truncate(`${previous.message}\n${line.trimEnd()}`);
      }
      continue;
    }

    const lineNumber = index + 1;
    const fields = eventFromLine(line, filename, options);
    const event: ParsedEvent = {
      id: `${filename}:${lineNumber}`,
      sourceFile: filename,
      lineNumber,
      continuationLines: 0,
      ...fields,
    };

    if (event.epochMs === null && previous?.epochMs != null) {
      event.epochMs = previous.epochMs;
      event.timestampAssumption = "inherited";
    }

    events.push(event);
    previous = event;
  }

  return events;
}
