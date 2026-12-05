import { z } from "zod";
import { filterCitations, packageIds } from "@/lib/ai/citations";
import { generateInsight, GeminiError, readGeminiConfig } from "@/lib/ai/gemini";
import { requestBudget } from "@/lib/ai/rate-limit";
import { Redactor } from "@/lib/ai/redact";
import {
  AI_LIMITS,
  AiInvestigateRequestSchema,
  type AiErrorCode,
  type AiInvestigateResponse,
} from "@/lib/ai/schema";

const STATUS: Record<AiErrorCode, number> = {
  "ai-disabled": 503,
  "consent-required": 400,
  "invalid-request": 400,
  "payload-too-large": 413,
  "forbidden-origin": 403,
  "rate-limited": 429,
  "quota-exhausted": 429,
  timeout: 504,
  blocked: 502,
  "invalid-response": 502,
  upstream: 502,
};

function fail(code: AiErrorCode, message: string): Response {
  const body: AiInvestigateResponse = { ok: false, code, message };
  return Response.json(body, { status: STATUS[code], headers: { "Cache-Control": "no-store" } });
}

/**
 * Only this app's own pages may spend the free quota. Browsers send
 * `Sec-Fetch-Site` and `Origin`; both must point at this host. Client-supplied
 * forwarding headers are not trusted. (This stops other websites, not
 * non-browser clients; the feature is for local development.)
 */
function sameOrigin(request: Request): boolean {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return URL.canParse(origin) && new URL(origin).host === request.headers.get("host");
}

/** Checked before the full schema, so a missing consent gets its own error code. */
const ConsentSchema = z.object({ consent: z.literal(true) });

async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > AI_LIMITS.maxRequestBytes) return null;
  const text = await request.text();
  return new TextEncoder().encode(text).length > AI_LIMITS.maxRequestBytes ? null : text;
}

/**
 * POST /api/ai/investigate: sends one redacted incident excerpt to the Gemini
 * Developer API (free tier) and returns structured, citation-checked
 * hypotheses. Requires `consent: true` in every request.
 */
export async function POST(request: Request): Promise<Response> {
  const config = readGeminiConfig();
  if (!config) return fail("ai-disabled", "AI investigation is not configured on this server.");
  if (!sameOrigin(request)) return fail("forbidden-origin", "Requests must come from this application.");
  if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
    return fail("invalid-request", "Send the request as JSON.");
  }

  const text = await readBody(request);
  if (text === null) return fail("payload-too-large", "The excerpt is too large to send.");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail("invalid-request", "The request body is not valid JSON.");
  }
  if (!ConsentSchema.safeParse(json).success) {
    return fail("consent-required", "Explicit consent is required for each request before anything is sent to Gemini.");
  }
  const parsed = AiInvestigateRequestSchema.safeParse(json);
  if (!parsed.success) return fail("invalid-request", "The incident excerpt is not in the expected format.");

  const release = requestBudget.acquire();
  if (!release) return fail("rate-limited", "Too many AI requests from this server. Wait a minute and try again.");
  try {
    // Redact again on the server, every string field, in case a client skipped it.
    const pkg = new Redactor().deep(parsed.data.package);
    const insight = await generateInsight(config, pkg, { signal: request.signal });
    const ids = packageIds(pkg);
    const { value, rejected } = filterCitations(insight, ids.evidence, ids.runbooks);
    if (value.hypotheses.length === 0) {
      return fail("invalid-response", "The AI response did not cite any evidence from this incident, so it was discarded.");
    }
    const body: AiInvestigateResponse = {
      ok: true,
      model: config.model,
      generatedAt: new Date().toISOString(),
      insight: value,
      rejectedItems: rejected,
    };
    return Response.json(body, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof GeminiError) {
      // Status code only: never the request, response body or key.
      console.warn(`[ai] Gemini request failed: ${error.code}${error.status ? ` (HTTP ${error.status})` : ""}`);
      return fail(error.code, error.message);
    }
    console.warn("[ai] Gemini request failed unexpectedly.");
    return fail("upstream", "The AI investigation failed.");
  } finally {
    release();
  }
}
