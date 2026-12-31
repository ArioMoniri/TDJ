import { describe, expect, it } from "vitest";
import { autoImproveLine, describeOptionChanges } from "./changes";
import { DEFAULT_SETTINGS } from "./types";

describe("auto-improve (round 13)", () => {
  it("is on by default", () => {
    expect(DEFAULT_SETTINGS.autoImprove).toBe(true);
  });
  it("says nothing when nothing changed, and names the kinds (never the engine or benchmark numbers) when something did", () => {
    expect(autoImproveLine(null)).toBeNull();
    expect(
      autoImproveLine({
        changes: [],
        before: { score: 90, inRange: 14, scored: 17 },
        after: { score: 90, inRange: 14, scored: 17 },
      }),
    ).toBeNull();
    const line = autoImproveLine({
      changes: [
        { kind: "tighten", tanda: 3, text: "Tanda 4: …" },
        { kind: "heatmap", tanda: 7, text: "Tanda 8: …" },
        { kind: "tighten", tanda: 9, text: "Tanda 10: …" },
      ],
      before: { score: 89, inRange: 13, scored: 17 },
      after: { score: 91, inRange: 15, scored: 17 },
    });
    expect(line).toBe("Polished against published DJ sets: 3 changes (one recording period, heatmap years)");
  });
  it("round 14: the strict panel's own edits are named", () => {
    const line = autoImproveLine({
      changes: [
        { kind: "strict", tanda: 20, text: "Tanda 21: … (strict panel: 0 blockers · 2 should-fix → …)" },
      ],
      before: { score: 86, inRange: 15, scored: 18 },
      after: { score: 88, inRange: 16, scored: 18 },
    });
    expect(line).toContain("(DJ review rules)");
  });
});

describe("option changes in plain words (DJ round 2)", () => {
  it("names orchestras, never their ids", () => {
    const line = describeOptionChanges({}, { preferOrchestras: ["juan-d-arienzo"] }).join(" ");
    expect(line).toContain("D'Arienzo");
    expect(line).not.toContain("juan-d-arienzo");
  });
  it("DJ round 3 (N3): a new rhythm cycle in words, never the letter code", () => {
    const line = describeOptionChanges(
      { pattern: "classic" },
      { pattern: "custom", customPattern: "TTMTTVTTM" },
    ).join(" ");
    expect(line).toBe("Rhythm cycle: fewer valses, more milongas");
    expect(line).not.toMatch(/TTM|custom/);
    expect(
      describeOptionChanges(
        { pattern: "custom", customPattern: "TTVTTM" },
        { pattern: "custom", customPattern: "TTTVTTTM" },
      ).join(" "),
    ).toBe("Rhythm cycle: more tangos, fewer valses, fewer milongas");
  });
});
