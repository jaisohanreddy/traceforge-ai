import { Card } from "@/components/ui/Card";
import { FileDropzone } from "@/components/upload/FileDropzone";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";

export default function RunbooksPage() {
  const config = INTAKE_CONFIG["markdown-runbook"];

  return (
    <div className="space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
          Operational Knowledge
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Markdown Runbooks
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Stage service runbooks and recovery playbooks so triage findings can
          map directly to remediation steps.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FileDropzone
          kind="markdown-runbook"
          title="Markdown Runbooks"
          subtitle="Operational playbooks, rollback procedures, and escalation guides."
          tone="lavender"
        />

        <Card className="h-fit p-5">
          <h2 className="text-xs font-semibold tracking-[0.04em] text-[var(--text-muted)] uppercase">
            Runbook Guidelines
          </h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            <li>
              Keep service names, alert signatures, and rollback commands in
              clear Markdown headings.
            </li>
            <li>
              Accepted extensions:{" "}
              {config.acceptedExtensions.map((ext, idx) => (
                <span key={ext}>
                  {idx > 0 ? ", " : ""}
                  <code className="rounded bg-[var(--bg-sidebar)] px-1 py-0.5 font-mono text-[11px]">
                    {ext}
                  </code>
                </span>
              ))}{" "}
              (up to {config.maxSizeLabel} per file).
            </li>
            <li>
              Runbook matching will activate in the AI triage engine milestone.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
