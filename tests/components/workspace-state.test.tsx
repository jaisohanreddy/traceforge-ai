// @vitest-environment jsdom
import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyzingStep, REPORT_HANDOFF_MS } from "@/components/workflow/AnalyzingStep";
import { useWorkspace, WorkspaceProvider } from "@/context/WorkspaceContext";
import type { ProgressListener } from "@/lib/analysis/stages";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { ingestFiles, readAndValidateTextFile } from "@/lib/ingestion";
import type { IncidentReport } from "@/types/incident";
import { demoFile } from "./helpers";

/**
 * The worker transport is replaced by a controllable deferred so the tests can
 * interleave user actions with an in-flight analysis deterministically.
 */
const pending: Array<{
  resolve: (report: IncidentReport) => void;
  reject: (error: unknown) => void;
  input: Parameters<typeof analyzeWorkspace>[0];
  onProgress?: ProgressListener;
  signal?: AbortSignal;
}> = [];
vi.mock("@/lib/analysis/run-analysis", () => ({
  // Ignores its signal on purpose: a late result must still be discarded by the context itself.
  runAnalysis: (input: Parameters<typeof analyzeWorkspace>[0], _now?: Date, onProgress?: ProgressListener, signal?: AbortSignal) =>
    new Promise<IncidentReport>((resolve, reject) => pending.push({ resolve, reject, input, onProgress, signal })),
}));

afterEach(() => {
  pending.length = 0;
});

const wrapper = ({ children }: { children: ReactNode }) => <WorkspaceProvider>{children}</WorkspaceProvider>;

function settle(index = 0) {
  const call = pending[index]!;
  call.resolve(analyzeWorkspace(call.input, { now: new Date("2026-12-05T12:00:00Z") }));
}

describe("WorkspaceContext single source of truth", () => {
  it("discards a result that finishes after the inputs changed, so stale reports never appear", async () => {
    const { result } = renderHook(() => useWorkspace(), { wrapper });
    await act(async () => {
      await result.current.addArtifacts("system-log", [demoFile("payment-errors.log"), demoFile("checkout-platform.log")]);
    });

    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    expect(result.current.analysis.status).toBe("running");

    // The user removes a file while the worker is still running.
    const removed = result.current.logFiles.find((item) => item.name === "checkout-platform.log")!;
    act(() => result.current.removeArtifact("system-log", removed.id));
    expect(pending[0]!.signal?.aborted).toBe(true);

    await act(async () => {
      settle();
      expect(await run).toBeNull();
    });
    expect(result.current.report).toBeNull();
    expect(result.current.analysis.status).toBe("idle");
  });

  it("reports analysis failures as an error state with the engine's message", async () => {
    const { result } = renderHook(() => useWorkspace(), { wrapper });
    await act(async () => {
      await result.current.addArtifacts("system-log", [demoFile("payment-errors.log")]);
    });
    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    await act(async () => {
      pending[0]!.reject(new Error("Report failed schema validation."));
      expect(await run).toBeNull();
    });
    expect(result.current.analysis).toEqual({
      status: "error",
      message: "Report failed schema validation.",
      progress: { completed: {}, running: null },
    });
    expect(result.current.report).toBeNull();
  });

  it("does nothing without logs, and clearing a channel clears the report and its source lines", async () => {
    const { result } = renderHook(() => useWorkspace(), { wrapper });
    await act(async () => {
      expect(await result.current.runAnalysis()).toBeNull();
    });
    expect(pending).toHaveLength(0);

    await act(async () => {
      await result.current.addArtifacts("system-log", [demoFile("payment-errors.log")]);
    });
    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    await act(async () => {
      settle();
      await run;
    });
    expect(result.current.report?.summary.incidents).toBe(1);
    expect(result.current.getSourceLines("payment-errors.log")?.length).toBeGreaterThan(0);

    act(() => result.current.clearArtifacts("system-log"));
    expect(result.current.logFiles).toEqual([]);
    expect(result.current.report).toBeNull();
    expect(result.current.getSourceLines("payment-errors.log")).toBeNull();
  });

  it("refuses to be used outside its provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    function Orphan() {
      useWorkspace();
      return null;
    }
    expect(() => render(<Orphan />)).toThrow(/within a WorkspaceProvider/);
  });
});

