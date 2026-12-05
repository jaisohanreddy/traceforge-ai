import { Card } from "@/components/ui/Card";
import { FileDropzone } from "@/components/upload/FileDropzone";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";

export default function LogsPage() {
  const config = INTAKE_CONFIG["system-log"];

  return (
    <div className="space-y-8">
      <header className="border-b border-[var(--border-hairline)] pb-6">
        <p className="text-xs font-medium tracking-[0.04em] text-[var(--text-muted)] uppercase">
          Telemetry Intake
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          System Log Files
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Stage application logs, stack traces, and plain-text event streams for
          upcoming triage runs.
        </p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <FileDropzone
          kind="system-log"
          title="System Log Files"
          subtitle="Application logs, container stdout, or plain-text event streams."
          tone="blue"
        />

        <Card className="h-fit p-5">
          <h2 className="text-xs font-semibold tracking-[0.04em] text-[var(--text-muted)] uppercase">
            Intake Notes
          </h2>
          <ul className="mt-3 space-y-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            <li>
              Files are validated locally using strict Zod schemas and UTF-8
              text integrity checks before staging.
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
              Parsing and anomaly clustering will run once the AI triage engine
              is integrated.
            </li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
