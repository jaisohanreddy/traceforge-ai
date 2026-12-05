import { z } from "zod";
import {
  detectAnomalies,
  REPEAT_THRESHOLD,
  type AnomalousEvent,
  type AnomalySignal,
} from "./anomaly-detector";
import {
  ContextIndex,
  correlateAnomalies,
  DEFAULT_CORRELATION_WINDOW_MS,
  type CorrelatedGroup,
} from "./correlator";
import { compareEvents, parseLogFile, severityRank, type LogSeverity, type ParsedEvent } from "./parser";
import {
  IncidentReportSchema,
  REPORT_SCHEMA_VERSION,
  type Incident,
  type IncidentReport,
  type IncidentSeverityLevel,
} from "./report-schema";
import {
  extractActions,
  indexRunbooks,
  matchRunbooks,
  MIN_MATCH_SCORE,
  MIN_MATCHED_TERMS,
  type RunbookIndex,
} from "./runbook-matcher";
import type { AnalysisStageId, ProgressListener } from "./stages";
import { tokenize, toMessageTemplate } from "./text";
import { toIso } from "./timestamps";

export type { IncidentReport, Incident } from "./report-schema";

export interface AnalysisFileInput {
  name: string;
  content: string;
  /** Hash computed at ingestion (SHA-256 hex, or FNV-1a 64-bit fallback). */
  contentHash?: string | null;
}

export interface AnalysisInput {
  logs: readonly AnalysisFileInput[];
  runbooks: readonly AnalysisFileInput[];
}

export interface AnalysisOptions {
  /** Analysis instant; also the reference for year-less syslog timestamps. */
  now?: Date;
  correlationWindowMs?: number;
  maxEvidenceSamples?: number;
  /** Receives real stage start/finish events as the pipeline runs. */
  onProgress?: ProgressListener;
}

const AnalysisFileInputSchema = z.object({
  name: z.string().trim().min(1, "Every input file needs a name."),
  content: z.string(),
  contentHash: z.string().nullable().optional(),
});

/** Validates the payload crossing the main-thread/worker boundary. */
const AnalysisInputSchema = z
  .object({ logs: z.array(AnalysisFileInputSchema), runbooks: z.array(AnalysisFileInputSchema) })
  .superRefine((input, ctx) => {
    for (const channel of ["logs", "runbooks"] as const) {
      const seen = new Set<string>();
      for (const file of input[channel]) {
        if (seen.has(file.name)) {
          ctx.addIssue({ code: "custom", message: `Duplicate input file name "${file.name}": citations would be ambiguous.` });
        }
        seen.add(file.name);
      }
    }
  });

const clock = (): number => globalThis.performance?.now() ?? Date.now();

/** Wraps a pipeline stage so its start and finish are reported with real timings. */
function stageRunner(onProgress: ProgressListener | undefined) {
  return function runStage<T>(stage: AnalysisStageId, work: () => T, detail?: (result: T) => string): T {
    const started = clock();
    onProgress?.({ stage, status: "running", fraction: 0 });
    const result = work();
    onProgress?.({ stage, status: "done", elapsedMs: clock() - started, detail: detail?.(result) });
    return result;
  };
}

export const DEFAULT_MAX_EVIDENCE_SAMPLES = 24;
const MAX_TIMELINE_ENTRIES = 40;
const MAX_CONTEXT_EVENTS = 12;
const MAX_PATTERNS_PER_INCIDENT = 20;
const SUMMARY_CHARS = 240;

function hashAlgorithmFor(hash: string | null | undefined): "sha256" | "fnv1a-64" | null {
  if (!hash) return null;
  if (/^[0-9a-f]{64}$/.test(hash)) return "sha256";
  if (/^[0-9a-f]{16}$/.test(hash)) return "fnv1a-64";
  return null;
}

function isoOrNull(epochMs: number | null): string | null {
  return epochMs === null ? null : toIso(epochMs);
}

function clip(text: string, max = SUMMARY_CHARS): string {
  const singleLine = text.replace(/\s*\n\s*/g, " ⏎ ");
  return singleLine.length > max ? `${singleLine.slice(0, max - 1)}…` : singleLine;
}

