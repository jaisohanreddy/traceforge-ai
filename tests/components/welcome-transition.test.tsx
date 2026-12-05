// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Workflow } from "@/components/workflow/Workflow";
import { parseAllowedDevOrigins } from "@/lib/dev-origins";
import { renderWithWorkspace } from "./helpers";

function preferReducedMotion(reduce: boolean) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("Get started: welcome to log upload", () => {
  it("opens the log upload screen after the exit animation and moves focus to its heading", () => {
    vi.useFakeTimers();
    preferReducedMotion(false);
    renderWithWorkspace(<Workflow />);

    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    // The welcome screen is still fading out.
    expect(screen.queryByRole("heading", { name: "Upload system logs" })).toBeNull();

    act(() => vi.advanceTimersByTime(250));
    const heading = screen.getByRole("heading", { level: 1, name: "Upload system logs" });
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole("button", { name: "Get started" })).toBeNull();
    expect(screen.getByRole("navigation", { name: "Workflow steps" })).toBeTruthy();
    expect(document.title).toBe("Upload system logs · TRACEFORGE AI");
  });

  it("switches immediately when the user prefers reduced motion", () => {
    preferReducedMotion(true);
    renderWithWorkspace(<Workflow />);
    fireEvent.click(screen.getByRole("button", { name: "Get started" }));
    expect(screen.getByRole("heading", { level: 1, name: "Upload system logs" })).toBeTruthy();
  });
});

describe("development origins (the Get started failure through a LAN address)", () => {
  it("accepts hostnames only, as Next.js matches them", () => {
    expect(parseAllowedDevOrigins(undefined)).toEqual([]);
    expect(parseAllowedDevOrigins("")).toEqual([]);
    expect(parseAllowedDevOrigins(" http://192.168.0.103:3002/ , My-Laptop.local,192.168.0.103 ,")).toEqual([
      "192.168.0.103",
      "my-laptop.local",
    ]);
    expect(parseAllowedDevOrigins("*.tunnel.example.com")).toEqual(["*.tunnel.example.com"]);
  });

  it("allows no extra hosts by default and passes configured ones to Next.js", async () => {
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "");
    expect((await import("../../next.config")).default.allowedDevOrigins).toEqual([]);

    vi.resetModules();
    vi.stubEnv("ALLOWED_DEV_ORIGINS", "192.168.0.103");
    expect((await import("../../next.config")).default.allowedDevOrigins).toEqual(["192.168.0.103"]);
  });
});
