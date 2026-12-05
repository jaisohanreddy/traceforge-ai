import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { FileDropzone } from "@/components/upload/FileDropzone";

export const metadata: Metadata = { title: "Runbooks · TRACEFORGE AI" };

export default function RunbooksPage() {
  return (
    <div className="space-y-8">
      <header className="border-b border-line pb-6">
        <p className="eyebrow">Operational knowledge</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">Markdown runbooks</h1>
        <p className="mt-1 max-w-2xl text-sm text-fg-2">
          Runbook sections are matched to incidents by shared, distinctive terms, and their steps are
          quoted with exact line citations.
        </p>
      </header>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FileDropzone kind="markdown-runbook" title="Markdown runbooks" subtitle="Accepts .md files." headingLevel="h2" />
        <Card className="h-fit p-5">
          <h2 className="text-sm font-semibold text-fg">Writing runbooks that match well</h2>
          <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-fg-2">
            <li>Use one heading per failure mode, naming the service and symptom (e.g. “Connection Pool Exhaustion”).</li>
            <li>Under it, use procedural headings: Investigation, Mitigation / Remediation, Rollback. Steps are grouped by these.</li>
            <li>Write steps as list items starting with a verb. A fenced code block right after a step is shown as its command.</li>
            <li>A section must share at least 2 distinctive terms and 20% term coverage with an incident to be cited.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
