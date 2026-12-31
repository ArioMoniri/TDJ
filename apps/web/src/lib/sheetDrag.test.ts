import { describe, expect, it } from "vitest";
import { dragOffset, springAtRest, springStep } from "./nowDrag";
import {
  AWAY_OVERSHOOT,
  claims,
  clearOf,
  insetScale,
  LOWER_OFFSET,
  LOWER_VELOCITY,
  morphFrom,
  morphStyle,
  PANEL_RESPONSE,
  popStyle,
  RAISE_OFFSET,
  RAISE_VELOCITY,
  releaseTarget,
  SHEET_RESPONSE,
  SKIP_OFFSET,
  SKIP_VELOCITY,
  STAGGER_ROWS,
  STAGGER_STEP_MS,
  staggerOf,
  TOAST_OFFSET,
  TOAST_VELOCITY,
  toastFlick,
} from "./sheetDrag";
import { originIn } from "./sheetOrigin";

describe("releaseTarget", () => {
  it("keeps the thresholds the sheet had before it followed the finger (a confirmation is no easier to dismiss)", () => {
    expect([LOWER_OFFSET, LOWER_VELOCITY, SKIP_OFFSET, SKIP_VELOCITY, RAISE_OFFSET, RAISE_VELOCITY]).toEqual([
      120, 600, 260, 1200, 60, 400,
    ]);
  });

  it("a one-detent sheet stays until it is dragged 120 px or flicked 600 px/s down", () => {
    for (const from of ["medium", "large"] as const) {
      expect(releaseTarget(from, 0, 0, false)).toBe(from);
      expect(releaseTarget(from, 120, 0, false)).toBe(from);
      expect(releaseTarget(from, 119, 600, false)).toBe(from);
      expect(releaseTarget(from, 121, 0, false)).toBe("dismiss");
      expect(releaseTarget(from, 10, 601, false)).toBe("dismiss");
      // pulled above its place: back to it, never anywhere else
      expect(releaseTarget(from, -200, 0, false)).toBe(from);
      expect(releaseTarget(from, -200, -2000, false)).toBe(from);
    }
  });

  it("from large with a medium detent: a short pull goes to medium, a long or fast one dismisses", () => {
    expect(releaseTarget("large", 60, 0, true)).toBe("large");
    expect(releaseTarget("large", 150, 0, true)).toBe("medium");
    expect(releaseTarget("large", 20, 700, true)).toBe("medium");
    expect(releaseTarget("large", 260, 0, true)).toBe("dismiss");
    expect(releaseTarget("large", 150, 1200, true)).toBe("dismiss");
  });

  it("from medium: down dismisses, 60 px or a flick up raises it to large", () => {
    expect(releaseTarget("medium", 0, 0, true)).toBe("medium");
    expect(releaseTarget("medium", 121, 0, true)).toBe("dismiss");
    expect(releaseTarget("medium", 30, 700, true)).toBe("dismiss");
    expect(releaseTarget("medium", -60, 0, true)).toBe("medium");
    expect(releaseTarget("medium", -61, 0, true)).toBe("large");
    expect(releaseTarget("medium", -10, -401, true)).toBe("large");
    expect(releaseTarget("medium", -10, -400, true)).toBe("medium");
  });

  it("a release that is moving up never dismisses, however far down the sheet is", () => {
    expect(releaseTarget("large", 500, -401, true)).toBe("large");
    expect(releaseTarget("medium", 300, -401, true)).toBe("large");
    expect(releaseTarget("medium", 300, -401, false)).toBe("medium");
    expect(releaseTarget("large", 300, -401, false)).toBe("large");
  });

  it("is never easier to dismiss than the old rule, for any release", () => {
    const old = (from: "medium" | "large", off: number, v: number, canMedium: boolean) => {
      if (off > 120 || v > 600) return !(canMedium && from === "large" && off < 260 && v < 1200);
      return false;
    };
    for (const from of ["medium", "large"] as const)
      for (const canMedium of [true, false])
        for (let off = -300; off <= 700; off += 20)
          for (let v = -2000; v <= 2000; v += 100)
            if (releaseTarget(from, off, v, canMedium) === "dismiss")
              expect(old(from, off, v, canMedium), `${from} ${off} ${v} ${canMedium}`).toBe(true);
  });
});

