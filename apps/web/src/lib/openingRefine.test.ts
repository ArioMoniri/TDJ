/**
 * 2026-12 (core opening.ts): "Tell the DJ" understands the opening — "start softer" / "daha yumuşak başla" is the
 * soft opening (never a calmer night), "classic opening" goes back, without a model key (the keyword path).
 */
import { describe, expect, it } from "vitest";
import * as AiRefine from "@/app/api/ai/refine/route";

const ask = async (instruction: string) => {
  const res = await AiRefine.POST(
    new Request("http://localhost/api/ai/refine", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ instruction, options: { hours: 4, seed: 2 } }),
    }),
  );
  expect(res.status).toBe(200);
  return (await res.json()) as { options: { openingStyle?: string }; feedback: string[]; applied: string[] };
};

describe("Refine: the opening in the DJ's words", () => {
  it("'start softer' and 'daha yumuşak başla' choose Soft, not a calmer night", async () => {
    for (const text of ["start softer", "daha yumuşak başla"]) {
      const r = await ask(text);
      expect(r.options.openingStyle, text).toBe("soft");
      expect(r.applied, text).toContain("soft opening");
      expect(r.feedback, text).not.toContain("calmer");
    }
  }, 120_000);

  it("'classic opening, more vals' goes back to Classic and keeps the rest of the ask", async () => {
    const r = await ask("classic opening, more vals");
    expect(r.options.openingStyle).toBe("classic");
    expect(r.feedback).toContain("more-vals");
  }, 120_000);
});