describe("WorkspaceContext workflow actions", () => {
  async function staged() {
    const hook = renderHook(() => useWorkspace(), { wrapper });
    await act(async () => {
      await hook.result.current.addArtifacts("system-log", [demoFile("payment-errors.log")]);
    });
    return hook;
  }

  it("starts one run however many times Analyze is pressed", async () => {
    const { result } = await staged();
    let first!: Promise<IncidentReport | null>;
    let second!: Promise<IncidentReport | null>;
    act(() => {
      first = result.current.runAnalysis();
      second = result.current.runAnalysis();
    });
    expect(second).toBe(first);
    expect(pending).toHaveLength(1);
    await act(async () => {
      settle();
      await first;
    });
    expect(result.current.report?.summary.incidents).toBe(1);
  });

  it("cancels a run so its late result is ignored, and allows a fresh run", async () => {
    const { result } = await staged();
    act(() => void result.current.runAnalysis());
    act(() => result.current.cancelAnalysis());
    expect(result.current.analysis.status).toBe("idle");
    expect(pending[0]!.signal?.aborted).toBe(true);
    await act(async () => settle(0));
    expect(result.current.report).toBeNull();

    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    expect(pending).toHaveLength(2);
    expect(pending[1]!.signal?.aborted).toBe(false);
    await act(async () => {
      settle(1);
      await run;
    });
    expect(result.current.report).not.toBeNull();
  });

  it("treats the AbortError of a cancelled run as a cancellation, not a failure", async () => {
    const { result } = await staged();
    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    act(() => result.current.cancelAnalysis());
    await act(async () => {
      pending[0]!.reject(new DOMException("The analysis was cancelled.", "AbortError"));
      expect(await run).toBeNull();
    });
    expect(result.current.analysis.status).toBe("idle");
    expect(result.current.report).toBeNull();
  });

  it("records only progress the engine reported, and keeps it after completion", async () => {
    const { result } = await staged();
    let run!: Promise<IncidentReport | null>;
    act(() => {
      run = result.current.runAnalysis();
    });
    act(() => {
      pending[0]!.onProgress?.({ stage: "validate", status: "running", fraction: 0 });
      pending[0]!.onProgress?.({ stage: "validate", status: "done", elapsedMs: 2, detail: "1 log file, 0 runbooks" });
      pending[0]!.onProgress?.({ stage: "parse", status: "running", fraction: 0, detail: "payment-errors.log" });
    });
    expect(result.current.analysis).toEqual({
      status: "running",
      progress: {
        completed: { validate: { elapsedMs: 2, detail: "1 log file, 0 runbooks" } },
        running: { stage: "parse", fraction: 0, detail: "payment-errors.log" },
      },
    });
    await act(async () => {
      settle();
      await run;
    });
    expect(result.current.lastProgress?.completed.validate?.elapsedMs).toBe(2);
  });

  it("replaces a file in place only when the replacement validates, and resets everything", async () => {
    const { result } = await staged();
    await act(async () => {
      await result.current.addArtifacts("system-log", [demoFile("checkout-platform.log")]);
    });
    const [first] = result.current.logFiles;
    await act(async () => {
      const rejected = await result.current.replaceArtifact("system-log", first!.id, new File([""], "empty.log"));
      expect(rejected.rejected[0]?.reason).toMatch(/empty/);
    });
    expect(result.current.logFiles.map((item) => item.name)).toEqual(["payment-errors.log", "checkout-platform.log"]);

    await act(async () => {
      await result.current.replaceArtifact("system-log", first!.id, demoFile("payment-errors.log"));
    });
    expect(result.current.logFiles.map((item) => item.name)).toEqual(["payment-errors.log", "checkout-platform.log"]);
    expect(result.current.logFiles[0]!.id).not.toBe(first!.id);

    act(() => result.current.resetWorkspace());
    expect(result.current.logFiles).toEqual([]);
    expect(result.current.runbooks).toEqual([]);
    expect(result.current.report).toBeNull();
  });
});

