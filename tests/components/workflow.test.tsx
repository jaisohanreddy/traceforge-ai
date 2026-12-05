// @vitest-environment jsdom
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Workflow } from "@/components/workflow/Workflow";
import { demoFile, expectNoAxeViolations, renderWithWorkspace } from "./helpers";

/** The demo journey fetches and validates six files; allow for a loaded CI runner. */
const SLOW = { timeout: 5_000 };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function upload(label: RegExp, files: File[]) {
  fireEvent.change(screen.getByLabelText(label), { target: { files } });
}

async function startWorkflow() {
  const view = renderWithWorkspace(<Workflow />);
  fireEvent.click(screen.getByRole("button", { name: "Get started" }));
  const heading = await screen.findByRole("heading", { level: 1, name: "Upload system logs" });
  await waitFor(() => expect(document.activeElement).toBe(heading));
  return view;
}

/** Waits until `name` has a validated tile (not just a pending one). */
async function validated(name: string) {
  await waitFor(() => {
    const tile = screen.getByText(name, { selector: "p" }).closest("li")!;
    expect(within(tile).getByText("Validated")).toBeTruthy();
  });
}

function button(name: string | RegExp) {
  return screen.getByRole("button", { name }) as HTMLButtonElement;
}

describe("Welcome", () => {
  it("shows only the product name, tagline, one sentence and a single call to action", async () => {
    const { container } = renderWithWorkspace(<Workflow />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("TRACEFORGE AI");
    expect(screen.getByText("From noisy logs to actionable intelligence.")).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByRole("navigation")).toBeNull();
    await expectNoAxeViolations(container);
  });
});