describe("claims", () => {
  it("a sideways move is never the sheet's (a swipe row, a slider)", () => {
    expect(claims("handle", 20, 10, false, true)).toBe(false);
    expect(claims("body", -20, 19, false, true)).toBe(false);
    expect(claims("body", 10, 10, false, true)).toBe(false);
  });
  it("the handle drags both ways", () => {
    expect(claims("handle", 0, 10, false, false)).toBe(true);
    expect(claims("handle", 0, -10, false, false)).toBe(true);
    expect(claims("handle", 0, 10, true, false)).toBe(true);
  });
  it("the body hands a pull down over only at the top of its scroll", () => {
    expect(claims("body", 0, 10, false, false)).toBe(true);
    expect(claims("body", 0, 10, true, false)).toBe(false);
  });
  it("the body hands a pull up over only while the sheet can still rise", () => {
    expect(claims("body", 0, -10, false, true)).toBe(true);
    expect(claims("body", 0, -10, false, false)).toBe(false);
    expect(claims("body", 0, -10, true, true)).toBe(false);
  });
});

describe("clearOf", () => {
  it("the dim is whole at or above the lowest detent and goes in step with the way down", () => {
    expect(clearOf(100, 300, 800)).toBe(0);
    expect(clearOf(300, 300, 800)).toBe(0);
    expect(clearOf(550, 300, 800)).toBeCloseTo(0.5);
    expect(clearOf(800, 300, 800)).toBe(1);
    expect(clearOf(900, 300, 800)).toBe(1);
    expect(clearOf(10, 800, 800)).toBe(0);
  });
});

describe("insetScale", () => {
  it("is the card's ratio at the medium place and below, 1 at the top, linear between", () => {
    const r = 374 / 390;
    expect(insetScale(0, 250, r)).toBe(1);
    expect(insetScale(250, 250, r)).toBeCloseTo(r);
    expect(insetScale(600, 250, r)).toBeCloseTo(r);
    expect(insetScale(125, 250, r)).toBeCloseTo((1 + r) / 2);
    expect(insetScale(-40, 250, r)).toBe(1);
  });
  it("does nothing without a medium place or an inset", () => {
    expect(insetScale(100, 0, 0.9)).toBe(1);
    expect(insetScale(100, 250, 1)).toBe(1);
    expect(insetScale(100, 250, 0)).toBe(1);
  });
});

describe("popStyle", () => {
  it("in place it is whole; away it is clear, 12 px lower and 4 % smaller", () => {
    expect(popStyle(0)).toEqual({ opacity: 1, transform: "translate3d(0, 0px, 0) scale(1)" });
    expect(popStyle(1)).toEqual({ opacity: 0, transform: "translate3d(0, 12px, 0) scale(0.96)" });
    expect(popStyle(4).opacity).toBe(0);
    expect(popStyle(-1).opacity).toBe(1);
  });
});

describe("morphStyle", () => {
  it("in place it is whole; away it sits on its trigger's rect (centre on the trigger, scaled to it), clear", () => {
    const from = { dx: 300, dy: 120, s: 0.1 };
    expect(morphStyle(0, from)).toEqual({ opacity: 1, transform: "translate3d(0px, 0px, 0) scale(1)" });
    expect(morphStyle(1, from)).toEqual({ opacity: 0, transform: "translate3d(300px, 120px, 0) scale(0.1)" });
    expect(morphStyle(3, from).opacity).toBe(0);
    expect(morphStyle(-1, from).transform).toBe("translate3d(0px, 0px, 0) scale(1)");
  });
});