function maxSeverity(a: LogSeverity, b: LogSeverity): LogSeverity {
  return severityRank(a) >= severityRank(b) ? a : b;
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

interface PatternDraft {
  key: string;
  service: string;
  template: string;
  members: AnomalousEvent[];
  signals: Set<AnomalySignal>;
  maxSeverity: LogSeverity;
}

function collectPatterns(events: readonly AnomalousEvent[]): PatternDraft[] {
  const byKey = new Map<string, PatternDraft>();
  for (const item of events) {
    let draft = byKey.get(item.patternKey);
    if (!draft) {
      draft = {
        key: item.patternKey,
        service: item.event.service,
        template: toMessageTemplate(item.event.message),
        members: [],
        signals: new Set(),
        maxSeverity: item.event.severity,
      };
      byKey.set(item.patternKey, draft);
    }
    draft.members.push(item);
    for (const signal of item.signals) draft.signals.add(signal);
    draft.maxSeverity = maxSeverity(draft.maxSeverity, item.event.severity);
  }
  return [...byKey.values()].sort(
    (a, b) =>
      severityRank(b.maxSeverity) - severityRank(a.maxSeverity) ||
      Number(b.signals.has("timeout")) - Number(a.signals.has("timeout")) ||
      b.members.length - a.members.length ||
      a.template.localeCompare(b.template),
  );
}

/**
 * Picks representative evidence: the first occurrence of every pattern, then
 * the last occurrence of every pattern, then remaining events in order,
 * until the cap is reached. Linear in the number of events.
 */
function sampleEvidence(patterns: readonly PatternDraft[], cap: number): AnomalousEvent[] {
  const chosen = new Map<string, AnomalousEvent>();
  const take = (item: AnomalousEvent | undefined) => {
    if (item && chosen.size < cap && !chosen.has(item.event.id)) chosen.set(item.event.id, item);
  };
  for (const pattern of patterns) take(pattern.members[0]);
  for (const pattern of patterns) take(pattern.members[pattern.members.length - 1]);
  for (const pattern of patterns) {
    if (chosen.size >= cap) break;
    for (const item of pattern.members) {
      if (chosen.size >= cap) break;
      take(item);
    }
  }
  return [...chosen.values()];
}

const SIGNAL_LABELS: Readonly<Record<AnomalySignal, string>> = {
  "critical-severity": "critical failures",
  "error-severity": "errors",
  timeout: "timeouts",
  "repeated-pattern": "repeated warnings",
};

function dominantLabel(pattern: PatternDraft): string {
  if (pattern.signals.has("critical-severity")) return SIGNAL_LABELS["critical-severity"];
  if (pattern.signals.has("timeout")) return SIGNAL_LABELS.timeout;
  if (pattern.signals.has("error-severity")) return SIGNAL_LABELS["error-severity"];
  return SIGNAL_LABELS["repeated-pattern"];
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function assessSeverity(
  events: readonly AnomalousEvent[],
  serviceCount: number,
): { severity: IncidentSeverityLevel; reasons: string[] } {
  let critical = 0;
  let timeouts = 0;
  let repeated = 0;
  for (const item of events) {
    if (item.signals.includes("critical-severity")) critical += 1;
    if (item.signals.includes("timeout")) timeouts += 1;
    if (item.signals.includes("repeated-pattern")) repeated += 1;
  }

  if (critical > 0) {
    return { severity: "critical", reasons: [`${plural(critical, "event")} logged at critical/fatal level`] };
  }
  const reasons: string[] = [];
  if (timeouts > 0) reasons.push(`${plural(timeouts, "timeout or connection-failure event")}`);
  if (repeated > 0) reasons.push(`${plural(repeated, "event")} in a failure pattern repeated ≥${REPEAT_THRESHOLD}×`);
  if (serviceCount > 1) reasons.push(`${serviceCount} services affected within the correlation window`);
  if (reasons.length > 0) return { severity: "high", reasons };
  if (events.length > 1) {
    return { severity: "medium", reasons: [`${plural(events.length, "error event")} without timeout or repetition signals`] };
  }
  return { severity: "low", reasons: ["A single isolated error event"] };
}

function assessStrength(input: {
  anomalousCount: number;
  hasRepeated: boolean;
  bestScore: number;
  allTimestampsExact: boolean;
}): { strength: "low" | "medium" | "high"; reasons: string[] } {
  const reasons: string[] = [];
  if (input.anomalousCount >= 3) reasons.push(`${input.anomalousCount} anomalous events corroborate each other`);
  if (input.hasRepeated) reasons.push("A failure pattern repeats consistently");
  if (input.bestScore >= 0.5) reasons.push(`A runbook section covers ${Math.round(input.bestScore * 100)}% of the incident's matchable terms`);
  if (input.allTimestampsExact) reasons.push("All events carry explicit, timezone-qualified timestamps");
  const strength = reasons.length >= 3 ? "high" : reasons.length === 2 ? "medium" : "low";
  return { strength, reasons };
}

type RunbookMatchList = ReturnType<typeof matchRunbooks>;

/** The incident's title and its deterministic, explicitly unverified hypothesis. */
function describeIncident(input: {
  patterns: readonly PatternDraft[];
  services: readonly { service: string }[];
  primaryService: string;
  firstSeen: string | null;
  lastSeen: string | null;
  matches: RunbookMatchList;
}): { title: string; hypothesis: string } {
  const { patterns, services, primaryService, firstSeen, lastSeen, matches } = input;
  const dominant = patterns[0]!;
  const label = dominantLabel(dominant);
  const others = services.map((entry) => entry.service).filter((service) => service !== primaryService);
  const title =
    `${capitalize(label)} in ${primaryService}` +
    (others.length > 0 ? ` and ${plural(others.length, "other service")}` : "");

  const topMatch = matches[0];
  const hypothesis = [
    `${plural(dominant.members.length, "occurrence")} of ${label} in ${dominant.service} resembling "${clip(dominant.members[0]!.event.message, 160)}"`,
    others.length > 0 ? `, co-occurring with anomalies in ${others.join(", ")}` : "",
    firstSeen && lastSeen ? ` between ${firstSeen} and ${lastSeen}` : "",
    ". ",
    topMatch
      ? `The most relevant runbook section is "${topMatch.heading}" in ${topMatch.filename} (lines ${topMatch.startLine}–${topMatch.endLine}, ${Math.round(topMatch.score * 100)}% term coverage). `
      : "No uploaded runbook section met the relevance threshold. ",
    "This is a hypothesis for an engineer to verify, not a confirmed root cause.",
  ].join("");
  return { title, hypothesis };
}

/** What the reader must know about how far this incident's findings can be trusted. */
function listLimitations(input: {
  timed: boolean;
  windowMs: number;
  hasMatches: boolean;
  eventCount: number;
  sampledCount: number;
  patternCount: number;
  assumptions: ReadonlySet<string>;
}): string[] {
  const { timed, windowMs, hasMatches, eventCount, sampledCount, patternCount, assumptions } = input;
  const limitations = [
    "Deterministic rule-based analysis; no machine-learning model or LLM was used.",
    timed
      ? `Events were correlated using a ${Math.round(windowMs / 1000)}-second quiet-gap window; co-occurrence across services does not prove causation.`
      : "These events carry no timestamps, so they are grouped by service only and cannot be ordered in time.",
    "The hypothesis combines log evidence with runbook text similarity and must be verified by an engineer.",
    hasMatches
      ? "Runbook steps are quoted verbatim from uploaded files; review them before execution."
      : `No runbook section shared at least ${MIN_MATCHED_TERMS} terms and ${Math.round(MIN_MATCH_SCORE * 100)}% term coverage with this incident.`,
  ];
  if (eventCount > sampledCount) {
    limitations.push(`Evidence shows ${sampledCount} representative events of ${eventCount}; all counts include every event.`);
  }
  if (patternCount > MAX_PATTERNS_PER_INCIDENT) {
    limitations.push(`Only the ${MAX_PATTERNS_PER_INCIDENT} most significant of ${patternCount} failure patterns are listed.`);
  }
  if (assumptions.has("assumed-utc")) limitations.push("Some timestamps had no timezone and were interpreted as UTC.");
  if (assumptions.has("assumed-year-utc")) limitations.push("Syslog timestamps omit the year; it was inferred from the analysis date.");
  if (assumptions.has("inherited")) limitations.push("Some lines without timestamps inherited the preceding line's timestamp.");
  return limitations;
}

function buildIncident(
  group: CorrelatedGroup,
  runbookIndex: RunbookIndex,
  contextIndex: ContextIndex,
  windowMs: number,
  evidenceCap: number,
): Omit<Incident, "id"> {
  const patterns = collectPatterns(group.events);
  const sampled = sampleEvidence(patterns, evidenceCap)
    .sort((a, b) => compareEvents(a.event, b.event));

  const patternIds = new Map(patterns.map((pattern, index) => [pattern.key, `P${index + 1}`]));
  const sampledIds = new Set(sampled.map((item) => item.event.id));

  const serviceMap = new Map<string, { count: number; first: number | null; last: number | null; max: LogSeverity }>();
  let allExact = group.timed;
  const assumptions = new Set<string>();
  for (const item of group.events) {
    const { event } = item;
    const entry = serviceMap.get(event.service) ?? { count: 0, first: null, last: null, max: "unknown" as LogSeverity };
    entry.count += 1;
    if (event.epochMs !== null) {
      entry.first = entry.first === null ? event.epochMs : Math.min(entry.first, event.epochMs);
      entry.last = entry.last === null ? event.epochMs : Math.max(entry.last, event.epochMs);
    }
    entry.max = maxSeverity(entry.max, event.severity);
    serviceMap.set(event.service, entry);
    if (event.timestampAssumption && event.timestampAssumption !== "none") {
      allExact = false;
      assumptions.add(event.timestampAssumption);
    }
  }

  const services = [...serviceMap.entries()]
    .map(([service, entry]) => ({
      service,
      anomalousEvents: entry.count,
      firstSeen: isoOrNull(entry.first),
      lastSeen: isoOrNull(entry.last),
      maxSeverity: entry.max,
    }))
    .sort((a, b) => (a.firstSeen ?? "").localeCompare(b.firstSeen ?? "") || b.anomalousEvents - a.anomalousEvents);

  const primaryService = group.events[0]!.event.service;

  const terms = new Set<string>();
  for (const service of serviceMap.keys()) for (const term of tokenize(service)) terms.add(term);
  for (const pattern of patterns) {
    for (const term of tokenize(pattern.members[0]!.event.message)) terms.add(term);
  }
  const matches = matchRunbooks([...terms], runbookIndex);
  const actions = extractActions(matches, runbookIndex);

  const { severity, reasons: severityReasons } = assessSeverity(group.events, serviceMap.size);
  const hasRepeated = patterns.some((pattern) => pattern.signals.has("repeated-pattern"));
  const { strength, reasons: strengthReasons } = assessStrength({
    anomalousCount: group.events.length,
    hasRepeated,
    bestScore: matches[0]?.score ?? 0,
    allTimestampsExact: allExact,
  });

  const evidence = sampled.map(({ event, signals, patternKey }) => ({
    id: event.id,
    sourceFile: event.sourceFile,
    lineNumber: event.lineNumber,
    timestamp: isoOrNull(event.epochMs),
    timestampAssumption: event.timestampAssumption,
    service: event.service,
    severity: event.severity,
    message: event.message,
    signals,
    patternId: patternIds.get(patternKey)!,
  }));

  const signalCount = group.events.reduce((sum, item) => sum + item.signals.length, 0);

  let contextEvents: ParsedEvent[] = [];
  let contextTotal = 0;
  if (group.timed && group.startMs !== null && group.endMs !== null) {
    const context = contextIndex.within(group.startMs, group.endMs, windowMs, MAX_CONTEXT_EVENTS);
    contextEvents = context.events;
    contextTotal = context.total;
  }

  const timeline = [
    ...sampled.map(({ event }) => ({ event, kind: "anomaly" as const })),
    ...contextEvents.map((event) => ({ event, kind: "context" as const })),
  ]
    .sort((a, b) => compareEvents(a.event, b.event))
    .slice(0, MAX_TIMELINE_ENTRIES)
    .map(({ event, kind }) => ({
      timestamp: isoOrNull(event.epochMs),
      service: event.service,
      severity: event.severity,
      kind,
      summary: clip(event.message),
      sourceFile: event.sourceFile,
      lineNumber: event.lineNumber,
      evidenceId: kind === "anomaly" ? event.id : null,
    }));

  const firstSeen = isoOrNull(group.startMs);
  const lastSeen = isoOrNull(group.endMs);
  const { title, hypothesis } = describeIncident({ patterns, services, primaryService, firstSeen, lastSeen, matches });
  const limitations = listLimitations({
    timed: group.timed,
    windowMs,
    hasMatches: matches.length > 0,
    eventCount: group.events.length,
    sampledCount: sampled.length,
    patternCount: patterns.length,
    assumptions,
  });

  return {
    title,
    severity,
    severityReasons,
    primaryService,
    services,
    timed: group.timed,
    firstSeen,
    lastSeen,
    hypothesis,
    evidenceStrength: strength,
    evidenceStrengthReasons: strengthReasons,
    anomalousEventCount: group.events.length,
    signalCount,
    evidence,
    evidenceTruncated: group.events.length > sampled.length,
    patterns: patterns.slice(0, MAX_PATTERNS_PER_INCIDENT).map((pattern) => {
      // Members inherit the group's time ordering, so first/last are the extremes.
      const times = pattern.members.map((item) => item.event.epochMs).filter((value): value is number => value !== null);
      return {
        id: patternIds.get(pattern.key)!,
        service: pattern.service,
        template: pattern.template,
        occurrences: pattern.members.length,
        firstSeen: times.length > 0 ? toIso(times[0]!) : null,
        lastSeen: times.length > 0 ? toIso(times[times.length - 1]!) : null,
        signals: [...pattern.signals],
        sampleEvidenceIds: pattern.members.filter((item) => sampledIds.has(item.event.id)).map((item) => item.event.id),
      };
    }),
    patternCount: patterns.length,
    timeline,
    contextEventCount: contextTotal,
    runbookMatches: matches.map(({ sectionIndex: _sectionIndex, ...match }) => match),
    actions,
    limitations,
  };
}

const INCIDENT_SEVERITY_RANK: Readonly<Record<IncidentSeverityLevel, number>> = {
  critical: 3, high: 2, medium: 1, low: 0,
};

/**
 * Runs the full deterministic triage pipeline:
 * parse → detect anomalies → correlate in time → match runbooks → report.
 *
 * Pure and deterministic for a given input and `now`. Linear in input size
 * apart from O(n log n) sorting.
 */
export function analyzeWorkspace(
  input: AnalysisInput,
  options: AnalysisOptions = {},
): IncidentReport {
  const now = options.now ?? new Date();
  const windowMs = options.correlationWindowMs ?? DEFAULT_CORRELATION_WINDOW_MS;
  const evidenceCap = options.maxEvidenceSamples ?? DEFAULT_MAX_EVIDENCE_SAMPLES;

  const onProgress = options.onProgress;
  const runStage = stageRunner(onProgress);

  runStage(
    "validate",
    () => {
      const checked = AnalysisInputSchema.safeParse(input);
      if (!checked.success) throw new Error(checked.error.issues[0]?.message ?? "Invalid analysis input.");
    },
    () => `${plural(input.logs.length, "log file")}, ${plural(input.runbooks.length, "runbook")}`,
  );

  const perFile = runStage(
    "parse",
    () =>
      input.logs.map((log, index) => {
        onProgress?.({ stage: "parse", status: "running", fraction: index / Math.max(1, input.logs.length), detail: log.name });
        return { log, events: parseLogFile(log.name, log.content, { referenceDate: now }) };
      }),
    (files) => plural(files.reduce((sum, file) => sum + file.events.length, 0), "event"),
  );
  const events = perFile.flatMap((entry) => entry.events);

  const detection = runStage(
    "detect",
    () => detectAnomalies(events),
    (result) => plural(result.anomalousEvents.length, "anomalous event"),
  );
  const groups = runStage(
    "correlate",
    () => correlateAnomalies(detection.anomalousEvents, windowMs),
    (result) => plural(result.length, "incident"),
  );

  const incidents = runStage(
    "match",
    () => {
      const runbookIndex = indexRunbooks(input.runbooks);
      const anomalousIds = new Set(detection.anomalousEvents.map((item) => item.event.id));
      const contextIndex = new ContextIndex(events, anomalousIds);
      const drafts = groups
        .map((group) => buildIncident(group, runbookIndex, contextIndex, windowMs, evidenceCap))
        .sort(
          (a, b) =>
            INCIDENT_SEVERITY_RANK[b.severity] - INCIDENT_SEVERITY_RANK[a.severity] ||
            (a.firstSeen ?? "￿").localeCompare(b.firstSeen ?? "￿") ||
            a.primaryService.localeCompare(b.primaryService),
        );
      return {
        runbookIndex,
        list: drafts.map((draft, index) => ({ id: `INC-${String(index + 1).padStart(3, "0")}`, ...draft })),
      };
    },
    (result) => plural(result.list.reduce((sum, incident) => sum + incident.runbookMatches.length, 0), "runbook match", "runbook matches"),
  );

  return runStage("report", () => buildReport(), () => "Validated against report schema " + REPORT_SCHEMA_VERSION);

  function buildReport(): IncidentReport {
    const runbookIndex = incidents.runbookIndex;

    let start: number | null = null;
    let end: number | null = null;
    let withoutTimestamp = 0;
    let assumedZone = 0;
    for (const event of events) {
      if (event.epochMs === null) {
        withoutTimestamp += 1;
        continue;
      }
      if (event.timestampAssumption === "assumed-utc" || event.timestampAssumption === "assumed-year-utc") {
        assumedZone += 1;
      }
      start = start === null ? event.epochMs : Math.min(start, event.epochMs);
      end = end === null ? event.epochMs : Math.max(end, event.epochMs);
    }

    const sectionsPerRunbook = new Map<string, number>();
    for (const section of runbookIndex.sections) {
      sectionsPerRunbook.set(section.runbook, (sectionsPerRunbook.get(section.runbook) ?? 0) + 1);
    }

    return IncidentReportSchema.parse({
      schemaVersion: REPORT_SCHEMA_VERSION,
      generatedAt: now.toISOString(),
      analysisMethod: "deterministic",
      settings: {
        correlationWindowSeconds: windowMs / 1000,
        maxEvidenceSamplesPerIncident: evidenceCap,
        repeatThreshold: REPEAT_THRESHOLD,
      },
      inputs: {
        logs: perFile.map(({ log, events: fileEvents }) => ({
          name: log.name,
          contentHash: log.contentHash ?? null,
          hashAlgorithm: hashAlgorithmFor(log.contentHash),
          events: fileEvents.length,
          formats: [...new Set(fileEvents.map((event) => event.format))].sort(),
        })),
        runbooks: input.runbooks.map((runbook) => ({
          name: runbook.name,
          contentHash: runbook.contentHash ?? null,
          hashAlgorithm: hashAlgorithmFor(runbook.contentHash),
          sections: sectionsPerRunbook.get(runbook.name) ?? 0,
        })),
      },
      summary: {
        totalEvents: events.length,
        anomalousEvents: detection.anomalousEvents.length,
        anomalySignals: detection.signalCount,
        incidents: incidents.list.length,
        servicesAffected: new Set(detection.anomalousEvents.map((item) => item.event.service)).size,
        eventsWithoutTimestamp: withoutTimestamp,
        eventsWithAssumedTimezone: assumedZone,
        timeRange: start !== null && end !== null ? { start: toIso(start), end: toIso(end) } : null,
      },
      incidents: incidents.list,
    });
  }
}
