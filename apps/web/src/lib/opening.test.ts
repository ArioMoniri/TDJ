import { describe, expect, it } from "vitest";
import { arcAsks, openingStyleOf, shownTargetArc } from "./opening";
import { useStore } from "./store";

const t = (index: number, targetEnergy: number, extra: Record<string, unknown> = {}) =>
  ({ index, targetEnergy, ...extra }) as never;

describe("the opening setting (Compose → Opening)", () => {
  it("defaults to Classic and reads Soft only when chosen", () => {
    expect(openingStyleOf(undefined)).toBe("classic");
    expect(openingStyleOf({})).toBe("classic");
    expect(openingStyleOf({ openingStyle: "classic" })).toBe("classic");
    expect(openingStyleOf({ openingStyle: "soft" })).toBe("soft");
  });

  it("is remembered on this device: the store keeps it and sends it as an explicit option", async () => {
    const { optionsForRequest } = await import("./store");
    useStore.getState().setOptions({ openingStyle: "soft" });
    expect(useStore.getState().options.openingStyle).toBe("soft");
    expect(optionsForRequest(useStore.getState().options).openingStyle).toBe("soft");
    expect(optionsForRequest(useStore.getState().options).explicit).toContain("openingStyle");
    useStore.getState().setOptions({ openingStyle: "classic" });
    expect(optionsForRequest(useStore.getState().options).openingStyle).toBe("classic");
  });

  it("labels: the classic first tanda's arc asks ≈52–58 (DJ round 5: the canon openers run 52–58), a soft one 44, the rest their own", () => {
    expect(arcAsks(t(0, 44), 0)).toBe("≈52–58");
    expect(arcAsks(t(0, 44, { softOpening: true }), 0, { openingStyle: "soft" })).toBe("44");
    expect(arcAsks(t(0, 44), 0, { rules: { openerOrchestra: "carlos-di-sarli" } } as never)).toBe("44");
    expect(arcAsks(t(3, 61), 3)).toBe("61");
    const p = { stats: { targetArc: [44, 50, 60] }, tandas: [t(0, 44)], options: {} } as never;
    expect(shownTargetArc(p)).toEqual([52, 50, 60]);
  });
});

describe("the soft opening's 'Not applied' note", () => {
  it("says why in the DJ's words", async () => {
    const { djMessage } = await import("./djMessage");
    expect(
      djMessage(
        "opening: soft opening not applied — no calm, well-known tanda (energy ≤ 48) fits the night's rules",
      ),
    ).toBe(
      "Not applied: soft opening. No calm, well-known tanda fits the night's years and gaps, so the classic opener plays.",
    );
    expect(djMessage("opening: soft opening not applied — the first tanda is locked")).toMatch(
      /^Not applied: soft opening\. The first tanda is locked/,
    );
  });
});
