import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Module boundaries that keep the deterministic engine the source of truth and
 * the Gemini key on the server. Each rule is checked on the import statements
 * of the real source files.
 */
const SRC = join(process.cwd(), "src");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : [],
  );
}

/** Static imports, re-exports (`export … from`) and dynamic `import("…")`. */
function imports(file: string): string[] {
  const text = readFileSync(file, "utf8");
  return [
    ...[...text.matchAll(/^\s*(?:import|export)[^;]*?from\s+"([^"]+)"/gms)].map((match) => match[1]!),
    ...[...text.matchAll(/\bimport\(\s*"([^"]+)"\s*\)/g)].map((match) => match[1]!),
  ];
}

const relative = (file: string) => file.slice(SRC.length + 1);

describe("module boundaries", () => {
  it("keeps the deterministic analysis engine independent of the AI module and of React", () => {
    for (const file of files(join(SRC, "lib", "analysis"))) {
      for (const source of imports(file)) {
        expect(source, `${relative(file)} imports ${source}`).not.toMatch(/(^|\/)ai(\/|$)|^react|^next/);
      }
    }
  });

  it("imports the server-only Gemini client and rate limiter only from API routes", () => {
    const serverOnly = /lib\/ai\/(gemini|rate-limit)$/;
    for (const file of files(SRC)) {
      const name = relative(file);
      if (name.startsWith("app/api/") || name.startsWith("lib/ai/gemini") || name.startsWith("lib/ai/rate-limit")) continue;
      for (const source of imports(file)) {
        expect(source, `${name} imports ${source}`).not.toMatch(serverOnly);
      }
    }
  });

  it("marks the modules that read the Gemini key as server-only", () => {
    for (const name of ["lib/ai/gemini.ts", "lib/ai/rate-limit.ts"]) {
      expect(readFileSync(join(SRC, name), "utf8")).toMatch(/^import "server-only";/);
    }
  });
});
