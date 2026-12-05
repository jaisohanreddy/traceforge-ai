import { z } from "zod";

/**
 * Contracts for the optional AI-assisted investigation.
 *
 * Three shapes cross a boundary and each is validated where it arrives:
 * - the evidence package the browser sends to our server (compact, redacted,
 *   with opaque ids E1…, P1…, R1… instead of file names);
 * - the structured insight Gemini returns (validated on the server, then again
 *   in the browser against the deterministic report);
 * - the investigation record kept with the report and exported.
 *
 * The deterministic report stays the source of truth: an investigation only
 * adds hypotheses that cite evidence the deterministic engine already found.
 */

export const AI_LIMITS = {
  /** Evidence lines in one package. */
  maxEvidence: 12,
  maxPatterns: 8,
  maxRunbookSections: 5,
  maxStepsPerSection: 4,
  maxServices: 8,
  maxReasons: 6,
  /** Characters per evidence message after redaction. */
  messageChars: 400,
  templateChars: 300,
  textChars: 200,
  hypothesisChars: 800,
  /** Bytes of the serialised package; the route rejects larger request bodies. */
  maxPackageBytes: 32_000,
  maxRequestBytes: 48_000,
} as const;

export const EvidenceRefId = z.string().regex(/^E\d{1,3}$/);
export const PatternRefId = z.string().regex(/^P\d{1,3}$/);
export const RunbookRefId = z.string().regex(/^R\d{1,3}$/);

const Text = (max: number) => z.string().max(max);
const Severity = z.enum(["critical", "error", "warn", "info", "debug", "unknown"]);

export const AiEvidencePackageSchema = z.object({
  version: z.literal(1),
  incident: z.object({
    title: Text(AI_LIMITS.textChars),
    severity: z.enum(["critical", "high", "medium", "low"]),
    primaryService: Text(AI_LIMITS.textChars),
    services: z
      .array(z.object({ name: Text(AI_LIMITS.textChars), anomalousEvents: z.number().int().nonnegative(), maxSeverity: Severity }))
      .max(AI_LIMITS.maxServices),
    timed: z.boolean(),
    firstSeen: z.string().max(40).nullable(),
    lastSeen: z.string().max(40).nullable(),
    anomalousEventCount: z.number().int().nonnegative(),
    evidenceStrength: z.enum(["low", "medium", "high"]),
    severityReasons: z.array(Text(AI_LIMITS.textChars)).max(AI_LIMITS.maxReasons),
    deterministicHypothesis: Text(AI_LIMITS.hypothesisChars),
  }),
  evidence: z
    .array(
      z.object({
        id: EvidenceRefId,
        service: Text(AI_LIMITS.textChars),
        severity: Severity,
        timestamp: z.string().max(40).nullable(),
        signals: z.array(z.string().max(40)).max(4),
        patternId: PatternRefId.nullable(),
        message: Text(AI_LIMITS.messageChars),
      }),
    )
    .min(1)
    .max(AI_LIMITS.maxEvidence),
  patterns: z
    .array(z.object({ id: PatternRefId, service: Text(AI_LIMITS.textChars), template: Text(AI_LIMITS.templateChars), occurrences: z.number().int().positive() }))
    .max(AI_LIMITS.maxPatterns),
  runbookSections: z
    .array(
      z.object({
        id: RunbookRefId,
        heading: Text(AI_LIMITS.textChars),
        sectionKind: z.string().max(20),
        score: z.number().min(0).max(1),
        steps: z.array(Text(AI_LIMITS.templateChars)).max(AI_LIMITS.maxStepsPerSection),
      }),
    )
    .max(AI_LIMITS.maxRunbookSections),
});
export type AiEvidencePackage = z.infer<typeof AiEvidencePackageSchema>;

/** Body of POST /api/ai/investigate. `consent` must be given for every request. */
export const AiInvestigateRequestSchema = z.object({
  consent: z.literal(true),
  package: AiEvidencePackageSchema,
});
export type AiInvestigateRequest = z.infer<typeof AiInvestigateRequestSchema>;

/**
 * The structured output asked of the model, with ids from the package.
 * Length caps are about twice what the prompt asks for, so a slightly verbose
 * answer is accepted but a runaway one is rejected.
 */
export const AiInsightSchema = z.object({
  summary: z.string().min(1).max(1_400),
  hypotheses: z
    .array(
      z.object({
        statement: z.string().min(1).max(1_000),
        confidence: z.enum(["low", "medium", "high"]),
        evidenceIds: z.array(z.string().max(16)).min(1).max(8),
        runbookSectionIds: z.array(z.string().max(16)).max(4),
        reasoning: z.string().max(1_400),
      }),
    )
    .min(1)
    .max(3),
  nextChecks: z
    .array(
      z.object({
        action: z.string().min(1).max(600),
        evidenceIds: z.array(z.string().max(16)).max(5),
        runbookSectionIds: z.array(z.string().max(16)).max(3),
      }),
    )
    .max(5),
  caveats: z.array(z.string().max(600)).max(5),
});
export type AiInsight = z.infer<typeof AiInsightSchema>;

