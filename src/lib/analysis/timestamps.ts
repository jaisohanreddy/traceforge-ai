/**
 * Timezone-independent timestamp parsing.
 *
 * Never delegates ambiguous strings to `new Date(string)`, whose handling of
 * zone-less timestamps depends on the host machine's timezone. Every timestamp
 * is decomposed manually and converted with `Date.UTC`, so the same input
 * produces the same instant on every machine.
 */

/**
 * - `none`: the source carried an explicit offset or epoch value.
 * - `assumed-utc`: no offset was present; the value was interpreted as UTC.
 * - `assumed-year-utc`: the source omitted the year (classic syslog); the year
 *   was inferred from the analysis reference date and the value read as UTC.
 * - `inherited`: the line had no timestamp; it inherits the preceding line's.
 */
export const TIMESTAMP_ASSUMPTIONS = ["none", "assumed-utc", "assumed-year-utc", "inherited"] as const;
export type TimestampAssumption = (typeof TIMESTAMP_ASSUMPTIONS)[number];

export interface ParsedTimestamp {
  epochMs: number;
  assumption: TimestampAssumption;
}

const MONTHS: Readonly<Record<string, number>> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const ISO_LIKE =
  /(?<!\d)(\d{4})-(\d{2})-(\d{2})[Tt ](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?(?:\s?(Z|z|[+-]\d{2}(?::?\d{2})?)(?![\d:]))?/;
const SLASH_DATE =
  /(?<!\d)(\d{4})\/(\d{2})\/(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:[.,](\d{1,9}))?/;
const CLF_DATE =
  /\[(\d{2})\/([A-Za-z]{3})\/(\d{4}):(\d{2}):(\d{2}):(\d{2})\s([+-]\d{4})\]/;
const SYSLOG_DATE =
  /^(?:<\d{1,3}>)?([A-Z][a-z]{2})\s+(\d{1,2})\s(\d{2}):(\d{2}):(\d{2})(?!\d)/;

/** Matches an ISO-like timestamp anywhere in a string, for redaction from text. */
export const ISO_LIKE_GLOBAL = new RegExp(ISO_LIKE.source, "g");

function parseOffsetMinutes(raw: string | undefined): number | null {
  if (!raw) return null;
  if (raw === "Z" || raw === "z") return 0;
  const match = /^([+-])(\d{2}):?(\d{2})?$/.exec(raw);
  if (!match) return null;
  const hours = Number(match[2]);
  const minutes = Number(match[3] ?? "0");
  if (hours > 14 || minutes > 59) return null;
  const sign = match[1] === "-" ? -1 : 1;
  return sign * (hours * 60 + minutes);
}

function buildTimestamp(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  fraction: string | undefined,
  offsetMinutes: number | null,
  assumptionWithoutOffset: TimestampAssumption,
): ParsedTimestamp | null {
  if (
    month < 1 || month > 12 || day < 1 || day > 31 ||
    hour > 23 || minute > 59 || second > 60
  ) {
    return null;
  }
  const millis = fraction ? Number(`${fraction}00`.slice(0, 3)) : 0;
  const wallClock = Date.UTC(year, month - 1, day, hour, minute, Math.min(second, 59), millis);
  // Reject impossible calendar dates such as 2026-02-30.
  if (new Date(wallClock).getUTCDate() !== day) return null;

  const epochMs = wallClock - (offsetMinutes ?? 0) * 60_000;
  if (!Number.isFinite(epochMs)) return null;

  return {
    epochMs,
    assumption: offsetMinutes === null ? assumptionWithoutOffset : "none",
  };
}

/** Parses ISO-8601 / RFC 3339 style timestamps (`T` or space separated). */
export function parseIsoLike(text: string): ParsedTimestamp | null {
  const match = ISO_LIKE.exec(text);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, frac, zone] = match;
  const offset = parseOffsetMinutes(zone);
  if (zone && offset === null) return null;
  return buildTimestamp(
    Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s),
    frac, offset, "assumed-utc",
  );
}

