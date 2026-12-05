// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnalysisConsole } from "@/components/dashboard/AnalysisConsole";
import { IncidentResults } from "@/components/dashboard/IncidentResults";
import { SeverityBadge } from "@/components/dashboard/SeverityBadge";
import { IncidentDetailView } from "@/components/incident/IncidentDetailView";
import { FileDropzone } from "@/components/upload/FileDropzone";
import { useWorkspace } from "@/context/WorkspaceContext";
import { demoFile, expectNoAxeViolations, renderWithWorkspace } from "./helpers";

function uploadTo(input: HTMLElement, files: File[]) {
  fireEvent.change(input, { target: { files } });
}

describe("FileDropzone", () => {
  it("stages valid files, reports rejected ones accessibly, and removes files", async () => {
    const { container } = renderWithWorkspace(
      <FileDropzone kind="system-log" title="System logs" subtitle="Logs" />,
    );
    const input = screen.getByLabelText(/browse files for System logs/i);

    uploadTo(input, [
      new File(["2026-12-05T10:00:00Z ERROR service=api boom\n"], "api.log", { type: "text/plain" }),
      new File(["a,b\n"], "data.csv", { type: "text/csv" }),
    ]);

    expect(await screen.findByText("api.log")).toBeTruthy();
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText(/data\.csv: Unsupported file format/)).toBeTruthy();
    expect(screen.getByText(/Added 1 file to System logs\. Rejected 1 file\./)).toBeTruthy();
    await expectNoAxeViolations(container);

    fireEvent.click(screen.getByRole("button", { name: "Remove api.log" }));
    expect(screen.queryByText("api.log")).toBeNull();
    expect(screen.getByText("Nothing staged yet.")).toBeTruthy();
  });

  it("describes accepted formats and limits for assistive technology", () => {
    renderWithWorkspace(<FileDropzone kind="markdown-runbook" title="Runbooks" subtitle="Docs" />);
    const input = screen.getByLabelText(/browse files for Runbooks/i);
    const hint = document.getElementById(input.getAttribute("aria-describedby")!);
    expect(hint?.textContent).toMatch(/\.md · up to 5 MB each · 50 files \/\s*20 MB total/);
  });
});

