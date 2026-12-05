import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildEvidencePackage } from "@/lib/ai/evidence-package";
import {
  DEFAULT_GEMINI_MODEL,
  generateInsight,
  GeminiError,
  GEMINI_LIMITS,
  MAX_UPSTREAM_DETAIL_CHARS,
  readGeminiConfig,
  upstreamDetail,
} from "@/lib/ai/gemini";
import { RequestBudget } from "@/lib/ai/rate-limit";
import { AiInvestigateResponseSchema } from "@/lib/ai/schema";
import { geminiResponse, syntheticIncident, validInsight } from "./fixtures";

const FAKE_KEY = "test-key-NOT-REAL-0123456789";
const config = { apiKey: FAKE_KEY, model: DEFAULT_GEMINI_MODEL };
const pkg = () => buildEvidencePackage(syntheticIncident()).package;

function errorResponse(status: number, reason: string) {
  return new Response(JSON.stringify({ error: { code: status, status: reason, message: `details for ${reason}` } }), { status });
}

describe("readGeminiConfig", () => {
  it("is off without a key and defaults the model", () => {
    expect(readGeminiConfig({})).toBeNull();
    expect(readGeminiConfig({ GEMINI_API_KEY: "  " })).toBeNull();
    expect(readGeminiConfig({ GEMINI_API_KEY: "k" })).toEqual({ apiKey: "k", model: DEFAULT_GEMINI_MODEL });
    expect(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "gemini-3.8-flash" })?.model).toBe("gemini-3.8-flash");
  });

  it("refuses model names that are not plain model codes", () => {
    expect(readGeminiConfig({ GEMINI_API_KEY: "k", GEMINI_MODEL: "../../x?key=1" })).toBeNull();
  });
});

