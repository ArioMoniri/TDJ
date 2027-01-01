import { describe, expect, it } from "vitest";
import { hoverHintAllowed } from "./hoverGate";

// DJ round 5 (iPad touch): after a tap closed a sheet, the toolbar's "A rehearsal plays 30 s…" hover hint appeared and
// stayed over the Now eyebrow — the mouse a touch screen emulates fired a pointerover once the layout moved under it.
describe("hoverHintAllowed", () => {
  const base = {
    canHover: false,
    width: 1024,
    sinceTouchMs: 5000,
    mouseMovedSinceTouch: false,
    touchSeen: true,
  };
  it("a touch screen never shows a hover hint for the emulated mouse that never moved", () => {
    expect(hoverHintAllowed(base)).toBe(false);
  });
  it("an iPad trackpad that moved shows hints", () => {
    expect(hoverHintAllowed({ ...base, mouseMovedSinceTouch: true })).toBe(true);
  });
  it("right after a touch: never", () => {
    expect(hoverHintAllowed({ ...base, canHover: true, sinceTouchMs: 200, mouseMovedSinceTouch: true })).toBe(
      false,
    );
  });
  it("a desktop mouse with no touch ever shows hints", () => {
    expect(
      hoverHintAllowed({
        canHover: true,
        width: 1440,
        sinceTouchMs: Infinity,
        mouseMovedSinceTouch: false,
        touchSeen: false,
      }),
    ).toBe(true);
  });
  it("a phone never", () => {
    expect(hoverHintAllowed({ ...base, width: 390, mouseMovedSinceTouch: true })).toBe(false);
  });
});
