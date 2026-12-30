import { describe, expect, it } from "vitest";
import { menuOrigin, menuPop, press } from "./motion";
import { fromHistory, reachable, scrollMemory } from "./scrollMemory";

describe("menuOrigin", () => {
  it("is the middle of the trigger, on the edge the menu hangs from", () => {
    // a 44 px trigger at the right end of a 250 px menu that opens below it
    expect(menuOrigin({ left: 706, right: 750 }, { left: 500, width: 250 }, false)).toBe("228px 0%");
    // flipped above: the same point on the bottom edge
    expect(menuOrigin({ left: 706, right: 750 }, { left: 500, width: 250 }, true)).toBe("228px 100%");
  });
  it("stays inside the menu when the menu was shifted away from its trigger", () => {
    expect(menuOrigin({ left: 10, right: 54 }, { left: 100, width: 250 }, false)).toBe("0px 0%");
    expect(menuOrigin({ left: 900, right: 944 }, { left: 100, width: 250 }, false)).toBe("250px 0%");
  });
});

describe("menuPop", () => {
  it("shrinks back to the size it grew from", () => {
    expect(menuPop.exit.scale).toBe(menuPop.initial.scale);
    expect(menuPop.initial.scale).toBeLessThan(0.9);
  });
});

describe("press", () => {
  it("4 % in 80 ms, back in 250 ms", () => {
    expect(press).toEqual({ scale: 0.96, inMs: 80, outMs: 250 });
  });
});

describe("scrollMemory", () => {
  it("recalls the last place of each address, 0 for one it never saw", () => {
    const m = scrollMemory();
    m.remember("/library", 420.4);
    m.remember("/history", 80);
    m.remember("/library", 900);
    expect(m.recall("/library")).toBe(900);
    expect(m.recall("/history")).toBe(80);
    expect(m.recall("/settings")).toBe(0);
  });
  it("never holds more than its cap, dropping the address used longest ago", () => {
    const m = scrollMemory(3);
    m.remember("a", 1);
    m.remember("b", 2);
    m.remember("c", 3);
    m.remember("a", 4);
    m.remember("d", 5);
    expect(m.recall("b")).toBe(0);
    expect(m.recall("a")).toBe(4);
    expect(m.recall("d")).toBe(5);
  });
  it("ignores a place that is not a number, and clamps one above the top", () => {
    const m = scrollMemory();
    m.remember("a", Number.NaN);
    expect(m.recall("a")).toBe(0);
    m.remember("a", -30);
    expect(m.recall("a")).toBe(0);
  });
});

describe("reachable", () => {
  it("only once the document is tall enough to be scrolled there", () => {
    expect(reachable(900, 844, 844)).toBe(false);
    expect(reachable(900, 1700, 844)).toBe(false);
    expect(reachable(900, 1744, 844)).toBe(true);
    expect(reachable(900, 14000, 844)).toBe(true);
  });
});

describe("fromHistory", () => {
  it("a route change right after a pop is that pop's; a later one is not", () => {
    expect(fromHistory(0)).toBe(true);
    expect(fromHistory(400)).toBe(true);
    expect(fromHistory(1500)).toBe(false);
    expect(fromHistory(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe("collapseOut", () => {
  it("runs the delete at once where nothing may travel (no DOM)", async () => {
    const { collapseOut } = await import("./motion");
    let n = 0;
    collapseOut(["a"], () => n++);
    expect(n).toBe(1);
  });
});
