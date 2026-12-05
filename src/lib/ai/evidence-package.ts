import { runbookRef, type Incident } from "@/lib/analysis/report-schema";
import { Redactor } from "./redact";
import { AI_LIMITS, AiEvidencePackageSchema, type AiEvidencePackage } from "./schema";

export interface BuiltEvidencePackage {
  package: AiEvidencePackage;
  /** Package id (E1…) → deterministic evidence id (`<file>:<line>`). */
  evidenceIds: Record<string, string>;
  /** Package id (R1…) → deterministic runbook reference (`<file>:<start>-<end>`). */
  runbookRefs: Record<string, string>;
  redactions: number;
  bytes: number;
}

/**
 * Builds the compact, redacted excerpt of one incident that may be sent to the
 * AI provider. Only fields of the deterministic report are used, never whole
 * uploaded files. File names are replaced by opaque ids (E1, P1, R1), so
 * neither file names nor line numbers leave the browser; the id maps stay here
 * and translate citations back.
 */
export function buildEvidencePackage(incident: Incident): BuiltEvidencePackage {
  const redactor = new Redactor();
  const t = (value: string, max: number = AI_LIMITS.textChars) => redactor.text(value, max);

  const patternIds = new Map<string, string>();
  const patterns = incident.patterns.slice(0, AI_LIMITS.maxPatterns).map((pattern, index) => {
    const id = `P${index + 1}`;
    patternIds.set(pattern.id, id);
    return { id, service: t(pattern.service), template: t(pattern.template, AI_LIMITS.templateChars), occurrences: pattern.occurrences };
  });

  const evidenceIds: Record<string, string> = {};
  const evidence = incident.evidence.slice(0, AI_LIMITS.maxEvidence).map((item, index) => {
    const id = `E${index + 1}`;
    evidenceIds[id] = item.id;
    return {
      id,
      service: t(item.service),
      severity: item.severity,
      timestamp: item.timestamp,
      signals: item.signals,
      patternId: patternIds.get(item.patternId) ?? null,
      message: t(item.message, AI_LIMITS.messageChars),
    };
  });

  const runbookRefs: Record<string, string> = {};
  const runbookSections = incident.runbookMatches.slice(0, AI_LIMITS.maxRunbookSections).map((match, index) => {
    const id = `R${index + 1}`;
    runbookRefs[id] = runbookRef(match);
    const steps = [...incident.actions.investigation, ...incident.actions.remediation, ...incident.actions.rollback, ...incident.actions.general]
      .filter((action) => action.sourceFile === match.filename && action.lineNumber >= match.startLine && action.lineNumber <= match.endLine)
      .slice(0, AI_LIMITS.maxStepsPerSection)
      .map((action) => t(action.text, AI_LIMITS.templateChars));
    return { id, heading: t(match.heading), sectionKind: match.sectionKind, score: match.score, steps };
  });

  const pkg = AiEvidencePackageSchema.parse({
    version: 1,
    incident: {
      title: t(incident.title),
      severity: incident.severity,
      primaryService: t(incident.primaryService),
      services: incident.services.slice(0, AI_LIMITS.maxServices).map((service) => ({
        name: t(service.service),
        anomalousEvents: service.anomalousEvents,
        maxSeverity: service.maxSeverity,
      })),
      timed: incident.timed,
      firstSeen: incident.firstSeen,
      lastSeen: incident.lastSeen,
      anomalousEventCount: incident.anomalousEventCount,
      evidenceStrength: incident.evidenceStrength,
      severityReasons: incident.severityReasons.slice(0, AI_LIMITS.maxReasons).map((reason) => t(reason)),
      // The engine's hypothesis names runbook files; those names are replaced by section ids.
      deterministicHypothesis: t(stripFileNames(incident), AI_LIMITS.hypothesisChars),
    },
    evidence,
    patterns,
    runbookSections,
  } satisfies AiEvidencePackage);

  const bytes = new TextEncoder().encode(JSON.stringify(pkg)).length;
  if (bytes > AI_LIMITS.maxPackageBytes) {
    throw new Error("This incident's excerpt is too large to send.");
  }
  return { package: pkg, evidenceIds, runbookRefs, redactions: redactor.count, bytes };
}

function stripFileNames(incident: Incident): string {
  let text = incident.hypothesis;
  incident.runbookMatches.slice(0, AI_LIMITS.maxRunbookSections).forEach((match, index) => {
    text = text.split(match.filename).join(`runbook section R${index + 1}`);
  });
  for (const match of incident.runbookMatches) text = text.split(match.filename).join("a runbook");
  return text;
}
