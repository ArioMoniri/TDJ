import { describe, expect, it } from "vitest";
import { otherRhythms } from "./SearchChips";

describe("otherRhythms (r6b)", () => {
  it("the rhythm chips add up to the results: every other rhythm counts in one Other chip", () => {
    const facets = {
      rhythm: [
        { key: "tango", count: 600 },
        { key: "vals", count: 100 },
        { key: "milonga", count: 103 },
        { key: "candombe", count: 2 },
        { key: "", count: 1 },
      ],
    };
    const o = otherRhythms(facets);
    expect(o.count).toBe(3);
    expect(600 + 100 + 103 + o.count).toBe(806);
    expect(otherRhythms({ rhythm: [{ key: "tango", count: 5 }] }).count).toBe(0);
  });
});
