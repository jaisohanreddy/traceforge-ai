
export type LogSeverity =
  | "critical"
  | "error"
  | "warn"
  | "info"
  | "debug"
  | "unknown";

export interface ParsedEvent {
  id: string;
  sourceFile: string;
  lineNumber: number;
  timestamp: string | null;
  severity: LogSeverity;
  service: string;
  message: string;
}

function extractTimestamp(line: string): string | null {
  const match = line.match(
    /\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?\b/,
  );

  if (!match) return null;

  const date = new Date(match[0]);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function extractSeverity(line: string): LogSeverity {
  const match = line.match(
    /\b(critical|fatal|emergency|alert|error|err|warning|warn|info|debug|trace)\b/i,
  );

  if (!match) return "unknown";

  const value = match[1]!.toLowerCase();

  if (["critical", "fatal", "emergency", "alert"].includes(value)) {
    return "critical";
  }

  if (["error", "err"].includes(value)) return "error";
  if (["warning", "warn"].includes(value)) return "warn";
  if (value === "info") return "info";
  return "debug";
}

function extractService(line: string, filename: string): string {
  const match = line.match(
    /\b(?:service|component|app|application|pod)=["']?([a-zA-Z0-9_.-]+)/i,
  );

  if (match?.[1]) return match[1];

  return filename.replace(/\.[^.]+$/, "") || "unknown-service";
}

export function parseLogFile(
  filename: string,
  content: string,
): ParsedEvent[] {
  return content.split(/\r?\n/).flatMap((line, index) => {
    const message = line.trim();

    if (!message) return [];

    return [
      {
        id: `${filename}:${index + 1}`,
        sourceFile: filename,
        lineNumber: index + 1,
        timestamp: extractTimestamp(message),
        severity: extractSeverity(message),
        service: extractService(message, filename),
        message,
      },
    ];
  });
}
