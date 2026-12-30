/**
 * 2026-12 — the DJ's taste survives the night's dice. Written before the code.
 *
 * The engine already weighs what the DJ taught (edits, liked nights, praise, floor favourites), but each orchestra
 * also gets a seed-drawn night mood of ×0.5–1.6 while a learned family moves ×0.9–1.12: one roll of the dice could
 * bury an orchestra the DJ keeps choosing. Invariants:
 *  - `tasteOrchestras` reads the DJ's own store: an orchestra with net positive learned weight (hand edits, praise; a thumb on a whole night stays the family
 *    nudge of likes.ts)
 *    is liked, net negative is avoided, the rest is not there;
 *  - `tastedBias` keeps the mood bounded: a liked orchestra's mood never falls under TASTE_BIAS.likedMin, an avoided
 *    one's never rises over TASTE_BIAS.avoidedMax, every other value is unchanged (no memory = the same night);
 *  - a liked orchestra is never tonight's absentee and plays at least as often over the same seeds as without;
 *  - each tanda says which of the DJ's signals moved it (`taste`), in bounded factors, and its reason says so;
 *  - the AI summary of the memory names liked and avoided families (names, never song ids) within its budget.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  compose,
  emptyMemory,
  explainNight,
  familyKey,
  type LearnedPreferences,
  NIGHT_ABSENTEES,
  summarizeMemory,
  TASTE_BIAS,
  tastedBias,
  tasteOrchestras,
} from "../src/index";
import { loadCatalog } from "../src/load";

let deps: ReturnType<typeof loadCatalog>;
beforeAll(() => {
  deps = loadCatalog();
}, 600000);

const X = NIGHT_ABSENTEES[0]!;
const likesX: LearnedPreferences = {
  sides: {},
  families: {
    [`${X}||tango`]: 2,
    [familyKey({ orchestraId: X, singer: "Raúl Iriarte", rhythm: "vals" })]: 2,
    [familyKey({ orchestraId: X, singer: "Raúl Berón", rhythm: "tango" })]: 2,
    "rodolfo-biagi||tango": -1,
  },
  templates: [],
  edits: [],
};

describe("taste", () => {
  it("tasteOrchestras: liked, avoided, nothing else", () => {
    const t = tasteOrchestras(likesX);
    expect(t.get(X)).toBe("liked");
    expect(t.get("rodolfo-biagi")).toBe("avoided");
    expect(t.size).toBe(2);
    expect(tasteOrchestras(undefined).size).toBe(0);
    const thumbs = {
      ...likesX,
      families: {},
      likes: { n: { families: { "carlos-di-sarli||tango|1940": 0.3 } } },
    };
    expect(tasteOrchestras(thumbs as never).size).toBe(0);
    const praised: LearnedPreferences = {
      ...likesX,
      families: {},
      praise: [{ family: "carlos-di-sarli||tango", role: "peak", songIds: [] } as never],
    };
    expect(tasteOrchestras(praised).get("carlos-di-sarli")).toBe("liked");
  });

  it("tastedBias is bounded and leaves untasted orchestras alone", () => {
    for (let raw = 0.1; raw <= 1.6; raw += 0.05) {
      expect(tastedBias(raw, undefined)).toBe(raw);
      const l = tastedBias(raw, "liked");
      expect(l).toBeGreaterThanOrEqual(TASTE_BIAS.likedMin);
      expect(l).toBeGreaterThanOrEqual(raw);
      expect(l).toBeLessThanOrEqual(Math.max(raw, 1.6));
      const a = tastedBias(raw, "avoided");
      expect(a).toBeLessThanOrEqual(Math.min(raw, TASTE_BIAS.avoidedMax));
    }
  });

  it("a liked orchestra is never the absentee, plays as often, and its tandas say why", () => {
    let without = 0;
    let withTaste = 0;
    let said = false;
    for (const seed of [3, 11, 29, 47]) {
      const a = compose({ hours: 3, seed }, deps);
      const b = compose({ hours: 3, seed, learned: likesX }, deps);
      without += a.tandas.filter((t) => t.orchestraId === X).length;
      const mine = b.tandas.filter((t) => t.orchestraId === X);
      withTaste += mine.length;
      for (const t of b.tandas)
        for (const f of t.taste ?? []) {
          expect(f.factor).toBeGreaterThan(0.3);
          expect(f.factor).toBeLessThan(2.6);
        }
      if (mine.some((t) => t.taste?.some((f) => f.kind === "learned") && /your taste/.test(t.reason ?? "")))
        said = true;
      // no memory: no taste line
      expect(a.tandas.every((t) => !t.taste?.length)).toBe(true);
    }
    expect(withTaste).toBeGreaterThanOrEqual(without);
    expect(withTaste).toBeGreaterThan(0);
    expect(said).toBe(true);
  }, 600000);

  it("the AI summary names liked and avoided families", () => {
    const m = { ...emptyMemory(), learned: likesX };
    const s = summarizeMemory(m);
    expect(s).toMatch(/Likes:/);
    expect(s).toMatch(/Avoids:/);
    expect(s).not.toMatch(/[a-z]+-[a-z]+-\d{3,}/); // no song ids
    expect(s.length).toBeLessThanOrEqual(1201);
  });

  it("explainNight lists the engine's reasons, numbered and bounded", () => {
    const e = explainNight({ tandas: [{ reason: "warmup: x" }, {}, { reason: "peak: y" }] });
    expect(e).toBe("01. warmup: x\n03. peak: y");
    expect(explainNight({ tandas: [] })).toBe("No engine notes.");
    expect(
      explainNight({ tandas: Array.from({ length: 99 }, () => ({ reason: "z".repeat(80) })) }, 300).length,
    ).toBe(301);
  });
});
