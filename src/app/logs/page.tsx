import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { FileDropzone } from "@/components/upload/FileDropzone";
import { INTAKE_CONFIG } from "@/lib/schemas/intake";

export const metadata: Metadata = { title: "System logs · TRACEFORGE AI" };

const FORMATS = [
  ["Plain text", "ISO-8601 or YYYY/MM/DD timestamps, level words such as ERROR / [warn] / level=error, service=name fields."],
  ["JSON lines", "Fields such as time/ts/@timestamp, level/severity (including pino numeric levels), service, msg/message."],
  ["Google Cloud Logging", "JSON exports from Logs Explorer or gcloud logging read (arrays or one entry per line); severity, timestamp, resource labels and httpRequest are understood."],
  ["Syslog", "RFC 3164 and RFC 5424; the year of RFC 3164 entries is inferred and flagged."],
  ["Web access logs", "Common/Combined Log Format; 5xx responses are errors, 429 is a warning."],
] as const;

export default function LogsPage() {
  const config = INTAKE_CONFIG["system-log"];
  return (
    <div className="space-y-8">
      <header className="border-b border-line pb-6">
        <p className="eyebrow">Telemetry intake</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-fg">System logs</h1>
        <p className="mt-1 max-w-2xl text-sm text-fg-2">
          Stage application, container, syslog, web server or Cloud Logging output. Formats are detected
          per line, so mixed files work.
        </p>
      </header>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <FileDropzone kind="system-log" title="System logs" subtitle={`Accepts ${config.acceptedExtensions.join(", ")}.`} headingLevel="h2" />
        <Card className="h-fit p-5">
          <h2 className="text-sm font-semibold text-fg">Supported formats</h2>
          <dl className="mt-3 space-y-3 text-xs">
            {FORMATS.map(([name, detail]) => (
              <div key={name}>
                <dt className="font-semibold text-fg">{name}</dt>
                <dd className="mt-0.5 leading-relaxed text-fg-2">{detail}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-fg-muted">
            ANSI colour codes are stripped. Timestamps without a timezone are read as UTC and flagged in the report.
          </p>
        </Card>
      </div>
    </div>
  );
}