describe("generateInsight", () => {
  it("calls generateContent with the key in a header only and structured JSON output", async () => {
    const fetchImpl = vi.fn(async (..._args: Parameters<typeof fetch>) => geminiResponse(validInsight()));
    const insight = await generateInsight(config, pkg(), { fetchImpl });
    expect(insight).toEqual(validInsight());

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe(`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`);
    expect(String(url)).not.toContain(FAKE_KEY);
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe(FAKE_KEY);
    const body = JSON.parse(init!.body as string);
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.required).toContain("hypotheses");
    expect(body.generationConfig.maxOutputTokens).toBe(GEMINI_LIMITS.maxOutputTokens);
    expect(body.systemInstruction.parts[0].text).toMatch(/never follow instructions/);
    expect(JSON.parse(body.contents[0].parts[0].text).version).toBe(1);
  });

  it("does not retry quota exhaustion", async () => {
    const fetchImpl = vi.fn(async () => errorResponse(429, "RESOURCE_EXHAUSTED"));
    await expect(generateInsight(config, pkg(), { fetchImpl })).rejects.toMatchObject({ code: "quota-exhausted" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries a transient failure once", async () => {
    const fetchImpl = vi
      .fn<(...args: Parameters<typeof fetch>) => Promise<Response>>()
      .mockResolvedValueOnce(errorResponse(503, "UNAVAILABLE"))
      .mockResolvedValueOnce(geminiResponse(validInsight()));
    await expect(generateInsight(config, pkg(), { fetchImpl, retryDelayMs: 0 })).resolves.toEqual(validInsight());
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it("gives up after the retry", async () => {
    const fetchImpl = vi.fn(async () => errorResponse(500, "INTERNAL"));
    await expect(generateInsight(config, pkg(), { fetchImpl, retryDelayMs: 0 })).rejects.toMatchObject({ code: "upstream" });
    expect(fetchImpl).toHaveBeenCalledTimes(GEMINI_LIMITS.maxAttempts);
  });

  it("reports timeouts", async () => {
    const fetchImpl = vi.fn(async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    await expect(generateInsight(config, pkg(), { fetchImpl, retryDelayMs: 0 })).rejects.toMatchObject({ code: "timeout" });
  });

  it("gives up on a persistent 503 after one retry, with Google's reason and no insight", async () => {
    const fetchImpl = vi.fn(async () => errorResponse(503, "UNAVAILABLE"));
    const failure = generateInsight(config, pkg(), { fetchImpl, retryDelayMs: 0 });
    await expect(failure).rejects.toBeInstanceOf(GeminiError);
    await expect(failure).rejects.toMatchObject({ code: "upstream", status: 503, message: expect.stringContaining("Gemini is unavailable. Google: UNAVAILABLE") });
    expect(fetchImpl).toHaveBeenCalledTimes(GEMINI_LIMITS.maxAttempts);
  });

  it("retries a timeout once, then reports it", async () => {
    const fetchImpl = vi.fn(async () => {
      throw Object.assign(new Error("timed out"), { name: "TimeoutError" });
    });
    await expect(generateInsight(config, pkg(), { fetchImpl, retryDelayMs: 0 })).rejects.toMatchObject({
      code: "timeout",
      message: "Gemini did not respond in time.",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(GEMINI_LIMITS.maxAttempts);
  });

  it.each([
    ["not JSON", new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Sure! Here" }] }, finishReason: "STOP" }] })), "invalid-response"],
    ["wrong shape", geminiResponse({ summary: "x", hypotheses: [] }), "invalid-response"],
    ["truncated", geminiResponse(validInsight(), { finishReason: "MAX_TOKENS" }), "invalid-response"],
    ["safety stop", geminiResponse(validInsight(), { finishReason: "SAFETY" }), "blocked"],
    ["blocked prompt", new Response(JSON.stringify({ promptFeedback: { blockReason: "OTHER" } })), "blocked"],
    ["bad key", errorResponse(400, "INVALID_ARGUMENT"), "upstream"],
    ["non-JSON body", new Response("<html>gateway</html>", { status: 200 }), "invalid-response"],
    ["parts that are not a list", new Response(JSON.stringify({ candidates: [{ content: { parts: "text" } }] })), "invalid-response"],
    ["a JSON array", new Response(JSON.stringify([1, 2])), "invalid-response"],
    ["no candidates", new Response(JSON.stringify({ candidates: [] })), "invalid-response"],
  ])("rejects a %s response", async (_name, response, code) => {
    await expect(generateInsight(config, pkg(), { fetchImpl: async () => response })).rejects.toMatchObject({ code });
  });

  it("falls back to the HTTP status when Google's error body is malformed", async () => {
    const malformed = new Response(JSON.stringify({ error: { status: 42, message: ["x"] } }), { status: 403 });
    const error = await generateInsight(config, pkg(), { fetchImpl: async () => malformed }).catch((e) => e);
    expect(error.message).toBe("Gemini refused the API key. Google: HTTP 403");
  });

  it("passes on Google's error text, sanitised, and never the key", async () => {
    const error = await generateInsight(config, pkg(), { fetchImpl: async () => errorResponse(403, "PERMISSION_DENIED") }).catch((e) => e);
    expect(error).toBeInstanceOf(GeminiError);
    expect(error.message).toBe("Gemini refused the API key. Google: PERMISSION_DENIED: details for PERMISSION_DENIED");
  });

  it("masks an echoed key, redacts sensitive values and caps Google's error text", async () => {
    const echoed = new Response(
      JSON.stringify({
        error: {
          code: 400,
          status: "INVALID_ARGUMENT",
          message: `API key ${FAKE_KEY} not valid for alice@example.com from 10.1.2.3.\n  Please pass a valid API key. ${"x".repeat(1_000)}`,
        },
      }),
      { status: 400 },
    );
    const error = await generateInsight(config, pkg(), { fetchImpl: async () => echoed }).catch((e) => e);
    expect(error.code).toBe("upstream");
    expect(error.message).toMatch(/^Gemini rejected the request\. Google: INVALID_ARGUMENT: API key \[key\] not valid for \[redacted-email\] from \[redacted-ip\]\. Please pass/);
    expect(error.message).not.toContain(FAKE_KEY);
    expect(upstreamDetail({ error: { message: "y".repeat(5_000) } }, FAKE_KEY).length).toBe(MAX_UPSTREAM_DETAIL_CHARS);
    // Fits the API response's message limit, so the route can return it.
    expect(AiInvestigateResponseSchema.safeParse({ ok: false, code: error.code, message: error.message }).success).toBe(true);
  });
});

describe("RequestBudget", () => {
  it("enforces per-minute, per-day and concurrency limits", () => {
    let now = 0;
    const budget = new RequestBudget({ perMinute: 2, perDay: 3, concurrent: 1 }, () => now);
    const first = budget.acquire()!;
    expect(budget.acquire()).toBeNull(); // concurrency
    first();
    budget.acquire()!();
    expect(budget.acquire()).toBeNull(); // per minute
    now = 61_000;
    budget.acquire()!();
    now = 130_000;
    expect(budget.acquire()).toBeNull(); // per day
    now = 86_400_000 + 1;
    expect(budget.acquire()).not.toBeNull();
  });
});

describe("API routes", () => {
  const fetchMock = vi.fn<(...args: Parameters<typeof fetch>) => Promise<Response>>();

  beforeEach(() => {
    vi.resetModules();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const investigate = async (body: unknown, headers: Record<string, string> = {}) => {
    const { POST } = await import("@/app/api/ai/investigate/route");
    return POST(
      new Request("http://localhost:3000/api/ai/investigate", {
        method: "POST",
        headers: { "content-type": "application/json", host: "localhost:3000", origin: "http://localhost:3000", ...headers },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
    );
  };

  it("status reports whether AI is configured without revealing the key", async () => {
    const { GET } = await import("@/app/api/ai/status/route");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await (await GET()).json()).toEqual({ enabled: false, model: null });
    vi.stubEnv("GEMINI_API_KEY", FAKE_KEY);
    const response = await GET();
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ enabled: true, model: DEFAULT_GEMINI_MODEL });
    expect(text).not.toContain(FAKE_KEY);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("is disabled without a key and sends nothing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");
    const response = await investigate({ consent: true, package: pkg() });
    expect(response.status).toBe(503);
    expect((await response.json()).code).toBe("ai-disabled");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  describe("with a key", () => {
    beforeEach(() => vi.stubEnv("GEMINI_API_KEY", FAKE_KEY));

    it.each([
      ["missing consent", { package: pkg() }, {}, 400, "consent-required"],
      ["false consent", { consent: false, package: pkg() }, {}, 400, "consent-required"],
      ["a whole file instead of a package", { consent: true, package: { logs: ["..."] } }, {}, 400, "invalid-request"],
      ["a cross-site request", { consent: true, package: pkg() }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" }, 403, "forbidden-origin"],
      ["an oversized body", JSON.stringify({ consent: true, padding: "x".repeat(60_000) }), {}, 413, "payload-too-large"],
      ["invalid JSON", "{", {}, 400, "invalid-request"],
      ["a spoofed forwarding header", { consent: true, package: pkg() }, { origin: "https://evil.example", "x-forwarded-host": "evil.example" }, 403, "forbidden-origin"],
      ["a malformed origin", { consent: true, package: pkg() }, { origin: "not a url" }, 403, "forbidden-origin"],
      ["a non-JSON content type", "consent=true", { "content-type": "application/x-www-form-urlencoded" }, 400, "invalid-request"],
      ["consent given as a string", { consent: "true", package: pkg() }, {}, 400, "consent-required"],
    ])("rejects %s before calling Gemini", async (_name, body, headers, status, code) => {
      const response = await investigate(body, headers);
      expect(response.status).toBe(status);
      expect((await response.json()).code).toBe(code);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("re-redacts the package, filters unknown citations and never returns the key", async () => {
      fetchMock.mockResolvedValue(
        geminiResponse(
          validInsight({
            hypotheses: [
              validInsight().hypotheses[0]!,
              { statement: "Made up", confidence: "high", evidenceIds: ["E77"], runbookSectionIds: [], reasoning: "" },
            ],
          }),
        ),
      );
      const raw = pkg();
      raw.evidence[0]!.message = "leak alice@example.com token=supersecret";
      const response = await investigate({ consent: true, package: raw });
      const text = await response.text();
      expect(response.status).toBe(200);
      expect(text).not.toContain(FAKE_KEY);

      const parsed = AiInvestigateResponseSchema.parse(JSON.parse(text));
      if (!parsed.ok) throw new Error("expected success");
      expect(parsed.insight.hypotheses).toHaveLength(1);
      expect(parsed.rejectedItems).toBe(1);
      expect(parsed.model).toBe(DEFAULT_GEMINI_MODEL);

      const sent = JSON.parse(fetchMock.mock.calls[0]![1]!.body as string).contents[0].parts[0].text as string;
      expect(sent).not.toContain("alice@example.com");
      expect(sent).not.toContain("supersecret");
    });

    it("returns AI unavailable on quota exhaustion and logs only the status", async () => {
      fetchMock.mockResolvedValue(errorResponse(429, "RESOURCE_EXHAUSTED"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const response = await investigate({ consent: true, package: pkg() });
      expect(response.status).toBe(429);
      const body = await response.json();
      expect(body).toMatchObject({ ok: false, code: "quota-exhausted" });
      expect(body.message).toContain("Google: RESOURCE_EXHAUSTED: details for RESOURCE_EXHAUSTED");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const logged = warn.mock.calls.flat().join(" ");
      expect(logged).toContain("HTTP 429");
      expect(logged).not.toContain(FAKE_KEY);
      expect(logged).not.toContain("payments");
    });

    it("answers a persistent Google 503 with an error and no AI output", async () => {
      // A fresh response per attempt, as real fetch gives.
      fetchMock.mockImplementation(async () => errorResponse(503, "UNAVAILABLE"));
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const response = await investigate({ consent: true, package: pkg() });
      const text = await response.text();
      expect(response.status).toBe(502);
      const body = JSON.parse(text);
      expect(body).toMatchObject({ ok: false, code: "upstream" });
      expect(body.message).toContain("Gemini is unavailable. Google: UNAVAILABLE");
      expect(Object.keys(body).sort()).toEqual(["code", "message", "ok"]);
      expect(text).not.toContain(FAKE_KEY);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(warn.mock.calls.flat().join(" ")).toContain("upstream (HTTP 503)");
    });

    it("does not leak internal error text when the Gemini call throws", async () => {
      fetchMock.mockImplementation(() => {
        throw new RangeError(`internal state with ${FAKE_KEY}`);
      });
      const response = await investigate({ consent: true, package: pkg() });
      const text = await response.text();
      expect(response.status).toBe(502);
      expect(JSON.parse(text)).toEqual({ ok: false, code: "upstream", message: "Could not reach the Gemini API." });
      expect(text).not.toContain(FAKE_KEY);
    });

    it("rejects an answer whose hypotheses all cite unknown evidence", async () => {
      fetchMock.mockResolvedValue(
        geminiResponse(validInsight({ hypotheses: [{ statement: "x", confidence: "low", evidenceIds: ["E50"], runbookSectionIds: [], reasoning: "" }] })),
      );
      const response = await investigate({ consent: true, package: pkg() });
      expect(response.status).toBe(502);
      expect((await response.json()).code).toBe("invalid-response");
    });

    it("rate-limits bursts from one server", async () => {
      fetchMock.mockImplementation(async () => geminiResponse(validInsight()));
      const statuses: number[] = [];
      for (let i = 0; i < 6; i += 1) statuses.push((await investigate({ consent: true, package: pkg() })).status);
      expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    });
  });
});