/**
 * JSON Schema sent as `generationConfig.responseJsonSchema`, mirroring
 * AiInsightSchema with the lengths the prompt asks for. Kept to plain
 * keywords (type, properties, required, items, enum, limits).
 */
export const AI_INSIGHT_JSON_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "Two or three sentences, at most 600 characters." },
    hypotheses: {
      type: "array",
      minItems: 1,
      maxItems: 3,
      items: {
        type: "object",
        properties: {
          statement: { type: "string", description: "One candidate explanation, at most 400 characters." },
          confidence: { type: "string", enum: ["low", "medium", "high"] },
          evidenceIds: { type: "array", minItems: 1, maxItems: 8, items: { type: "string" }, description: "Ids such as E1 from the evidence list." },
          runbookSectionIds: { type: "array", maxItems: 4, items: { type: "string" }, description: "Ids such as R1 from runbookSections, or empty." },
          reasoning: { type: "string", description: "Why the cited evidence supports it, at most 600 characters." },
        },
        required: ["statement", "confidence", "evidenceIds", "runbookSectionIds", "reasoning"],
      },
    },
    nextChecks: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        properties: {
          action: { type: "string", description: "A read-only check an engineer can do to confirm or rule out a hypothesis, at most 250 characters." },
          evidenceIds: { type: "array", maxItems: 5, items: { type: "string" } },
          runbookSectionIds: { type: "array", maxItems: 3, items: { type: "string" } },
        },
        required: ["action", "evidenceIds", "runbookSectionIds"],
      },
    },
    caveats: { type: "array", maxItems: 5, items: { type: "string" } },
  },
  required: ["summary", "hypotheses", "nextChecks", "caveats"],
} as const;

export const AI_ERROR_CODES = [
  "ai-disabled",
  "consent-required",
  "invalid-request",
  "payload-too-large",
  "forbidden-origin",
  "rate-limited",
  "quota-exhausted",
  "timeout",
  "blocked",
  "invalid-response",
  "upstream",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

/** Response of POST /api/ai/investigate (ids are still package ids). */
export const AiInvestigateResponseSchema = z.discriminatedUnion("ok", [
  z.object({
    ok: z.literal(true),
    model: z.string().min(1).max(80),
    generatedAt: z.iso.datetime(),
    insight: AiInsightSchema,
    /** Hypotheses and checks the server discarded for citing unknown ids. */
    rejectedItems: z.number().int().nonnegative(),
  }),
  z.object({ ok: z.literal(false), code: z.enum(AI_ERROR_CODES), message: z.string().max(400) }),
]);
export type AiInvestigateResponse = z.infer<typeof AiInvestigateResponseSchema>;

export const AiStatusSchema = z.object({ enabled: z.boolean(), model: z.string().max(80).nullable() });
export type AiStatus = z.infer<typeof AiStatusSchema>;

/** `<runbook file>:<startLine>-<endLine>`, matching a deterministic runbook match. */
export function runbookRef(match: { filename: string; startLine: number; endLine: number }): string {
  return `${match.filename}:${match.startLine}-${match.endLine}`;
}

export const AI_NOTICE =
  "AI-generated hypotheses from a redacted excerpt. Unverified: confirm against the cited evidence before acting. The deterministic findings remain the source of truth.";

/** An investigation as stored with the report and exported, using real report ids. */
export const AiInvestigationSchema = z.object({
  incidentId: z.string().min(1),
  kind: z.literal("ai-hypothesis"),
  provider: z.literal("gemini-developer-api"),
  model: z.string().min(1).max(80),
  generatedAt: z.iso.datetime(),
  consentGivenAt: z.iso.datetime(),
  excerpt: z.object({
    evidenceLines: z.number().int().nonnegative(),
    patterns: z.number().int().nonnegative(),
    runbookSections: z.number().int().nonnegative(),
    redactions: z.number().int().nonnegative(),
  }),
  summary: z.string().min(1),
  hypotheses: z
    .array(
      z.object({
        statement: z.string().min(1),
        confidence: z.enum(["low", "medium", "high"]),
        /** Evidence ids of the deterministic report (`<file>:<line>`). */
        evidenceIds: z.array(z.string().min(1)).min(1),
        /** Runbook references of the deterministic report (`<file>:<start>-<end>`). */
        runbookRefs: z.array(z.string().min(1)),
        reasoning: z.string(),
      }),
    )
    .min(1),
  nextChecks: z.array(z.object({ action: z.string().min(1), evidenceIds: z.array(z.string().min(1)), runbookRefs: z.array(z.string().min(1)) })),
  caveats: z.array(z.string()),
  /** Items discarded on the server or in the browser for citing unknown ids. */
  rejectedItems: z.number().int().nonnegative(),
  notice: z.literal(AI_NOTICE),
});
export type AiInvestigation = z.infer<typeof AiInvestigationSchema>;