describe("morphFrom", () => {
  it("maps the panel's box onto the trigger's: the centre offset, and the smaller of the two ratios", () => {
    const panel = { left: 440, top: 250, width: 560, height: 400 };
    const row = { left: 900, top: 655, width: 460, height: 44 };
    const f = morphFrom(row, panel);
    expect(f.dx).toBeCloseTo(1130 - 720);
    expect(f.dy).toBeCloseTo(677 - 450);
    expect(f.s).toBeCloseTo(44 / 400);
    // a tiny trigger never shrinks the panel to nothing; a huge one never grows it
    expect(morphFrom({ left: 0, top: 0, width: 2, height: 2 }, panel).s).toBe(0.08);
    expect(morphFrom({ left: 0, top: 0, width: 2000, height: 2000 }, panel).s).toBe(0.9);
  });
  it("a sheet open within its duration budget: the panel spring settles in under 300 ms", () => {
    let st = { x: 100, v: 0 };
    let t = 0;
    while (!springAtRest(st, 0) && t < 2) {
      st = springStep(st, 0, 1 / 60, PANEL_RESPONSE);
      t += 1 / 60;
    }
    expect(t).toBeLessThanOrEqual(0.3);
  });
});

describe("originIn", () => {
  it("is the trigger's point inside the panel, kept within it", () => {
    const box = { left: 100, top: 50, width: 400, height: 300 };
    expect(originIn({ x: 300, y: 200 }, box)).toBe("200px 150px");
    expect(originIn({ x: 0, y: 900 }, box)).toBe("0px 300px");
    expect(originIn({ x: 900, y: 0 }, box)).toBe("400px 0px");
  });
});

describe("the sheet's spring", () => {
  it("comes up from the edge without passing its place and is at rest within half a second", () => {
    let s = { x: 520, v: 0 };
    let t = 0;
    let last = s.x;
    while (!springAtRest(s, 0) && t < 2) {
      s = springStep(s, 0, 1 / 60, SHEET_RESPONSE);
      t += 1 / 60;
      expect(s.x).toBeLessThanOrEqual(last);
      expect(s.x).toBeGreaterThanOrEqual(0);
      last = s.x;
    }
    expect(t).toBeLessThan(0.5);
  });
  it("on its way out it has left the screen in about a fifth of a second", () => {
    const h = 520;
    let s = { x: 0, v: 0 };
    let t = 0;
    while (s.x < h && t < 2) {
      s = springStep(s, h * AWAY_OVERSHOOT, 1 / 60, SHEET_RESPONSE);
      t += 1 / 60;
    }
    expect(t).toBeLessThan(0.3);
  });
  it("taken over mid-flight it carries on from where it is, at the speed it had", () => {
    let s = { x: 520, v: 0 };
    for (let i = 0; i < 6; i++) s = springStep(s, 0, 1 / 60, SHEET_RESPONSE);
    const caught = { ...s };
    // the finger holds it there for a while, then lets go: it settles from that very place
    let again = { x: caught.x, v: 0 };
    again = springStep(again, 0, 1 / 60, SHEET_RESPONSE);
    expect(again.x).toBeLessThan(caught.x);
    expect(again.x).toBeGreaterThan(caught.x - 40);
  });
  it("above the top detent the finger is followed on a rubber band, 1:1 below it", () => {
    expect(dragOffset(80, 600)).toBe(80);
    const up = dragOffset(-120, 600);
    expect(up).toBeLessThan(0);
    expect(up).toBeGreaterThan(-120 * 0.6);
  });
});

describe("toastFlick", () => {
  it("a small nudge springs back", () => {
    expect(toastFlick(0, 0)).toBe(0);
    expect(toastFlick(TOAST_OFFSET, TOAST_VELOCITY)).toBe(0);
    expect(toastFlick(-TOAST_OFFSET, -TOAST_VELOCITY)).toBe(0);
  });
  it("dragged far or flicked fast it leaves the way it was going", () => {
    expect(toastFlick(-40, 0)).toBe(-1);
    expect(toastFlick(40, 0)).toBe(1);
    expect(toastFlick(5, -900)).toBe(-1);
    expect(toastFlick(-5, 900)).toBe(1);
  });
});

describe("staggerOf", () => {
  it("eight rows at most, 20 ms apart; the rest do not animate", () => {
    expect([STAGGER_ROWS, STAGGER_STEP_MS]).toEqual([8, 20]);
    expect(staggerOf(0)).toBe(0);
    expect(staggerOf(3)).toBe(60);
    expect(staggerOf(7)).toBe(140);
    expect(staggerOf(8)).toBeNull();
    expect(staggerOf(200)).toBeNull();
    expect(staggerOf(-1)).toBeNull();
  });
});
