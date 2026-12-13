import { describe, expect, it } from "vitest";
import { EDGE_MAX_SPEED, EDGE_PX, edgeSpeed } from "./useDragReorder";

describe("edgeSpeed: the list scrolls under a held row near an edge", () => {
  it("is still in the middle", () => {
    expect(edgeSpeed(400, 0, 800)).toBe(0);
    expect(edgeSpeed(EDGE_PX, 0, 800)).toBe(0);
    expect(edgeSpeed(800 - EDGE_PX, 0, 800)).toBe(0);
  });
  it("starts at a fifth of the top speed and reaches it at the edge", () => {
    expect(edgeSpeed(EDGE_PX - 1, 0, 800)).toBeLessThan(0);
    expect(Math.abs(edgeSpeed(EDGE_PX - 1, 0, 800))).toBeGreaterThan(EDGE_MAX_SPEED * 0.2);
    expect(Math.abs(edgeSpeed(EDGE_PX - 1, 0, 800))).toBeLessThan(EDGE_MAX_SPEED * 0.25);
    expect(edgeSpeed(0, 0, 800)).toBe(-EDGE_MAX_SPEED);
    expect(edgeSpeed(800, 0, 800)).toBe(EDGE_MAX_SPEED);
    // past the edge (the finger left the sheet) it does not go faster
    expect(edgeSpeed(900, 0, 800)).toBe(EDGE_MAX_SPEED);
  });
  it("uses the scroller's own box, not the window's", () => {
    expect(edgeSpeed(210, 200, 600)).toBeLessThan(0);
    expect(edgeSpeed(590, 200, 600)).toBeGreaterThan(0);
  });
});
