import type { Incident } from "@/lib/analysis/report-schema";
import type { BuiltEvidencePackage } from "./evidence-package";
import {
  AI_NOTICE,
  AiInvestigationSchema,
  runbookRef,
  type AiEvidencePackage,
  type AiInsight,
  type AiInvestigation,
} from "./schema";

export interface CitationCheck<T> {
  value: T;
  /** Hypotheses and checks discarded because they cited an unknown id. */
  rejected: number;
}

/**
 * Keeps only hypotheses and checks whose every citation is a known id. An item
 * citing even one unknown evidence id or runbook section is discarded whole: a
 * fabricated reference means the item cannot be trusted. Every remaining
 * hypothesis cites at least one evidence id (the schema requires it).
 */
export function filterCitations(
  insight: AiInsight,
  evidenceIds: ReadonlySet<string>,
  runbookIds: ReadonlySet<string>,
): CitationCheck<AiInsight> {
  const known = (ids: readonly string[], allowed: ReadonlySet<string>) => ids.every((id) => allowed.has(id));
  const hypotheses = insight.hypotheses.filter(
    (item) => item.evidenceIds.length > 0 && known(item.evidenceIds, evidenceIds) && known(item.runbookSectionIds, runbookIds),
  );
  const nextChecks = insight.nextChecks.filter(
    (item) => known(item.evidenceIds, evidenceIds) && known(item.runbookSectionIds, runbookIds),
  );
  const unique = <T>(items: T[], key: (item: T) => string) => [...new Map(items.map((item) => [key(item), item])).values()];
  return {
    value: {
      ...insight,
      hypotheses: hypotheses.map((item) => ({ ...item, evidenceIds: unique(item.evidenceIds, String), runbookSectionIds: unique(item.runbookSectionIds, String) })),
      nextChecks,
    },
    rejected: insight.hypotheses.length - hypotheses.length + (insight.nextChecks.length - nextChecks.length),
  };
}

/** Package ids the model may cite. */
export function packageIds(pkg: AiEvidencePackage): { evidence: Set<string>; runbooks: Set<string> } {
  return {
    evidence: new Set(pkg.evidence.map((item) => item.id)),
    runbooks: new Set(pkg.runbookSections.map((section) => section.id)),
  };
}

export class AiCitationError extends Error {}

/**
 * Translates a server-checked insight back to deterministic report ids and
 * checks every citation again, this time against the incident itself. Throws
 * when no hypothesis survives.
 */
export function toInvestigation(args: {
  incident: Incident;
  built: BuiltEvidencePackage;
  insight: AiInsight;
  model: string;
  generatedAt: string;
  consentGivenAt: string;
  rejectedOnServer: number;
}): AiInvestigation {
  const { incident, built } = args;
  const { value, rejected } = filterCitations(args.insight, new Set(Object.keys(built.evidenceIds)), new Set(Object.keys(built.runbookRefs)));

  const reportEvidence = new Set(incident.evidence.map((item) => item.id));
  const reportRunbooks = new Set(incident.runbookMatches.map(runbookRef));
  const mapEvidence = (ids: readonly string[]) => ids.map((id) => built.evidenceIds[id]!);
  const mapRunbooks = (ids: readonly string[]) => ids.map((id) => built.runbookRefs[id]!);
  const inReport = (evidence: string[], runbooks: string[]) =>
    evidence.every((id) => reportEvidence.has(id)) && runbooks.every((ref) => reportRunbooks.has(ref));

  const hypotheses = value.hypotheses
    .map((item) => ({
      statement: item.statement,
      confidence: item.confidence,
      evidenceIds: mapEvidence(item.evidenceIds),
      runbookRefs: mapRunbooks(item.runbookSectionIds),
      reasoning: item.reasoning,
    }))
    .filter((item) => item.evidenceIds.length > 0 && inReport(item.evidenceIds, item.runbookRefs));
  const nextChecks = value.nextChecks
    .map((item) => ({ action: item.action, evidenceIds: mapEvidence(item.evidenceIds), runbookRefs: mapRunbooks(item.runbookSectionIds) }))
    .filter((item) => inReport(item.evidenceIds, item.runbookRefs));

  if (hypotheses.length === 0) {
    throw new AiCitationError("The AI response did not cite any evidence from this incident, so it was discarded.");
  }

  const dropped = rejected + (value.hypotheses.length - hypotheses.length) + (value.nextChecks.length - nextChecks.length);
  return AiInvestigationSchema.parse({
    incidentId: incident.id,
    kind: "ai-hypothesis",
    provider: "gemini-developer-api",
    model: args.model,
    generatedAt: args.generatedAt,
    consentGivenAt: args.consentGivenAt,
    excerpt: {
      evidenceLines: built.package.evidence.length,
      patterns: built.package.patterns.length,
      runbookSections: built.package.runbookSections.length,
      redactions: built.redactions,
    },
    summary: value.summary,
    hypotheses,
    nextChecks,
    caveats: value.caveats,
    rejectedItems: args.rejectedOnServer + dropped,
    notice: AI_NOTICE,
  } satisfies AiInvestigation);
}
