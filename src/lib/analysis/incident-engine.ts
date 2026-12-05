
import { z } from "zod";
import { parseLogFile } from "./parser";
import { detectAnomalies } from "./anomaly-detector";
import { correlateAnomalies } from "./correlator";
import {
  matchRunbooks,
  type RunbookInput,
} from "./runbook-matcher";

const EvidenceSchema = z.object({
  sourceFile: z.string(),
  lineNumber: z.number().int().positive(),
  message: z.string(),
  anomalyType: z.string(),
});

const RemediationSchema = z.object({
  step: z.string(),
  sourceFile: z.string(),
  lineNumber: z.number().int().positive(),
});

const IncidentSchema = z.object({
  id: z.string(),
  service: z.string(),
  severity: z.enum(["critical", "high", "medium"]),
  title: z.string(),
  probableCause: z.string(),
  summary: z.string(),
  evidenceStrength: z.enum(["low", "medium", "high"]),
  evidence: z.array(EvidenceSchema),
  runbookMatches: z.array(
    z.object({
      filename: z.string(),
      heading: z.string(),
      startLine: z.number(),
      endLine: z.number(),
      score: z.number(),
      matchedTerms: z.array(z.string()),
    }),
  ),
  remediation: z.array(RemediationSchema),
  limitations: z.array(z.string()),
});

export const IncidentReportSchema = z.object({
  generatedAt: z.string(),
  analysisMethod: z.literal("deterministic"),
  totalEvents: z.number().int().nonnegative(),
  totalAnomalies: z.number().int().nonnegative(),
  incidents: z.array(IncidentSchema),
});

export type IncidentReport = z.infer<typeof IncidentReportSchema>;

export interface AnalysisInput {
  logs: { name: string; content: string }[];
  runbooks: RunbookInput[];
}

function getSeverity(
  types: string[],
): "critical" | "high" | "medium" {
  if (types.includes("critical-error")) return "critical";

  if (
    types.includes("timeout") ||
    types.includes("repeated-failure")
  ) {
    return "high";
  }

  return "medium";
}

function getEvidenceStrength(
  evidenceCount: number,
  runbookMatchCount: number,
): "low" | "medium" | "high" {
  if (evidenceCount >= 4 && runbookMatchCount > 0) return "high";
  if (evidenceCount >= 2) return "medium";
  return "low";
}

function extractRemediation(
  matches: ReturnType<typeof matchRunbooks>,
  runbooks: RunbookInput[],
) {
  const steps: {
    step: string;
    sourceFile: string;
    lineNumber: number;
  }[] = [];

  for (const match of matches) {
    const runbook = runbooks.find(
      (item) => item.name === match.filename,
    );

    if (!runbook) continue;

    const lines = runbook.content.split(/\r?\n/);

    for (
      let index = match.startLine - 1;
      index < Math.min(match.endLine, lines.length);
      index++
    ) {
      const line = lines[index]?.trim() ?? "";

      const actionable = line.match(
        /^(?:[-*+]|\d+[.)])\s+(.+)$/,
      );

      if (!actionable?.[1]) continue;

      steps.push({
        step: actionable[1].trim(),
        sourceFile: match.filename,
        lineNumber: index + 1,
      });
    }
  }

  const unique = new Map<string, (typeof steps)[number]>();

  for (const step of steps) {
    const key = `${step.sourceFile}:${step.lineNumber}`;
    unique.set(key, step);
  }

  return Array.from(unique.values()).slice(0, 8);
}

export function analyzeWorkspace(
  input: AnalysisInput,
): IncidentReport {
  const events = input.logs.flatMap((log) =>
    parseLogFile(log.name, log.content),
  );

  const anomalies = detectAnomalies(events);
  const groups = correlateAnomalies(anomalies);

  const incidents = groups.map((group) => {
    const types = group.anomalies.map((item) => item.type);

    const uniqueEvents = Array.from(
      new Map(
        group.anomalies.map((item) => [
          item.event.id,
          item.event,
        ]),
      ).values(),
    );

    const matches = matchRunbooks(group, input.runbooks);

    const severity = getSeverity(types);

    const evidence = uniqueEvents.map((event) => ({
      sourceFile: event.sourceFile,
      lineNumber: event.lineNumber,
      message: event.message,
      anomalyType:
        group.anomalies.find(
          (item) => item.event.id === event.id,
        )?.type ?? "related-event",
    }));

    const probableCause = matches.length > 0
      ? `Possible ${group.service} failure related to: ${matches[0]!.matchedTerms.join(", ")}. This is a hypothesis based on log evidence and runbook similarity, not a confirmed root cause.`
      : `Anomalous activity was detected in ${group.service}, but no matching runbook was found. The root cause remains undetermined.`;

    const remediation = extractRemediation(matches, input.runbooks);

    return {
      id: group.id,
      service: group.service,
      severity,
      title: `${group.service} incident detected`,
      probableCause,
      summary:
        `${group.eventCount} distinct log event(s) contributed to this ` +
        `investigation. ${group.anomalies.length} anomaly signal(s) were detected.`,
      evidenceStrength: getEvidenceStrength(
        evidence.length,
        matches.length,
      ),
      evidence,
      runbookMatches: matches.map((match) => ({
        filename: match.filename,
        heading: match.heading,
        startLine: match.startLine,
        endLine: match.endLine,
        score: match.score,
        matchedTerms: match.matchedTerms,
      })),
      remediation,
      limitations: [
        "Analysis uses deterministic rules, not an LLM.",
        "Events are grouped by service; grouping does not prove causation.",
        "Probable causes are hypotheses and require human verification.",
        "Remediation steps are extracted from uploaded runbooks; verify them before execution.",
        ...(remediation.length === 0
          ? ["No actionable numbered or bulleted steps were extracted from the matched runbooks."]
          : []),
      ],
    };
  });

  return IncidentReportSchema.parse({
    generatedAt: new Date().toISOString(),
    analysisMethod: "deterministic",
    totalEvents: events.length,
    totalAnomalies: anomalies.length,
    incidents,
  });
}