describe("Guided workflow", () => {
  it("takes a user from logs to an investigation report and back to a new analysis", async () => {
    const { container } = await startWorkflow();

    // Step 1: logs. Continue stays disabled until a log is validated.
    expect(button("Continue").disabled).toBe(true);
    upload(/choose log files/i, [
      demoFile("payment-errors.log"),
      demoFile("checkout-platform.log"),
      demoFile("cloud-run-gateway.json", "application/json"),
      new File(["a,b\n"], "data.csv", { type: "text/csv" }),
    ]);
    const list = await screen.findByRole("list", { name: "Log files" });
    await waitFor(() => expect(within(list).getAllByText("Validated")).toHaveLength(3));
    expect(within(list).getByText("data.csv")).toBeTruthy();
    expect(within(list).getByText(/Not added: Unsupported file format/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("3 log files added. 1 file not added.");
    expect(screen.getByRole("heading", { level: 2, name: "3 log files ready" })).toBeTruthy();
    await expectNoAxeViolations(container);

    fireEvent.click(button("Dismiss message about data.csv"));
    expect(within(list).queryByText("data.csv")).toBeNull();

    // The stepper only offers steps whose prerequisites are met.
    const steps = screen.getByRole("navigation", { name: "Workflow steps" });
    expect(within(steps).getByText(/current step/).closest("[aria-current]")?.textContent).toContain("Logs");
    expect(within(steps).queryByRole("button", { name: /Report/ })).toBeNull();

    // Step 2: runbooks, which are optional and say so.
    fireEvent.click(button("Continue"));
    await screen.findByRole("heading", { level: 1, name: "Add your runbooks" });
    expect(button("Continue without runbooks").disabled).toBe(false);
    expect(screen.getByText(/the report cannot recommend actions/)).toBeTruthy();
    upload(/choose runbook files/i, [
      demoFile("connection-pool-exhaustion.md", "text/markdown"),
      demoFile("auth-signing-keys.md", "text/markdown"),
    ]);
    await screen.findByRole("heading", { level: 2, name: "2 runbooks ready" });
    fireEvent.click(screen.getByText("auth-signing-keys.md", { selector: "summary span" }).closest("summary")!);
    expect(screen.getByLabelText("First lines of auth-signing-keys.md").textContent).toContain("# Token Signing Key Unavailable");
    fireEvent.click(button("Continue"));

    // Step 3: review and analyze.
    await screen.findByRole("heading", { level: 1, name: "Ready to analyze" });
    expect(screen.getByText(/3 files ·/)).toBeTruthy();
    expect(screen.getByText(/2 runbooks ·/)).toBeTruthy();
    fireEvent.click(button("Analyze"));

    // Step 3b: analysis progress, driven by real engine events.
    await screen.findByRole("heading", { level: 1, name: "Analysis complete" });
    const progress = screen.getByRole("progressbar", { name: "Analysis progress" });
    expect(progress.getAttribute("aria-valuenow")).toBe("100");
    const stages = screen.getByRole("list", { name: "Analysis stages" });
    expect(within(stages).getAllByText(/\(complete\)/)).toHaveLength(6);
    expect(within(stages).getByText(/31 events/)).toBeTruthy();
    expect(screen.getByText(/Analysis complete: 2 incidents found/)).toBeTruthy();
    await expectNoAxeViolations(container);
    fireEvent.click(button("View report"));

    // Step 4: the report answers the four questions first.
    const reportHeading = await screen.findByRole("heading", { level: 1, name: "Investigation report" });
    await waitFor(() => expect(document.activeElement).toBe(reportHeading));
    expect(screen.getByRole("heading", { level: 2, name: "Critical problems found" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Incidents (2)" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Critical failures in auth" })).toBeTruthy();
    const cause = screen.getByRole("heading", { level: 3, name: "Probable cause" }).closest("section")!;
    expect(within(cause).getByText("Detected")).toBeTruthy();
    expect(within(cause).getByText("Inferred")).toBeTruthy();
    expect(within(cause).getByText(/not a confirmed root cause/)).toBeTruthy();
    const next = screen.getByRole("heading", { level: 3, name: "Recommended next action" }).closest("section")!;
    // The headline step comes first; the collapsed full plan lists every step, this one included.
    const [headline] = within(next).getAllByText("Check the active signing key version referenced by the auth service configuration.");
    expect(headline!.tagName).toBe("P");
    expect(within(next).getAllByText("auth-signing-keys.md")[0]!.closest("p")?.textContent).toMatch(/Quoted from auth-signing-keys\.md, line \d+/);
    await expectNoAxeViolations(container);

    // Selecting another incident shows its own evidence and timeline.
    fireEvent.click(screen.getByRole("button", { name: /Timeouts in payments and 4 other services/ }));
    expect(screen.getByRole("heading", { level: 2, name: "Timeouts in payments and 4 other services" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Timeouts in payments/ }).getAttribute("aria-current")).toBe("true");
    const firstEvidence = document.getElementById("evidence-1")!;
    expect(within(firstEvidence).getByText("payment-errors.log:1")).toBeTruthy();
    fireEvent.click(within(firstEvidence).getByText(/View payment-errors.log around line 1/).closest("summary")!);
    expect(within(firstEvidence).getByText(/Cited line 1:/)).toBeTruthy();
    expect(screen.getByText("kubectl rollout undo deploy/orders")).toBeTruthy();

    // The timeline can be narrowed to one service and restored.
    const filters = screen.getByRole("group", { name: "Filter timeline by service" });
    const total = Number(within(filters).getByText(/timeline events\.$/).textContent!.match(/^(\d+)/)![1]);
    fireEvent.click(within(filters).getByRole("button", { name: "payments" }));
    const summary = within(filters).getByText(/^Showing \d+ of \d+ timeline events for payments\.$/).textContent!;
    const [, shown, of] = summary.match(/Showing (\d+) of (\d+)/)!.map(Number);
    expect(of).toBe(total);
    expect(shown).toBeLessThan(total);
    const timeline = screen.getByRole("heading", { level: 3, name: "Timeline" }).closest("section")!;
    timeline.querySelectorAll("ol > li").forEach((row) => expect(row.textContent).toContain("payments"));
    fireEvent.click(within(filters).getByRole("button", { name: "All services" }));
    expect(timeline.querySelectorAll("ol > li")).toHaveLength(total);
    await expectNoAxeViolations(container);

    // Start again: files and report are cleared.
    fireEvent.click(button("New analysis"));
    await screen.findByRole("heading", { level: 1, name: "Upload system logs" });
    expect(screen.queryByRole("list", { name: "Log files" })).toBeNull();
    expect(button("Continue").disabled).toBe(true);
  });

  it("replaces a file only when the replacement is valid", async () => {
    await startWorkflow();
    upload(/choose log files/i, [demoFile("payment-errors.log")]);
    await validated("payment-errors.log");

    fireEvent.click(button("Replace payment-errors.log"));
    upload(/choose a replacement file/i, [new File([new Uint8Array([0, 1, 2])], "bad.log")]);
    expect(await screen.findByText(/Not added: Binary content detected.*payment-errors\.log was kept\./)).toBeTruthy();
    expect(screen.getByText("payment-errors.log")).toBeTruthy();

    fireEvent.click(button("Replace payment-errors.log"));
    upload(/choose a replacement file/i, [new File(["2026-12-05T10:00:00Z ERROR service=api boom\n"], "api.log")]);
    await validated("api.log");
    expect(screen.queryByText("payment-errors.log")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Replaced payment-errors.log with api.log.");

    fireEvent.click(button("Remove api.log"));
    expect(screen.queryByText("api.log")).toBeNull();
    expect(button("Continue").disabled).toBe(true);
  });

  it("states plainly when no problems are found and recommends nothing", async () => {
    await startWorkflow();
    upload(/choose log files/i, [new File(["2026-12-05T10:00:00Z INFO service=api healthy\n"], "healthy.log")]);
    await validated("healthy.log");
    fireEvent.click(button("Continue"));
    await screen.findByRole("heading", { level: 1, name: "Add your runbooks" });
    fireEvent.click(button("Continue without runbooks"));
    await screen.findByRole("heading", { level: 1, name: "Ready to analyze" });
    expect(screen.getByText(/None\. Incidents will be detected, but no actions can be recommended\./)).toBeTruthy();
    fireEvent.click(button("Analyze"));
    fireEvent.click(await screen.findByRole("button", { name: "View report" }));
    await screen.findByRole("heading", { level: 1, name: "Investigation report" });
    expect(screen.getByRole("heading", { level: 2, name: "No problems detected" })).toBeTruthy();
    expect(screen.getByText(/it does not invent incidents/)).toBeTruthy();
  });

  it("loads the demo through normal validation and opens the report automatically", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(await demoFile(url.replace("/demo/", "")).text(), { status: 200 })),
    );
    await startWorkflow();
    fireEvent.click(button("Try with demo files"));
    const list = await screen.findByRole("list", { name: "Log files" }, SLOW);
    await waitFor(() => expect(within(list).getAllByText("Validated")).toHaveLength(3), SLOW);
    expect(screen.queryByRole("button", { name: "Try with demo files" })).toBeNull();
    // The logs validate before the demo's runbooks, and Continue stays disabled
    // until the whole demo has loaded: wait for that, as a user would.
    await screen.findByText("Demo loaded: 6 files validated.", {}, SLOW);
    expect(button("Continue").disabled).toBe(false);

    fireEvent.click(button("Continue"));
    await screen.findByRole("heading", { level: 2, name: "3 runbooks ready" }, SLOW);
    fireEvent.click(button("Continue"));
    fireEvent.click(await screen.findByRole("button", { name: "Analyze" }, SLOW));
    // No click needed: the finished screen hands off to the report on its own.
    expect(await screen.findByRole("heading", { level: 1, name: "Investigation report" }, SLOW)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Incidents (2)" })).toBeTruthy();
  }, 15_000);

  it("explains a demo that cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    await startWorkflow();
    fireEvent.click(button("Try with demo files"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/HTTP 500/);
  });

  it("exports the displayed report as readable Markdown and as JSON", async () => {
    const blobs: Blob[] = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (blob: Blob) => (blobs.push(blob), "blob:x"), revokeObjectURL: () => {} }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    await startWorkflow();
    upload(/choose log files/i, [demoFile("payment-errors.log")]);
    await validated("payment-errors.log");
    fireEvent.click(button("Continue"));
    fireEvent.click(await screen.findByRole("button", { name: "Continue without runbooks" }));
    fireEvent.click(await screen.findByRole("button", { name: "Analyze" }));
    fireEvent.click(await screen.findByRole("button", { name: "View report" }));
    await screen.findByRole("heading", { level: 1, name: "Investigation report" });

    fireEvent.click(button("Download report"));
    fireEvent.click(button("Export JSON"));
    expect(blobs.map((blob) => blob.type)).toEqual(["text/markdown;charset=utf-8", "application/json"]);
    const markdown = await blobs[0]!.text();
    const json = JSON.parse(await blobs[1]!.text());
    expect(markdown).toContain(`## ${json.incidents[0].id} · ${json.incidents[0].severity.toUpperCase()} · ${json.incidents[0].title}`);
    expect(screen.getByRole("heading", { level: 2, name: json.incidents[0].title })).toBeTruthy();
    expect(screen.getByText("JSON report downloaded.")).toBeTruthy();
  });
});
