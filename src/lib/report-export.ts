import type { IncidentReport } from "@/types/incident";

export function reportFileName(report: IncidentReport): string {
  const stamp = report.generatedAt.replace(/[:.]/g, "-");
  return `traceforge-report-${stamp}.json`;
}

/** Downloads the validated report as pretty-printed JSON. */
export function downloadReport(report: IncidentReport): void {
  const blob = new Blob([`${JSON.stringify(report, null, 2)}\n`], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = reportFileName(report);
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke after the click has been processed (immediate revocation can cancel
  // the download in some browsers).
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
