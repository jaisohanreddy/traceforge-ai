"use client";

import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { CheckCircleOutlineIcon, IncidentPulseIcon } from "@/components/ui/Icons";
import { useWorkspace } from "@/context/WorkspaceContext";

/**
 * Explains why no incidents are shown, distinguishing "nothing staged",
 * "not analysed yet" and "analysed: no anomalies found".
 */
export function EmptyIncidentState({ showIntakeLinks = false }: { showIntakeLinks?: boolean }) {
  const { logFiles, report, analysis } = useWorkspace();

  let title: string;
  let body: string;
  let icon = <IncidentPulseIcon className="h-5 w-5" />;

  if (report && report.incidents.length === 0) {
    title = "No anomalies detected";
    body = `${report.summary.totalEvents.toLocaleString("en-US")} events were analysed and none were logged at warning or worse with timeout, error or repetition signals. TRACEFORGE does not invent incidents.`;
    icon = <CheckCircleOutlineIcon className="h-5 w-5" />;
  } else if (analysis.status === "running") {
    title = "Analysis in progress";
    body = "Incidents will appear here as soon as the analysis finishes.";
  } else if (logFiles.length > 0) {
    title = "Ready to analyse";
    body = "Logs are staged. Run the analysis to detect anomalies, correlate them in time and match runbooks.";
  } else {
    title = "No incidents triaged yet";
    body = "Stage system logs (and optionally Markdown runbooks), or load the demo scenario, then run the analysis.";
  }

  return (
    <Card className="px-6 py-10 text-center sm:px-10">
      <div className="mx-auto flex max-w-xl flex-col items-center">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-line-strong bg-inset text-accent">
          {icon}
        </span>
        <p className="mt-4 text-lg font-semibold text-fg">{title}</p>
        <p className="mt-2 text-sm leading-relaxed text-fg-2">{body}</p>
        {showIntakeLinks && !report && (
          <p className="mt-4 text-sm text-fg-2">
            Go to the{" "}
            <Link href="/" className="font-medium text-accent underline underline-offset-4 hover:text-fg">
              overview
            </Link>{" "}
            to stage files, run the analysis or load the demo scenario.
          </p>
        )}
      </div>
    </Card>
  );
}
