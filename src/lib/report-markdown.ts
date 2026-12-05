import { formatDuration, formatUtcDateTime, formatUtcTime } from "@/lib/format";
import { systemHealth } from "@/lib/health";
import type { AiInvestigation } from "@/lib/ai/schema";
import type { ExportedReport } from "@/lib/exported-report";
import type { ActionKind, Incident } from "@/types/incident";

/**
 * Human-readable Markdown rendering of a validated report. Every statement is
 * taken from the report object, so the readable export always matches the
 * JSON export and the screen.
 */

const ACTION_TITLES: Record<ActionKind, string> = {
  investigation: "Investigate",
  remediation: "Remediate",
  rollback: "Roll back",
  general: "Other runbook steps",
};

/** Inline code that survives backticks inside log text. */
function code(text: string): string {
  const single = text.replace(/\s*\n\s*/g, " ");
  const longestRun = Math.max(0, ...(single.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longestRun + 1);
  const pad = single.startsWith("`") || single.endsWith("`") ? " " : "";
  return `${fence}${pad}${single}${pad}${fence}`;
}

/** Plain text safe inside a Markdown table cell or paragraph. */
function text(value: string): string {
  return value.replace(/\s*\n\s*/g, " ").replace(/([\\|*_<>[\]#])/g, "\\$1");
}

function aiSection(investigation: AiInvestigation): string[] {
  const lines: string[] = [
    "### AI-assisted hypotheses (unverified)",
    "",
    `> ${text(investigation.notice)}`,
    "",
    `Generated ${formatUtcDateTime(investigation.generatedAt)} by ${code(investigation.model)} (Gemini Developer API) from a redacted excerpt the user chose to send: ${investigation.excerpt.evidenceLines} evidence lines, ${investigation.excerpt.patterns} patterns, ${investigation.excerpt.runbookSections} runbook sections, ${investigation.excerpt.redactions} values redacted.${investigation.rejectedItems > 0 ? ` ${investigation.rejectedItems} items citing unknown evidence were discarded.` : ""}`,
    "",
    text(investigation.summary),
    "",
  ];
  investigation.hypotheses.forEach((item, index) => {
    lines.push(`${index + 1}. **${text(item.statement)}** (AI confidence: ${item.confidence})`);
    if (item.reasoning) lines.push(`   - Reasoning: ${text(item.reasoning)}`);
    lines.push(`   - Cites: ${[...item.evidenceIds, ...item.runbookRefs].map(code).join(", ")}`);
  });
  lines.push("");
  if (investigation.nextChecks.length > 0) {
    lines.push("**Suggested checks (AI):**", "");
    for (const check of investigation.nextChecks) {
      const cites = [...check.evidenceIds, ...check.runbookRefs];
      lines.push(`- ${text(check.action)}${cites.length > 0 ? ` (${cites.map(code).join(", ")})` : ""}`);
    }
    lines.push("");
  }
  if (investigation.caveats.length > 0) {
    lines.push("**AI caveats:**", "");
    for (const caveat of investigation.caveats) lines.push(`- ${text(caveat)}`);
    lines.push("");
  }
  return lines;
}

function incidentSection(incident: Incident, investigation?: AiInvestigation): string[] {
  const lines: string[] = [];
  const services = incident.services.map((service) => service.service).join(", ");
  lines.push(`## ${incident.id} · ${incident.severity.toUpperCase()} · ${text(incident.title)}`, "");
  lines.push(
    `- **Primary service:** ${text(incident.primaryService)}`,
    `- **Services affected:** ${text(services)}`,
    `- **First seen:** ${incident.timed ? formatUtcDateTime(incident.firstSeen) : "no timestamps"}`,
    `- **Last seen:** ${incident.timed ? formatUtcDateTime(incident.lastSeen) : "no timestamps"}`,
    `- **Duration:** ${formatDuration(incident.firstSeen, incident.lastSeen)}`,
    `- **Relevant events:** ${incident.anomalousEventCount} anomalous (${incident.signalCount} signals)`,
    `- **Evidence strength:** ${incident.evidenceStrength}`,
    "",
  );

  lines.push("### Probable cause", "", "**Inferred explanation** (rule-based, not verified):", "", `> ${text(incident.hypothesis)}`, "");
  lines.push("**Detected facts:**", "");
  for (const reason of [...incident.severityReasons, ...incident.evidenceStrengthReasons]) lines.push(`- ${text(reason)}`);
  lines.push("");

  if (investigation) lines.push(...aiSection(investigation));

  lines.push("### Recommended actions", "");
  const kinds = (Object.keys(ACTION_TITLES) as ActionKind[]).filter((kind) => incident.actions[kind].length > 0);
  if (kinds.length === 0) {
    lines.push("No runbook steps matched this incident. Start from the evidence below.", "");
  } else {
    lines.push("Quoted verbatim from the uploaded runbooks. Review before running anything.", "");
    for (const kind of kinds) {
      lines.push(`**${ACTION_TITLES[kind]}**`, "");
      incident.actions[kind].forEach((action, index) => {
        lines.push(`${index + 1}. ${text(action.text)} (${code(`${action.sourceFile}:${action.lineNumber}`)})`);
        if (action.command) lines.push(`   - Command: ${code(action.command)}`);
      });
      lines.push("");
    }
  }

  lines.push("### Runbook references", "");
  if (incident.runbookMatches.length === 0) {
    lines.push("No runbook section matched this incident.", "");
  } else {
    for (const match of incident.runbookMatches) {
      lines.push(
        `- ${text(match.heading)}: ${code(`${match.filename}:${match.startLine}-${match.endLine}`)} (${Math.round(match.score * 100)}% term coverage; shared terms: ${match.matchedTerms.map(code).join(", ")})`,
      );
    }
    lines.push("");
  }

  lines.push("### Timeline (UTC)", "", "| Time | Service | Level | Event | Source |", "| --- | --- | --- | --- | --- |");
  for (const entry of incident.timeline) {
    lines.push(
      `| ${entry.timestamp ? formatUtcTime(entry.timestamp) : "—"} | ${text(entry.service)} | ${entry.kind === "context" ? "context" : entry.severity} | ${text(entry.summary)} | ${code(`${entry.sourceFile}:${entry.lineNumber}`)} |`,
    );
  }
  lines.push("");

  lines.push(
    `### Evidence (${incident.evidence.length}${incident.evidenceTruncated ? ` of ${incident.anomalousEventCount}` : ""})`,
    "",
  );
  for (const item of incident.evidence) {
    lines.push(`- ${code(`${item.sourceFile}:${item.lineNumber}`)} · ${text(item.service)} · ${item.severity} · ${item.timestamp ? `${formatUtcTime(item.timestamp)} UTC` : "no timestamp"}`);
    lines.push(`  ${code(item.message)}`);
  }
  lines.push("", "### Limitations", "");
  for (const limitation of incident.limitations) lines.push(`- ${text(limitation)}`);
  lines.push("");
  return lines;
}

export function reportToMarkdown(report: ExportedReport): string {
  const health = systemHealth(report);
  const { summary } = report;
  const lines: string[] = [
    "# TRACEFORGE AI · Investigation report",
    "",
    `Generated ${formatUtcDateTime(report.generatedAt)} by deterministic, rule-based analysis (no AI model). Report schema ${report.schemaVersion}.`,
    "",
    ...(report.aiInvestigations?.length
      ? [
          `AI-assisted hypotheses were requested for ${report.aiInvestigations.length === 1 ? "1 incident" : `${report.aiInvestigations.length} incidents`} and are shown in sections marked "unverified". They do not change the deterministic findings.`,
          "",
        ]
      : []),
    "## System health",
    "",
    `**${health.headline}.** ${health.detail}`,
    "",
    `- **Events analysed:** ${summary.totalEvents} (${summary.anomalousEvents} anomalous)`,
    `- **Log window:** ${summary.timeRange ? `${formatUtcDateTime(summary.timeRange.start)} to ${formatUtcDateTime(summary.timeRange.end)}` : "no timestamps found"}`,
  ];
  if (summary.eventsWithoutTimestamp > 0) lines.push(`- **Events without a timestamp:** ${summary.eventsWithoutTimestamp}`);
  if (summary.eventsWithAssumedTimezone > 0) lines.push(`- **Timestamps read as UTC (no zone given):** ${summary.eventsWithAssumedTimezone}`);
  lines.push("", "## Inputs", "");
  for (const log of report.inputs.logs) {
    lines.push(`- Log ${code(log.name)}: ${log.events} events${log.contentHash ? `, ${log.hashAlgorithm} ${code(log.contentHash)}` : ""}`);
  }
  for (const runbook of report.inputs.runbooks) {
    lines.push(`- Runbook ${code(runbook.name)}: ${runbook.sections} sections${runbook.contentHash ? `, ${runbook.hashAlgorithm} ${code(runbook.contentHash)}` : ""}`);
  }
  if (report.inputs.runbooks.length === 0) lines.push("- No runbooks were provided, so no actions could be recommended.");
  lines.push("");

  if (report.incidents.length === 0) {
    lines.push("## Incidents", "", "None detected.", "");
  }
  for (const incident of report.incidents) {
    lines.push(...incidentSection(incident, report.aiInvestigations?.find((item) => item.incidentId === incident.id)));
  }
  return `${lines.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd()}\n`;
}