describe("Analysis workflow", () => {
  it("disables analysis until logs are staged, then analyses, announces and focuses results", async () => {
    const { container } = renderWithWorkspace(
      <>
        <AnalysisConsole />
        <IncidentResults />
        <FileDropzone kind="system-log" title="System logs" subtitle="Logs" />
        <FileDropzone kind="markdown-runbook" title="Runbooks" subtitle="Docs" />
      </>,
    );

    const run = screen.getByRole("button", { name: "Run analysis" });
    expect((run as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Awaiting logs")).toBeTruthy();
    expect(screen.getByText("No incidents triaged yet")).toBeTruthy();

    uploadTo(screen.getByLabelText(/browse files for System logs/i), [
      demoFile("payment-errors.log"),
      demoFile("checkout-platform.log"),
      demoFile("cloud-run-gateway.json", "application/json"),
    ]);
    uploadTo(screen.getByLabelText(/browse files for Runbooks/i), [
      demoFile("connection-pool-exhaustion.md", "text/markdown"),
      demoFile("auth-signing-keys.md", "text/markdown"),
    ]);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run analysis" }) as HTMLButtonElement).disabled).toBe(false));
    await waitFor(() => expect(screen.getByText(/3 log files and 2 runbooks staged/)).toBeTruthy());

    fireEvent.click(screen.getByRole("button", { name: "Run analysis" }));

    const heading = await screen.findByRole("heading", { name: "Incidents (2)" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(screen.getByText(/Analysis complete: 2 incidents from 31 events\./)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Critical failures in auth/ }).getAttribute("href")).toBe("/incidents/INC-001");
    expect(screen.getByRole("link", { name: /Timeouts in payments and 4 other services/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Export JSON report" })).toBeTruthy();
    expect(screen.getByText("Report ready")).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("clears the report when inputs change so results are never stale", async () => {
    renderWithWorkspace(
      <>
        <AnalysisConsole />
        <IncidentResults />
        <FileDropzone kind="system-log" title="System logs" subtitle="Logs" />
      </>,
    );
    uploadTo(screen.getByLabelText(/browse files for System logs/i), [demoFile("payment-errors.log")]);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run analysis" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run analysis" }));
    await screen.findByRole("heading", { name: "Incidents (1)" });

    fireEvent.click(screen.getByRole("button", { name: "Remove payment-errors.log" }));
    expect(screen.queryByRole("heading", { name: /Incidents \(\d+\)/ })).toBeNull();
    expect(screen.getByText("No incidents triaged yet")).toBeTruthy();
  });

  it("states honestly when no anomalies are found", async () => {
    renderWithWorkspace(
      <>
        <AnalysisConsole />
        <IncidentResults />
        <FileDropzone kind="system-log" title="System logs" subtitle="Logs" />
      </>,
    );
    uploadTo(screen.getByLabelText(/browse files for System logs/i), [
      new File(["2026-12-05T10:00:00Z INFO service=api healthy\n"], "healthy.log", { type: "text/plain" }),
    ]);
    await waitFor(() => expect((screen.getByRole("button", { name: "Run analysis" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Run analysis" }));
    expect(await screen.findByText("No anomalies detected")).toBeTruthy();
    expect(screen.getByText(/does not invent incidents/)).toBeTruthy();
  });
});

function AnalyseOnMount({ onReady }: { onReady: (api: ReturnType<typeof useWorkspace>) => void }) {
  onReady(useWorkspace());
  return null;
}

describe("IncidentDetailView", () => {
  it("renders an inspectable, cited incident with separated actions", async () => {
    let api: ReturnType<typeof useWorkspace> | null = null;
    const { container } = renderWithWorkspace(
      <>
        <AnalyseOnMount onReady={(value) => { api = value; }} />
        <IncidentDetailView incidentId="INC-002" />
      </>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Incident INC-002 is not available" })).toBeTruthy();

    await act(async () => {
      await api!.addArtifacts("system-log", [
        demoFile("payment-errors.log"),
        demoFile("checkout-platform.log"),
        demoFile("cloud-run-gateway.json", "application/json"),
      ]);
      await api!.addArtifacts("markdown-runbook", [demoFile("connection-pool-exhaustion.md", "text/markdown")]);
      await api!.runAnalysis();
    });

    expect(screen.getByRole("heading", { level: 1, name: "Timeouts in payments and 4 other services" })).toBeTruthy();
    for (const name of ["Working hypothesis", "Services affected (5)", "Cross-service timeline", "Action plan", "Analysis limitations"]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
    }
    expect(screen.getByRole("heading", { level: 3, name: "Investigate" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Remediate" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 3, name: "Roll back" })).toBeTruthy();
    expect(screen.getByText("kubectl rollout undo deploy/orders")).toBeTruthy();

    // Citations resolve to the real uploaded source lines.
    const firstEvidence = document.getElementById("evidence-1")!;
    expect(within(firstEvidence).getByText("payment-errors.log:1")).toBeTruthy();
    expect(within(firstEvidence).getByText(/Cited line 1:/)).toBeTruthy();
    expect(screen.getAllByText("Context, not anomalous").length).toBeGreaterThan(0);

    // The cross-service timeline can be narrowed to one service and restored.
    const filters = screen.getByRole("group", { name: "Filter timeline by service" });
    const total = Number(within(filters).getByText(/timeline events\.$/).textContent!.match(/^(\d+)/)![1]);
    fireEvent.click(within(filters).getByRole("button", { name: "payments" }));
    expect(within(filters).getByRole("button", { name: "payments" }).getAttribute("aria-pressed")).toBe("true");
    const summary = within(filters).getByText(/^Showing \d+ of \d+ timeline events for payments\.$/).textContent!;
    const [, shown, of] = summary.match(/Showing (\d+) of (\d+)/)!.map(Number);
    expect(of).toBe(total);
    expect(shown).toBeGreaterThan(0);
    expect(shown).toBeLessThan(total);
    const timeline = screen.getByRole("heading", { level: 2, name: "Cross-service timeline" }).closest("section")!;
    const rows = timeline.querySelectorAll("ol > li");
    expect(rows).toHaveLength(shown!);
    rows.forEach((row) => expect(row.textContent).toContain("payments"));
    await expectNoAxeViolations(container);
    fireEvent.click(within(filters).getByRole("button", { name: "All services" }));
    expect(timeline.querySelectorAll("ol > li")).toHaveLength(total);

    await expectNoAxeViolations(container);
  });
});

describe("SeverityBadge", () => {
  it("conveys severity in text, not colour alone", () => {
    renderWithWorkspace(<SeverityBadge severity="critical" />);
    expect(screen.getByText("Critical").textContent).toContain("Critical");
    expect(screen.getByText(/severity/).className).toContain("sr-only");
  });
});
