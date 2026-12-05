import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, type RenderResult } from "@testing-library/react";
import axe from "axe-core";
import type { ReactNode } from "react";
import { expect } from "vitest";
import { WorkspaceProvider } from "@/context/WorkspaceContext";

// jsdom does not implement scrolling; the app calls it when changing steps.
if (typeof window !== "undefined") window.scrollTo = () => {};

export function renderWithWorkspace(ui: ReactNode): RenderResult {
  return render(<WorkspaceProvider>{ui}</WorkspaceProvider>);
}

export function demoFile(name: string, type = "text/plain"): File {
  const path = join(process.cwd(), "public", "demo", name);
  return new File([readFileSync(path, "utf8")], name, { type });
}

/**
 * Runs axe-core against the rendered DOM. Colour contrast cannot be computed
 * in jsdom (no layout or CSS cascade); it is covered by the design-token
 * contrast test and by real-browser audits.
 */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false }, region: { enabled: false } },
  });
  const summary = results.violations.map(
    (violation) => `${violation.id}: ${violation.help} (${violation.nodes.map((node) => node.target.join(" ")).join(", ")})`,
  );
  expect(summary).toEqual([]);
}
