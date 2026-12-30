import { describe, expect, it } from "vitest";
import { MARGIN, placeTip } from "./tipPlace";

const view = { width: 1024, height: 768, top: 28 };
const inside = (p: { left: number; top: number }, w: number, h: number) => {
  expect(p.left).toBeGreaterThanOrEqual(MARGIN);
  expect(p.top).toBeGreaterThanOrEqual(28 + MARGIN);
  expect(p.left + w).toBeLessThanOrEqual(view.width - MARGIN);
  expect(p.top + h).toBeLessThanOrEqual(view.height - MARGIN);
};

describe("placeTip", () => {
  it("goes below, centred, when there is room", () => {
    const p = placeTip({ left: 400, top: 100, width: 100, height: 40 }, { width: 120, height: 30 }, view);
    expect(p).toEqual({ left: 390, top: 148, side: "below" });
  });
  it("shifts a wide tag off the left edge (a sidebar row's tag)", () => {
    const p = placeTip({ left: 0, top: 200, width: 60, height: 44 }, { width: 280, height: 30 }, view);
    expect(p.left).toBe(MARGIN);
    inside(p, 280, 30);
  });
  it("shifts off the right edge", () => {
    const p = placeTip({ left: 990, top: 200, width: 30, height: 30 }, { width: 200, height: 30 }, view);
    inside(p, 200, 30);
  });
  it("flips above at the bottom", () => {
    const p = placeTip({ left: 400, top: 730, width: 40, height: 30 }, { width: 100, height: 30 }, view);
    expect(p.side).toBe("above");
    inside(p, 100, 30);
  });
  it("never sits under the title strip; goes to the trailing side when above and below are full", () => {
    const p = placeTip({ left: 100, top: 30, width: 40, height: 700 }, { width: 100, height: 40 }, view);
    expect(p.side).toBe("trailing");
    inside(p, 100, 40);
  });
  it("leading side in RTL", () => {
    const p = placeTip(
      { left: 500, top: 30, width: 40, height: 700 },
      { width: 100, height: 40 },
      { ...view, rtl: true },
    );
    expect(p.side).toBe("trailing");
    expect(p.left).toBeLessThan(500);
  });
});
