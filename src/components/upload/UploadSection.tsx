import { FileDropzone } from "./FileDropzone";

export function UploadSection() {
  return (
    <section aria-labelledby="intake-heading" className="space-y-4">
      <div>
        <p className="eyebrow">Evidence intake</p>
        <h2 id="intake-heading" className="mt-0.5 text-lg font-semibold text-fg">Stage logs and runbooks</h2>
        <p className="mt-1 max-w-2xl text-sm text-fg-2">
          Files are validated (extension, size, UTF-8 text, no binary content, duplicates) and kept in
          this browser tab only. Changing the inputs clears the current report.
        </p>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <FileDropzone
          kind="system-log"
          title="System logs"
          subtitle="Plain text, JSON lines, syslog, web access logs or Google Cloud Logging exports."
        />
        <FileDropzone
          kind="markdown-runbook"
          title="Markdown runbooks"
          subtitle="Playbooks with headings such as Investigation, Mitigation and Rollback."
        />
      </div>
    </section>
  );
}
