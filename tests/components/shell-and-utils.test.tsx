// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalysisConsole } from "@/components/dashboard/AnalysisConsole";
import { IncidentResults } from "@/components/dashboard/IncidentResults";
import { StagedEvidenceView } from "@/components/dashboard/StagedEvidenceView";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { useWorkspace } from "@/context/WorkspaceContext";
import { analyzeWorkspace } from "@/lib/analysis/incident-engine";
import { DEMO_SCENARIO, fetchDemoFiles } from "@/lib/demo";
import { downloadReport, reportFileName } from "@/lib/report-export";
import { demoFile, expectNoAxeViolations, renderWithWorkspace } from "./helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

function stubDemoFetch() {
  const fetchMock = vi.fn(async (url: string) => {
    const name = url.replace("/demo/", "");
    const file = demoFile(name);
    return new Response(await file.text(), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("demo scenario", () => {
  it("fetches every bundled file as a File of the right channel", async () => {
    const fetchMock = stubDemoFetch();
    const files = await fetchDemoFiles();
    expect(fetchMock).toHaveBeenCalledTimes(DEMO_SCENARIO.files.length);
    expect(files.map((entry) => [entry.kind, entry.file.name])).toEqual(
      DEMO_SCENARIO.files.map((entry) => [entry.kind, entry.name]),
    );
  });

  it("reports a clear error when a demo file is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("missing", { status: 404 })));
    await expect(fetchDemoFiles()).rejects.toThrow(/Could not load demo file .* \(HTTP 404\)/);
  });

  it("loads, validates and analyses the demo in one click", async () => {
    stubDemoFetch();
    const { container } = renderWithWorkspace(
      <>
        <AnalysisConsole />
        <IncidentResults />
        <StagedEvidenceView />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Load demo scenario" }));
    expect(await screen.findByRole("heading", { name: "Incidents (2)" })).toBeTruthy();
    expect(screen.getByText(/Demo scenario loaded and analysed: 2 incidents\./)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Staged files (6)" })).toBeTruthy();
    expect(screen.getAllByText(/^sha256:[0-9a-f]{12}$/)).toHaveLength(6);
    await expectNoAxeViolations(container);
  });

  it("shows an alert when the demo cannot be loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 500 })));
    renderWithWorkspace(<AnalysisConsole />);
    fireEvent.click(screen.getByRole("button", { name: "Load demo scenario" }));
    expect((await screen.findByRole("alert")).textContent).toMatch(/HTTP 500/);
  });
});

describe("report export", () => {
  const report = analyzeWorkspace(
    { logs: [{ name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api boom" }], runbooks: [] },
    { now: new Date("2026-12-05T12:00:00.000Z") },
  );

  it("names files by generation time without characters unsafe for file systems", () => {
    expect(reportFileName(report)).toBe("traceforge-report-2026-12-05T12-00-00-000Z.json");
  });

  it("downloads the validated report as JSON and revokes the object URL", async () => {
    vi.useFakeTimers();
    const createObjectURL = vi.fn((blob: Blob) => {
      void blob;
      return "blob:report";
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL, revokeObjectURL }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    downloadReport(report);

    expect(click).toHaveBeenCalledOnce();
    const blob = createObjectURL.mock.calls[0]![0];
    expect(blob.type).toBe("application/json");
    expect(JSON.parse(await blob.text()).schemaVersion).toBe(report.schemaVersion);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:report");
    vi.useRealTimers();
  });
});

describe("runAnalysis worker transport", () => {
  const input = { logs: [{ name: "a.log", content: "2026-12-05T10:00:00Z ERROR service=api boom" }], runbooks: [] };

  it("runs inline when Web Workers are unavailable", async () => {
    vi.stubGlobal("Worker", undefined);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(report.summary.incidents).toBe(1);
  });

  it("uses the worker response when the worker succeeds", async () => {
    const posted: unknown[] = [];
    class FakeWorker extends EventTarget {
      postMessage(message: { id: number }) {
        posted.push(message);
        const report = analyzeWorkspace(input, { now: new Date("2026-12-05T12:00:00Z") });
        queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, ok: true, report } })));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", FakeWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(posted).toHaveLength(1);
    expect(report.incidents[0]?.id).toBe("INC-001");
  });

  it("surfaces analysis errors reported by the worker", async () => {
    class FailingWorker extends EventTarget {
      postMessage(message: { id: number }) {
        queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data: { id: message.id, ok: false, error: "boom" } })));
      }
      terminate() {}
    }
    vi.stubGlobal("Worker", FailingWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    await expect(runAnalysis(input)).rejects.toThrow("boom");
  });

  it("falls back to inline analysis if the worker crashes", async () => {
    const terminate = vi.fn();
    class CrashingWorker extends EventTarget {
      postMessage() {
        queueMicrotask(() => this.dispatchEvent(new Event("error")));
      }
      terminate = terminate;
    }
    vi.stubGlobal("Worker", CrashingWorker);
    const { runAnalysis } = await import("@/lib/analysis/run-analysis");
    const report = await runAnalysis(input, new Date("2026-12-05T12:00:00Z"));
    expect(terminate).toHaveBeenCalledOnce();
    expect(report.summary.incidents).toBe(1);
  });
});

describe("DashboardShell and Sidebar", () => {
  it("renders landmarks, a skip link, live engine status and staged counts", async () => {
    let api: ReturnType<typeof useWorkspace> | null = null;
    function Capture() {
      api = useWorkspace();
      return <p>content</p>;
    }
    // jsdom lacks HTMLDialogElement.showModal/close.
    HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute("open", ""); };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute("open");
      this.dispatchEvent(new Event("close"));
    };

    const { container } = renderWithWorkspace(
      <DashboardShell>
        <Capture />
      </DashboardShell>,
    );

    expect(screen.getByRole("link", { name: "Skip to content" }).getAttribute("href")).toBe("#main-content");
    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getAllByText("Idle").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Rule-based, no LLM/).length).toBeGreaterThan(0);

    await act(async () => {
      await api!.addArtifacts("system-log", [demoFile("payment-errors.log")]);
      await api!.runAnalysis();
    });
    await waitFor(() => expect(screen.getAllByText("1 incident found").length).toBeGreaterThan(0));

    const menuButton = screen.getByRole("button", { name: "Open navigation menu" });
    fireEvent.click(menuButton);
    expect(menuButton.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: "Close navigation menu" }));
    expect(menuButton.getAttribute("aria-expanded")).toBe("false");

    await expectNoAxeViolations(container);
  });
});
