import type { ArtifactKind } from "@/types/incident";

export interface DemoFile {
  kind: ArtifactKind;
  name: string;
  type: string;
}

/**
 * A bundled sample scenario served from `public/demo`. Files are loaded
 * through the normal upload validation path; nothing is pre-computed.
 */
export const DEMO_SCENARIO = {
  title: "Checkout outage, 5 Dec 2026",
  description:
    "A database connection pool exhausts and cascades through orders, payments, checkout and a Cloud Run API gateway; hours later an auth signing-key rotation fails.",
  files: [
    { kind: "system-log", name: "checkout-platform.log", type: "text/plain" },
    { kind: "system-log", name: "payment-errors.log", type: "text/plain" },
    { kind: "system-log", name: "cloud-run-gateway.json", type: "application/json" },
    { kind: "markdown-runbook", name: "connection-pool-exhaustion.md", type: "text/markdown" },
    { kind: "markdown-runbook", name: "database-runbook.md", type: "text/markdown" },
    { kind: "markdown-runbook", name: "auth-signing-keys.md", type: "text/markdown" },
  ],
} as const satisfies { title: string; description: string; files: readonly DemoFile[] };

export async function fetchDemoFiles(
  fetcher: typeof fetch = fetch,
): Promise<{ kind: ArtifactKind; file: File }[]> {
  return Promise.all(
    DEMO_SCENARIO.files.map(async (entry) => {
      const response = await fetcher(`/demo/${entry.name}`);
      if (!response.ok) {
        throw new Error(`Could not load demo file ${entry.name} (HTTP ${response.status}).`);
      }
      const text = await response.text();
      return { kind: entry.kind, file: new File([text], entry.name, { type: entry.type }) };
    }),
  );
}
