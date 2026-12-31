/**
 * 2026-12 (DJ round 2, F6) — "Why this tanda" is specific and true. Written before the code.
 *  - `tasteReasons(t)` gives at most two of the tanda's own signals, only those that pulled the family in (factor > 1),
 *    strongest first, one per kind; a signal that held it back ("rested", "you skip this one") is never a reason it
 *    was chosen, so a line never reads "played less" for a tanda that played;
 *  - a tanda with no such signal has no reasons (the card then omits the line);
 *  - an ask carries the name it asked for.
 */
import { describe, expect, it } from "vitest";
import { type Tanda, tasteReasons } from "../src/index";

const t = (taste: Tanda["taste"]) => ({ taste }) as Tanda;

describe("why this tanda", () => {
  it("only what pulled the family in, strongest first, at most two", () => {
    const r = tasteReasons(
      t([
        { kind: "rested", factor: 0.4 },
        { kind: "learned", factor: 1.2 },
        { kind: "asked", factor: 1.35, label: "D'Arienzo" },
        { kind: "floor", factor: 1.1 },
        { kind: "skipped", factor: 0.8 },
      ]),
    );
    expect(r.map((f) => f.kind)).toEqual(["asked", "learned"]);
    expect(r[0]!.label).toBe("D'Arienzo");
    for (const f of r) expect(f.factor).toBeGreaterThan(1);
  });
  it("nothing meaningful, no line; never contradictory", () => {
    expect(tasteReasons(t([{ kind: "rested", factor: 0.4 }]))).toEqual([]);
    expect(tasteReasons(t(undefined))).toEqual([]);
    const r = tasteReasons(
      t([
        { kind: "floor", factor: 1.3 },
        { kind: "floor", factor: 1.1 },
      ]),
    );
    expect(r).toHaveLength(1);
  });
});
