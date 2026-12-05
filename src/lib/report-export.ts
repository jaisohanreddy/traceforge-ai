import type { AiInvestigation } from "@/lib/ai/schema";
import { withAiInvestigations, type ExportedReport } from "@/lib/exported-report";
import { reportToMarkdown } from "@/lib/report-markdown";
import type { IncidentReport } from "@/types/incident";

export type ReportFormat = "json" | "markdown";

const EXTENSION: Record<ReportFormat, string> = { json: "json", markdown: "md" };

export function reportFileName(report: IncidentReport, format: ReportFormat = "json"): string {
  const stamp = report.generatedAt.replace(/[:.]/g, "-");
  return `traceforge-report-${stamp}.${EXTENSION[format]}`;
}

/** Serialises the validated report; both formats come from the same object. */
export function serializeReport(report: ExportedReport, format: ReportFormat): { body: string; type: string } {
  return format === "json"
    ? { body: `${JSON.stringify(report, null, 2)}\n`, type: "application/json" }
    : { body: reportToMarkdown(report), type: "text/markdown;charset=utf-8" };
}

/** Downloads the report as pretty-printed JSON or readable Markdown. */
export function downloadReport(
  report: IncidentReport,
  format: ReportFormat = "json",
  investigations: readonly AiInvestigation[] = [],
): void {
  const { body, type } = serializeReport(withAiInvestigations(report, investigations), format);
  const blob = new Blob([body], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(report, format);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke after the click has been processed (immediate revocation can cancel
  // the download in some browsers).
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
