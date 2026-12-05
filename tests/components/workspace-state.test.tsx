// @vitest-environment jsdom
import { act, render, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useWorkspace, WorkspaceProvider } from "@/context/WorkspaceContext";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { ingestFiles, readAndValidateTextFile } from "@/lib/ingestion";
import type { IncidentReport } from "@/types/incident";
import { demoFile } from "./helpers";

/**
 * The worker transport is replaced by a controllable deferred so the tests can
 * interleave user actions with an in-flight analysis deterministically.
 */
const pending: Array<{ resolve: (report: IncidentReport) => void; reject: (error: unknown) => void; input: Parameters<typeof analyzeWorkspace>[0] }> = [];
vi.mock("@/lib/analysis/run-analysis", () => ({
  runAnalysis: (input: Parameters<typeof analyzeWorkspace>[0]) =>
    new Promise<IncidentReport>((resolve, reject) => pending.push({ resolve, reject, input })),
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
    expect(result.current.analysis).toEqual({ status: "error", message: "Report failed schema validation." });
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