describe("AnalyzingStep", () => {
  function Harness({ onReady }: { onReady: (api: ReturnType<typeof useWorkspace>) => void }) {
    onReady(useWorkspace());
    return <AnalyzingStep onComplete={() => {}} onBack={() => {}} />;
  }

  it("shows honest partial progress, then a failure with the stage it stopped at and a working retry", async () => {
    let api!: ReturnType<typeof useWorkspace>;
    render(
      <WorkspaceProvider>
        <Harness onReady={(value) => { api = value; }} />
      </WorkspaceProvider>,
    );
    await act(async () => {
      await api.addArtifacts("system-log", [demoFile("payment-errors.log")]);
    });
    act(() => void api.runAnalysis());
    act(() => {
      pending[0]!.onProgress?.({ stage: "validate", status: "done", elapsedMs: 1 });
      pending[0]!.onProgress?.({ stage: "parse", status: "running", fraction: 0.5, detail: "payment-errors.log" });
    });
    const bar = screen.getByRole("progressbar", { name: "Analysis progress" });
    // 1 of 6 stages complete plus half of the running stage = 25%.
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
    expect(bar.getAttribute("aria-valuetext")).toBe("25%, Parsing log events");
    const stages = screen.getByRole("list", { name: "Analysis stages" });
    expect(within(stages).getByText(/Validating input/).textContent).toContain("(complete)");
    expect(within(stages).getByText(/Parsing log events/).textContent).toContain("(running)");
    expect(within(stages).getByText(/Detecting anomalies/).textContent).toContain("(waiting)");

    await act(async () => {
      pending[0]!.reject(new Error("Report failed schema validation."));
    });
    expect(screen.getByRole("heading", { level: 1, name: "Analysis failed" })).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe("Report failed schema validation.");
    expect(within(stages).getByText(/Parsing log events/).textContent).toContain("(failed)");

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(pending).toHaveLength(2);
    await act(async () => settle(1));
    expect(screen.getByRole("heading", { level: 1, name: "Analysis complete" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "View report" })).toBeTruthy();
  });
});

describe("AnalyzingStep handoff", () => {
  it("opens the report once, on schedule, even when it re-renders with a new callback", async () => {
    let api!: ReturnType<typeof useWorkspace>;
    function Capture() {
      api = useWorkspace();
      return null;
    }
    const calls: string[] = [];
    const view = render(
      <WorkspaceProvider>
        <Capture />
        <AnalyzingStep onComplete={() => calls.push("first")} onBack={() => {}} />
      </WorkspaceProvider>,
    );
    await act(async () => {
      await api.addArtifacts("system-log", [demoFile("payment-errors.log")]);
    });
    vi.useFakeTimers();
    try {
      act(() => void api.runAnalysis());
      await act(async () => settle());
      // Re-render repeatedly with fresh callbacks, as the parent does.
      for (let step = 0; step < 5; step += 1) {
        act(() => vi.advanceTimersByTime(REPORT_HANDOFF_MS / 5 - 1));
        view.rerender(
          <WorkspaceProvider>
            <Capture />
            <AnalyzingStep onComplete={() => calls.push(`render-${step}`)} onBack={() => {}} />
          </WorkspaceProvider>,
        );
      }
      act(() => vi.advanceTimersByTime(10));
      expect(calls).toEqual(["render-4"]);
      act(() => vi.advanceTimersByTime(REPORT_HANDOFF_MS * 2));
      expect(calls).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ingestion failure paths", () => {
  it("reports a file that cannot be read instead of throwing", async () => {
    const file = new File(["x"], "locked.log", { type: "text/plain" });
    vi.spyOn(file, "arrayBuffer").mockRejectedValue(new DOMException("NotReadableError"));
    expect(await readAndValidateTextFile(file)).toEqual({ ok: false, error: "Unable to read file contents from disk." });
  });

  it("rejects values that are not File objects", async () => {
    const result = await ingestFiles("system-log", [{ name: "fake.log" } as unknown as File], []);
    expect(result.added).toEqual([]);
    expect(result.errors).toEqual(["Invalid input: expected a File object."]);
  });
});
