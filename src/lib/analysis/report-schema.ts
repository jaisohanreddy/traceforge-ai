import { z } from "zod";
import { ANOMALY_SIGNALS } from "./anomaly-detector";
import { LOG_FORMATS, LOG_SEVERITIES } from "./parser";
import { ACTION_KINDS, SECTION_KINDS } from "./runbook-matcher";
import { TIMESTAMP_ASSUMPTIONS } from "./timestamps";

/**
 * Contract of the deterministic incident report. It has no knowledge of the
 * optional AI investigation, which builds on it (see exported-report.ts).
 *
 * The version covers the exported document. Bump the major version for
 * breaking changes so downstream consumers can detect them. 2.1.0 added the
 * optional `aiInvestigations` list of the export; 2.0.0 reports remain valid
 * apart from the version string.
 */
export const REPORT_SCHEMA_VERSION = "2.1.0";

// Enums are built from the engine's own lists, so the engine's types and the
// schema that validates its output cannot drift apart.
export const LogSeveritySchema = z.enum(LOG_SEVERITIES);
export const IncidentSeverityLevelSchema = z.enum(["critical", "high", "medium", "low"]);
export const EvidenceStrengthSchema = z.enum(["low", "medium", "high"]);
export const AnomalySignalSchema = z.enum(ANOMALY_SIGNALS);
export const TimestampAssumptionSchema = z.enum(TIMESTAMP_ASSUMPTIONS);
export const LogFormatSchema = z.enum(LOG_FORMATS);
export const SectionKindSchema = z.enum(SECTION_KINDS);
export const ActionKindSchema = z.enum(ACTION_KINDS);

const IsoDateTime = z.iso.datetime();

export const InputFileSchema = z.object({
  name: z.string().min(1),
  contentHash: z.string().nullable(),
  hashAlgorithm: z.enum(["sha256", "fnv1a-64"]).nullable(),
});

export const EvidenceSchema = z.object({
  /** `<file>:<line>`: the identifier every citation must reference. */
  id: z.string().min(1),
  sourceFile: z.string().min(1),
  lineNumber: z.number().int().positive(),
  timestamp: IsoDateTime.nullable(),
  timestampAssumption: TimestampAssumptionSchema.nullable(),
  service: z.string().min(1),
  severity: LogSeveritySchema,
  message: z.string(),
  signals: z.array(AnomalySignalSchema).min(1),
  patternId: z.string().min(1),
});

export const PatternSchema = z.object({
  id: z.string().min(1),
  service: z.string().min(1),
  template: z.string(),
  occurrences: z.number().int().positive(),
  firstSeen: IsoDateTime.nullable(),
  lastSeen: IsoDateTime.nullable(),
  signals: z.array(AnomalySignalSchema).min(1),
  sampleEvidenceIds: z.array(z.string()),
});

export const ServiceImpactSchema = z.object({
  service: z.string().min(1),
  anomalousEvents: z.number().int().positive(),
  firstSeen: IsoDateTime.nullable(),
  lastSeen: IsoDateTime.nullable(),
  maxSeverity: LogSeveritySchema,
});

export const TimelineEntrySchema = z.object({
  timestamp: IsoDateTime.nullable(),
  service: z.string().min(1),
  severity: LogSeveritySchema,
  kind: z.enum(["anomaly", "context"]),
  summary: z.string(),
  sourceFile: z.string().min(1),
  lineNumber: z.number().int().positive(),
  /** Evidence id for anomaly entries; null for context entries. */
  evidenceId: z.string().nullable(),
});

export const RunbookMatchSchema = z.object({
  filename: z.string().min(1),
  heading: z.string(),
  sectionKind: SectionKindSchema,
  startLine: z.number().int().positive(),
  endLine: z.number().int().positive(),
  score: z.number().min(0).max(1),
  matchedTerms: z.array(z.string()).min(1),
});

export const ActionSchema = z.object({
  text: z.string().min(1),
  kind: ActionKindSchema,
  classifiedBy: z.enum(["section-heading", "step-verb", "unclassified"]),
  sourceFile: z.string().min(1),
  lineNumber: z.number().int().positive(),
  sectionHeading: z.string(),
  command: z.string().nullable(),
  fromMatchedSection: z.boolean(),
});

export const IncidentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  severity: IncidentSeverityLevelSchema,
  severityReasons: z.array(z.string()).min(1),
  primaryService: z.string().min(1),
  services: z.array(ServiceImpactSchema).min(1),
  timed: z.boolean(),
  firstSeen: IsoDateTime.nullable(),
  lastSeen: IsoDateTime.nullable(),
  hypothesis: z.string().min(1),
  evidenceStrength: EvidenceStrengthSchema,
  evidenceStrengthReasons: z.array(z.string()),
  anomalousEventCount: z.number().int().positive(),
  signalCount: z.number().int().positive(),
  evidence: z.array(EvidenceSchema).min(1),
  evidenceTruncated: z.boolean(),
  patterns: z.array(PatternSchema).min(1),
  patternCount: z.number().int().positive(),
  timeline: z.array(TimelineEntrySchema),
  contextEventCount: z.number().int().nonnegative(),
  runbookMatches: z.array(RunbookMatchSchema),
  actions: z.object({
    investigation: z.array(ActionSchema),
    remediation: z.array(ActionSchema),
    rollback: z.array(ActionSchema),
    general: z.array(ActionSchema),
  }),
  limitations: z.array(z.string()).min(1),
});

export const IncidentReportSchema = z.object({
  schemaVersion: z.literal(REPORT_SCHEMA_VERSION),
  generatedAt: IsoDateTime,
  analysisMethod: z.literal("deterministic"),
  settings: z.object({
    correlationWindowSeconds: z.number().positive(),
    maxEvidenceSamplesPerIncident: z.number().int().positive(),
    repeatThreshold: z.number().int().positive(),
  }),
  inputs: z.object({
    logs: z.array(InputFileSchema.extend({
      events: z.number().int().nonnegative(),
      formats: z.array(LogFormatSchema),
    })),
    runbooks: z.array(InputFileSchema.extend({
      sections: z.number().int().nonnegative(),
    })),
  }),
  summary: z.object({
    totalEvents: z.number().int().nonnegative(),
    anomalousEvents: z.number().int().nonnegative(),
    anomalySignals: z.number().int().nonnegative(),
    incidents: z.number().int().nonnegative(),
    servicesAffected: z.number().int().nonnegative(),
    eventsWithoutTimestamp: z.number().int().nonnegative(),
    eventsWithAssumedTimezone: z.number().int().nonnegative(),
    timeRange: z.object({ start: IsoDateTime, end: IsoDateTime }).nullable(),
  }),
  incidents: z.array(IncidentSchema),
});

export type IncidentReport = z.infer<typeof IncidentReportSchema>;

export type Incident = z.infer<typeof IncidentSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
export type IncidentAction = z.infer<typeof ActionSchema>;
export type ActionKind = z.infer<typeof ActionKindSchema>;
export type IncidentSeverityLevel = z.infer<typeof IncidentSeverityLevelSchema>;

/** `<runbook file>:<startLine>-<endLine>`: how a runbook match is cited. */
export function runbookRef(match: { filename: string; startLine: number; endLine: number }): string {
  return `${match.filename}:${match.startLine}-${match.endLine}`;
}
