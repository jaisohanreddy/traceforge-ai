import { z } from "zod";
import { AiInvestigationSchema, type AiInvestigation } from "@/lib/ai/schema";
import { IncidentReportSchema, runbookRef, type IncidentReport } from "@/lib/analysis/report-schema";

/**
 * The report as exported: the deterministic report, plus the AI investigations
 * the user consented to, when there are any. The AI layer builds on the
 * deterministic contract, never the other way round, and every AI citation
 * must resolve to evidence or a runbook match of the same incident.
 */
export const ExportedReportSchema = IncidentReportSchema.extend({
  aiInvestigations: z.array(AiInvestigationSchema).optional(),
}).superRefine((report, ctx) => {
  for (const [index, investigation] of (report.aiInvestigations ?? []).entries()) {
    const path = ["aiInvestigations", index];
    const incident = report.incidents.find((item) => item.id === investigation.incidentId);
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

export type ExportedReport = z.infer<typeof ExportedReportSchema>;

/**
 * Attaches AI investigations to a deterministic report and validates the
 * result. Investigations for incidents that are not in the report are dropped.
 * Without investigations the report is returned unchanged.
 */
export function withAiInvestigations(report: IncidentReport, investigations: readonly AiInvestigation[] = []): ExportedReport {
  if (investigations.length === 0) return report;
  const known = new Set(report.incidents.map((incident) => incident.id));
  return ExportedReportSchema.parse({ ...report, aiInvestigations: investigations.filter((item) => known.has(item.incidentId)) });
}
