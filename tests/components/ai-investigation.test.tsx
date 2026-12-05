// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IncidentPanel } from "@/components/workflow/report/IncidentPanel";
import { WorkspaceProvider } from "@/context/WorkspaceContext";
import { resetAiStatusCache } from "@/lib/ai/client";
import type { AiInvestigateResponse } from "@/lib/ai/schema";
import { syntheticIncident, validInsight } from "../ai/fixtures";
import { expectNoAxeViolations } from "./helpers";

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function serve(status: { enabled: boolean }, investigate?: { status: number; body: AiInvestigateResponse }) {
  fetchMock.mockImplementation(async (input) => {
    if (String(input) === "/api/ai/status") {
      return Response.json({ enabled: status.enabled, model: status.enabled ? "gemini-3.5-flash-lite" : null });
    }
    if (String(input) === "/api/ai/investigate" && investigate) return Response.json(investigate.body, { status: investigate.status });
    throw new Error(`unexpected request ${String(input)}`);
  });
}

const investigateCalls = () => fetchMock.mock.calls.filter(([input]) => String(input) === "/api/ai/investigate");

function renderPanel() {
  return render(
    <WorkspaceProvider>
      <IncidentPanel incident={syntheticIncident()} runbooksProvided />
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  resetAiStatusCache();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("AI-assisted investigation", () => {
  it("is absent when the server has no Gemini key", async () => {
    serve({ enabled: false });
    renderPanel();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole("heading", { name: "AI-assisted investigation" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Probable cause" })).toBeTruthy();
  });

  it("sends nothing until the user reviews the redacted excerpt and consents, for each request", async () => {
    serve(
      { enabled: true },
      { status: 200, body: { ok: true, model: "gemini-3.5-flash-lite", generatedAt: "2026-12-05T12:00:00.000Z", insight: validInsight(), rejectedItems: 0 } },
    );
    const { container } = renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Review what would be sent" }));

    const send = screen.getByRole("button", { name: "Send to Gemini" }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    fireEvent.click(send);
    expect(investigateCalls()).toHaveLength(0);

    const excerpt = screen.getByLabelText("Redacted excerpt").textContent!;
    for (const secret of ["alice@example.com", "10.20.30.40", "hunter2", "pa55word", "synthetic-payments.log"]) {
      expect(excerpt).not.toContain(secret);
    }
    expect(screen.getByText(/Redaction is pattern-based and can miss sensitive data/)).toBeTruthy();
    expect(screen.getByText(/Google may use what you send to improve its products/)).toBeTruthy();
    await expectNoAxeViolations(container);

    fireEvent.click(screen.getByLabelText(/I agree to send this redacted excerpt/));
    fireEvent.click(send);
    await screen.findByText("AI confidence: medium");

    expect(investigateCalls()).toHaveLength(1);
    const body = JSON.parse(investigateCalls()[0]![1]!.body as string);
    expect(body.consent).toBe(true);
    expect(JSON.stringify(body)).not.toContain("hunter2");

    // AI output is labelled and kept apart from the deterministic findings.
    const section = screen.getByRole("region", { name: "AI-assisted investigation" });
    expect(within(section).getByText("AI hypothesis")).toBeTruthy();
    expect(within(section).getByText(/Unverified: confirm against the cited evidence/)).toBeTruthy();
    const links = within(section).getAllByRole("link", { name: /Evidence 1 \(synthetic-payments\.log:1\)/ });
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["#evidence-1", "#evidence-1"]);
    expect(screen.getByText("Likely explanation")).toBeTruthy();

    // Consent covers one request: asking again starts unticked.
    fireEvent.click(within(section).getByRole("button", { name: "Ask again" }));
    expect((screen.getByLabelText(/I agree to send/) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole("button", { name: "Send to Gemini" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows AI unavailable on quota exhaustion and keeps the deterministic report", async () => {
    serve(
      { enabled: true },
      { status: 429, body: { ok: false, code: "quota-exhausted", message: "The Gemini free-tier quota or rate limit has been reached. Try again later." } },
    );
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Review what would be sent" }));
    fireEvent.click(screen.getByLabelText(/I agree to send/));
    fireEvent.click(screen.getByRole("button", { name: "Send to Gemini" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/AI unavailable/);
    expect(alert.textContent).toMatch(/free-tier quota/);
    expect(alert.textContent).toMatch(/deterministic findings on this page are unaffected/);
    expect(screen.getByRole("heading", { name: "Probable cause" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recommended next action" })).toBeTruthy();
  });

  it.each([
    ["Google is unavailable", 502, { ok: false, code: "upstream", message: "Gemini is unavailable. Google: UNAVAILABLE: The model is overloaded." }],
    ["Gemini times out", 504, { ok: false, code: "timeout", message: "Gemini did not respond in time." }],
  ] as const)("shows AI unavailable when %s, adds no AI output and keeps the deterministic report", async (_case, status, body) => {
    serve({ enabled: true }, { status, body });
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Review what would be sent" }));
    fireEvent.click(screen.getByLabelText(/I agree to send/));
    fireEvent.click(screen.getByRole("button", { name: "Send to Gemini" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/AI unavailable/);
    expect(alert.textContent).toContain(body.message);
    expect(alert.textContent).toMatch(/deterministic findings on this page are unaffected/);
    expect(investigateCalls()).toHaveLength(1);
    // Nothing AI-generated is shown when the request fails (the "AI hypothesis"
    // tag labels the section itself, so it is present either way).
    const section = screen.getByRole("region", { name: "AI-assisted investigation" });
    expect(within(section).queryByText(/AI confidence/)).toBeNull();
    expect(within(section).queryByText(validInsight().summary)).toBeNull();
    expect(within(section).queryByRole("link", { name: /Evidence/ })).toBeNull();
    expect(within(section).queryByRole("button", { name: "Ask again" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Probable cause" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Recommended next action" })).toBeTruthy();
  });

  it("discards an answer citing evidence that is not in the report", async () => {
    serve(
      { enabled: true },
      {
        status: 200,
        body: {
          ok: true,
          model: "gemini-3.5-flash-lite",
          generatedAt: "2026-12-05T12:00:00.000Z",
          insight: validInsight({ hypotheses: [{ statement: "x", confidence: "high", evidenceIds: ["E99"], runbookSectionIds: [], reasoning: "" }] }),
          rejectedItems: 0,
        },
      },
    );
    renderPanel();
    fireEvent.click(await screen.findByRole("button", { name: "Review what would be sent" }));
    fireEvent.click(screen.getByLabelText(/I agree to send/));
    fireEvent.click(screen.getByRole("button", { name: "Send to Gemini" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/did not cite any evidence/);
  });
});
