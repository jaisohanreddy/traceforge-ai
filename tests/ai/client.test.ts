import { afterEach, describe, expect, it, vi } from "vitest";
import { AiRequestError, fetchAiStatus, requestAiInvestigation, resetAiStatusCache } from "@/lib/ai/client";
import { buildEvidencePackage } from "@/lib/ai/evidence-package";
import { syntheticIncident, validInsight } from "./fixtures";

afterEach(() => resetAiStatusCache());

describe("fetchAiStatus", () => {
  it("caches a successful answer and shares it between callers", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ enabled: true, model: "gemini-3.8-flash" }));
    const [first, second] = await Promise.all([fetchAiStatus(fetchImpl), fetchAiStatus(fetchImpl)]);
    expect(first).toEqual({ enabled: true, model: "gemini-3.8-flash" });
    expect(second).toBe(first);
    await fetchAiStatus(fetchImpl);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a network error", async () => Promise.reject(new TypeError("offline"))],
    ["a server error", async () => new Response("", { status: 500 })],
    ["an unexpected body", async () => Response.json({ enabled: "yes" })],
  ])("reports AI as off after %s, without caching the failure", async (_name, failing) => {
    expect(await fetchAiStatus(vi.fn(failing))).toEqual({ enabled: false, model: null });
    // A later check succeeds: one transient failure must not hide the feature for good.
    expect(await fetchAiStatus(vi.fn(async () => Response.json({ enabled: true, model: "m" })))).toEqual({ enabled: true, model: "m" });
  });
});

describe("requestAiInvestigation", () => {
  const incident = syntheticIncident();
  const built = buildEvidencePackage(incident);
  const send = (fetchImpl: typeof fetch, signal?: AbortSignal) =>
    requestAiInvestigation({ incident, built, consentGivenAt: "2026-12-05T12:00:00.000Z", fetchImpl, signal });

  it("sends consent with the redacted package and returns report-id citations", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      Response.json({ ok: true, model: "gemini-3.8-flash", generatedAt: "2026-12-05T12:00:01.000Z", insight: validInsight(), rejectedItems: 0 }),
    );
    const investigation = await send(fetchImpl);
    const body = JSON.parse(fetchImpl.mock.calls[0]![1]!.body as string);
    expect(body).toEqual({ consent: true, package: built.package });
    expect(investigation.hypotheses[0]!.evidenceIds[0]).toBe(incident.evidence[0]!.id);
  });

  it.each([
    ["the server cannot be reached", async () => Promise.reject(new TypeError("offline")), "network"],
    ["the server answers with HTML", async () => new Response("<html>", { status: 502 }), "invalid-response"],
    ["the server reports quota exhaustion", async () => Response.json({ ok: false, code: "quota-exhausted", message: "Quota." }, { status: 429 }), "quota-exhausted"],
  ])("fails with a typed error when %s", async (_name, fetchImpl, code) => {
    await expect(send(vi.fn(fetchImpl))).rejects.toMatchObject({ code });
    await expect(send(vi.fn(fetchImpl))).rejects.toBeInstanceOf(AiRequestError);
  });

  it("passes a cancellation through unchanged", async () => {
    const controller = new AbortController();
    controller.abort();
    const aborted = new DOMException("Aborted", "AbortError");
    await expect(send(vi.fn(async () => Promise.reject(aborted)), controller.signal)).rejects.toBe(aborted);
  });
});
