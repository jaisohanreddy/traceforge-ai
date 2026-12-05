import type { Incident } from "@/lib/analysis/report-schema";
import { AiCitationError, toInvestigation } from "./citations";
import type { BuiltEvidencePackage } from "./evidence-package";
import {
  AiInvestigateResponseSchema,
  AiStatusSchema,
  type AiErrorCode,
  type AiInvestigateRequest,
  type AiInvestigation,
  type AiStatus,
} from "./schema";

/** Browser side of the optional AI investigation. Talks only to this app's own API routes. */

const DISABLED: AiStatus = { enabled: false, model: null };
let statusRequest: Promise<AiStatus> | null = null;

/**
 * Whether the server has AI configured. A successful answer is cached for the
 * page's lifetime and shared by concurrent callers; a failure means "off" for
 * now but is not cached, so a transient error does not hide the feature until
 * the page is reloaded.
 */
export function fetchAiStatus(fetchImpl: typeof fetch = fetch): Promise<AiStatus> {
  statusRequest ??= (async () => {
    try {
      const response = await fetchImpl("/api/ai/status", { cache: "no-store" });
      const parsed = response.ok ? AiStatusSchema.safeParse(await response.json()) : null;
      if (parsed?.success) return parsed.data;
    } catch {
      // Treated as "off" below.
    }
    statusRequest = null;
    return DISABLED;
  })();
  return statusRequest;
}

/** Test hook. */
export function resetAiStatusCache(): void {
  statusRequest = null;
}

export class AiRequestError extends Error {
  constructor(
    readonly code: AiErrorCode | "network" | "citations",
    message: string,
  ) {
    super(message);
  }
}

/**
 * Sends one consented, redacted excerpt and returns an investigation whose
 * every citation has been checked against `incident`.
 */
export async function requestAiInvestigation(args: {
  incident: Incident;
  built: BuiltEvidencePackage;
  consentGivenAt: string;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<AiInvestigation> {
  const body: AiInvestigateRequest = { consent: true, package: args.built.package };
  let response: Response;
  try {
    response = await (args.fetchImpl ?? fetch)("/api/ai/investigate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: args.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (args.signal?.aborted) throw error;
    throw new AiRequestError("network", "Could not reach the server.");
  }

  let json: unknown = null;
  try {
    json = await response.json();
  } catch {
    // Handled below.
  }
  const parsed = AiInvestigateResponseSchema.safeParse(json);
  if (!parsed.success) throw new AiRequestError("invalid-response", `The server returned an unexpected response (HTTP ${response.status}).`);
  if (!parsed.data.ok) throw new AiRequestError(parsed.data.code, parsed.data.message);

  try {
    return toInvestigation({
      incident: args.incident,
      built: args.built,
      insight: parsed.data.insight,
      model: parsed.data.model,
      generatedAt: parsed.data.generatedAt,
      consentGivenAt: args.consentGivenAt,
      rejectedOnServer: parsed.data.rejectedItems,
    });
  } catch (error) {
    if (error instanceof AiCitationError) throw new AiRequestError("citations", error.message);
    throw new AiRequestError("invalid-response", "The AI response could not be validated.");
  }
}