/** Parses `YYYY/MM/DD HH:MM:SS` (Go `log`, nginx error log). Always zone-less. */
export function parseSlashDate(text: string): ParsedTimestamp | null {
  const match = SLASH_DATE.exec(text);
  if (!match) return null;
  const [, y, mo, d, h, mi, s, frac] = match;
  return buildTimestamp(
    Number(y), Number(mo), Number(d), Number(h), Number(mi), Number(s),
    frac, null, "assumed-utc",
  );
}

/** Parses the Common Log Format date: `[10/Oct/2026:13:55:36 -0700]`. */
export function parseClfDate(text: string): ParsedTimestamp | null {
  const match = CLF_DATE.exec(text);
  if (!match) return null;
  const [, d, mon, y, h, mi, s, zone] = match;
  const month = MONTHS[mon!.toLowerCase()];
  const offset = parseOffsetMinutes(zone);
  if (!month || offset === null) return null;
  return buildTimestamp(
    Number(y), month, Number(d), Number(h), Number(mi), Number(s),
    undefined, offset, "none",
  );
}

/**
 * Parses an RFC 3164 syslog prefix (`Oct  5 13:55:36`), which has no year and
 * no zone. The year comes from `referenceDate`; if that would place the entry
 * more than a day in the future, the previous year is used instead (a log from
 * December analysed in January).
 */
export function parseSyslogDate(
  text: string,
  referenceDate: Date,
): ParsedTimestamp | null {
  const match = SYSLOG_DATE.exec(text);
  if (!match) return null;
  const [, mon, d, h, mi, s] = match;
  const month = MONTHS[mon!.toLowerCase()];
  if (!month) return null;

  const referenceYear = referenceDate.getUTCFullYear();
  const candidate = buildTimestamp(
    referenceYear, month, Number(d), Number(h), Number(mi), Number(s),
    undefined, null, "assumed-year-utc",
  );
  if (candidate && candidate.epochMs > referenceDate.getTime() + 86_400_000) {
    return buildTimestamp(
      referenceYear - 1, month, Number(d), Number(h), Number(mi), Number(s),
      undefined, null, "assumed-year-utc",
    );
  }
  return candidate;
}

/** Interprets a numeric epoch value in seconds or milliseconds. */
export function parseEpoch(value: number): ParsedTimestamp | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  // Heuristic: values >= 1e11 are milliseconds (after 1973), smaller are seconds.
  const epochMs = value >= 1e11 ? value : value * 1000;
  if (epochMs > 8.64e15) return null;
  return { epochMs: Math.round(epochMs), assumption: "none" };
}

/**
 * Parses a structured-log timestamp field: RFC 3339 string, numeric epoch,
 * numeric string, or a protobuf-style `{ seconds, nanos }` object.
 */
export function parseTimestampValue(value: unknown): ParsedTimestamp | null {
  if (typeof value === "number") return parseEpoch(value);
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) return parseEpoch(Number(trimmed));
    return parseIsoLike(trimmed) ?? parseSlashDate(trimmed);
  }
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const seconds = Number(record.seconds);
    if (Number.isFinite(seconds) && seconds > 0) {
      const nanos = Number(record.nanos ?? 0);
      return {
        epochMs: seconds * 1000 + Math.floor((Number.isFinite(nanos) ? nanos : 0) / 1e6),
        assumption: "none",
      };
    }
  }
  return null;
}

/** Finds the first recognisable timestamp in a free-text log line. */
export function findTimestampInText(
  line: string,
  referenceDate: Date,
): ParsedTimestamp | null {
  return (
    parseIsoLike(line) ??
    parseClfDate(line) ??
    parseSlashDate(line) ??
    parseSyslogDate(line, referenceDate)
  );
}

export function toIso(epochMs: number): string {
  return new Date(epochMs).toISOString();
}
