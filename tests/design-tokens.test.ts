import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Regression guard for the audit finding that primary text and controls had a
 * 1.11:1 contrast ratio. Reads the actual design tokens from globals.css and
 * checks every text/background pairing used by the UI against WCAG 2.2 AA.
 */
const css = readFileSync(fileURLToPath(new URL("../src/app/globals.css", import.meta.url)), "utf8");
const tokens = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((match) => [match[1]!, match[2]!]),
);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((index) => {
    const channel = parseInt(hex.slice(index, index + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(tokens[foreground]!), luminance(tokens[background]!)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

const SURFACES = ["canvas", "sidebar", "surface", "raised", "inset", "hover"];
const TEXT = ["fg", "fg-2", "fg-muted", "accent", "sev-critical", "sev-high", "sev-medium", "sev-low", "context"];

describe("design token contrast (WCAG 2.2 AA)", () => {
  it("defines every token the checks rely on", () => {
    for (const name of [...SURFACES, ...TEXT, "accent-ink", "line-strong"]) {
      expect(tokens[name], name).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  for (const text of TEXT) {
    for (const surface of SURFACES) {
      it(`${text} on ${surface} is at least 4.5:1`, () => {
        expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }

  it("severity chips are readable on their own backgrounds", () => {
    for (const level of ["critical", "high", "medium", "low"]) {
      expect(contrast(`sev-${level}`, `sev-${level}-bg`)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast("context", "context-bg")).toBeGreaterThanOrEqual(4.5);
  });

  it("primary button text is readable on the accent fill", () => {
    expect(contrast("accent-ink", "accent")).toBeGreaterThanOrEqual(4.5);
  });

  it("strong borders meet the 3:1 non-text contrast minimum", () => {
    expect(contrast("line-strong", "surface")).toBeGreaterThanOrEqual(3);
  });
});

describe("design token discipline", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const sources = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(tsx?|css)$/.test(file) && !file.endsWith("globals.css"))
    .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));

  it("keeps severity colours in the shared tone map only", () => {
    const offenders = sources
      .filter(({ file, text }) => !file.endsWith("tones.ts") && /\b(?:text|bg|border|fill|stroke)-sev-/.test(text))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("uses design tokens instead of hard-coded hex colours", () => {
    const offenders = sources.filter(({ text }) => /\[#[0-9a-fA-F]{3,8}\]/.test(text)).map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it("accent hover keeps primary button text readable", () => {
    expect(contrast("accent-ink", "accent-hover")).toBeGreaterThanOrEqual(4.5);
  });
});
