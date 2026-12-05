import { readGeminiConfig } from "@/lib/ai/gemini";
import type { AiStatus } from "@/lib/ai/schema";

// Reflects the runtime environment, never a value frozen at build time.
export const dynamic = "force-dynamic";

/** Whether the optional AI investigation is configured. Never reveals the key. */
export async function GET(): Promise<Response> {
  const config = readGeminiConfig();
  const status: AiStatus = { enabled: config !== null, model: config?.model ?? null };
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
