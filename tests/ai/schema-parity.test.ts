import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AI_INSIGHT_JSON_SCHEMA, AiInsightSchema } from "@/lib/ai/schema";

/**
 * The JSON Schema sent to Gemini is written by hand (plain keywords, prompt
 * guidance in descriptions); the Zod schema validates the answer. Their
 * structure must agree, or Gemini is asked for one shape and judged on another.
 * Length limits are compared separately: Zod is deliberately more lenient.
 */
type Json = { [key: string]: unknown };

function shape(node: Json): unknown {
  const out: Json = {};
  if (node.type) out.type = node.type;
  if (node.enum) out.enum = [...(node.enum as string[])].sort();
  if (node.minItems !== undefined) out.minItems = node.minItems;
  if (node.maxItems !== undefined) out.maxItems = node.maxItems;
  if (node.required) out.required = [...(node.required as string[])].sort();
  if (node.properties) {
    out.properties = Object.fromEntries(Object.entries(node.properties as Record<string, Json>).map(([key, child]) => [key, shape(child)]));
  }
  if (node.items) out.items = shape(node.items as Json);
  return out;
}

describe("Gemini response schema", () => {
  it("has the same structure as the Zod schema that validates the answer", () => {
    const fromZod = z.toJSONSchema(AiInsightSchema) as Json;
    expect(shape(AI_INSIGHT_JSON_SCHEMA as unknown as Json)).toEqual(shape(fromZod));
  });

  it("never lets Zod accept less than the prompt asks for", () => {
    const strings: [string, number][] = [];
    const collect = (node: Json, path: string) => {
      if (node.type === "string" && typeof node.maxLength === "number") strings.push([path, node.maxLength]);
      for (const [key, child] of Object.entries((node.properties as Record<string, Json>) ?? {})) collect(child, `${path}.${key}`);
      if (node.items) collect(node.items as Json, `${path}[]`);
    };
    collect(z.toJSONSchema(AiInsightSchema) as Json, "insight");
    // Every free-text field has a cap, so a runaway answer is rejected.
    expect(strings.map(([path]) => path)).toEqual(
      expect.arrayContaining(["insight.summary", "insight.hypotheses[].statement", "insight.hypotheses[].reasoning", "insight.nextChecks[].action", "insight.caveats[]"]),
    );
  });
});
