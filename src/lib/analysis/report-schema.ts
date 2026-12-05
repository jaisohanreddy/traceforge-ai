import { z } from "zod";
import { AiInvestigationSchema, runbookRef } from "../ai/schema";

/**
 * Versioned contract for the exported incident report. Bump the major
 * version for breaking changes so downstream consumers can detect them.
 * 2.1.0 added the optional `aiInvestigations` list; 2.0.0 reports remain
 * valid apart from the version string.
 */
export const REPORT_SCHEMA_VERSION = "2.1.0";

export const LogSeveritySchema = z.enum(["critical", "error", "warn", "info", "debug", "unknown"]);
export const IncidentSeverityLevelSchema = z.enum(["critical", "high", "medium", "low"]);
export const AnomalySignalSchema = z.enum(["critical-severity", "error-severity", "timeout", "repeated-pattern"]);
export const TimestampAssumptionSchema = z.enum(["none", "assumed-utc", "assumed-year-utc", "inherited"]);
export const LogFormatSchema = z.enum(["cloud-logging", "json", "syslog", "web-access", "text"]);
export const ActionKindSchema = z.enum(["investigation", "remediation", "rollback", "general"]);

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
  sectionKind: z.enum(["topic", "symptoms", "investigation", "remediation", "rollback", "escalation"]),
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
  evidenceStrength: z.enum(["low", "medium", "high"]),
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
  /**
   * Optional AI-assisted hypotheses, added only after the user consented to
   * send a redacted excerpt. They never change the deterministic fields above
   * (`analysisMethod` stays "deterministic"); every citation must resolve to
   * evidence or a runbook match of the same incident.
   */
  aiInvestigations: z.array(AiInvestigationSchema).optional(),
}).superRefine((report, ctx) => {
  for (const [index, investigation] of (report.aiInvestigations ?? []).entries()) {
    const incident = report.incidents.find((item) => item.id === investigation.incidentId);
    const path = ["aiInvestigations", index];
    if (!incident) {
      ctx.addIssue({ code: "custom", path, message: `AI investigation refers to unknown incident ${investigation.incidentId}.` });
      continue;
    }
    const evidence = new Set(incident.evidence.map((item) => item.id));
    const runbooks = new Set(incident.runbookMatches.map(runbookRef));
    for (const item of [...investigation.hypotheses, ...investigation.nextChecks]) {
      for (const id of item.evidenceIds) {
        if (!evidence.has(id)) ctx.addIssue({ code: "custom", path, message: `AI investigation cites unknown evidence ${id}.` });
      }
      for (const ref of item.runbookRefs) {
        if (!runbooks.has(ref)) ctx.addIssue({ code: "custom", path, message: `AI investigation cites unknown runbook section ${ref}.` });
      }
    }
  }
});

export type IncidentReport = z.infer<typeof IncidentReportSchema>;
export type Incident = z.infer<typeof IncidentSchema>;
export type Evidence = z.infer<typeof EvidenceSchema>;
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
export type IncidentAction = z.infer<typeof ActionSchema>;
export type ActionKind = z.infer<typeof ActionKindSchema>;
export type IncidentSeverityLevel = z.infer<typeof IncidentSeverityLevelSchema>;
