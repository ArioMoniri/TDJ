import { describe, expect, it } from "vitest";
import {
  DISMISS_FRACTION,
  DISMISS_VELOCITY,
  dragOffset,
  morphTransform,
  NOW_SPRING_RESPONSE,
  progressOf,
  releaseVelocity,
  rubberBand,
  shouldDismiss,
  springAtRest,
  springStep,
  trackVelocity,
  VELOCITY_STALE_MS,
} from "./nowDrag";

describe("rubberBand", () => {
  it("gives way less and less, and never more than the room it has", () => {
    expect(rubberBand(0, 800)).toBe(0);
    let last = 0;
    for (const x of [10, 50, 200, 800, 5000, 1e6]) {
      const r = rubberBand(x, 800);
      expect(r).toBeGreaterThan(last);
      expect(r).toBeLessThan(x);
      expect(r).toBeLessThan(800);
      last = r;
    }
  });
});

describe("dragOffset", () => {
  it("follows the finger 1:1 on the way down", () => {
    expect(dragOffset(0, 844)).toBe(0);
    expect(dragOffset(123.5, 844)).toBe(123.5);
    expect(dragOffset(2000, 844)).toBe(2000);
  });
  it("rubber-bands above the top", () => {
    const up = dragOffset(-100, 844);
    expect(up).toBeLessThan(0);
    expect(up).toBeGreaterThan(-100);
    expect(up).toBe(-rubberBand(100, 844));
  });
});

describe("progressOf", () => {
  it("is the share of the height the view has travelled, clamped", () => {
    expect(progressOf(0, 800)).toBe(0);
    expect(progressOf(200, 800)).toBe(0.25);
    expect(progressOf(800, 800)).toBe(1);
    expect(progressOf(1200, 800)).toBe(1);
    expect(progressOf(-40, 800)).toBe(0);
    expect(progressOf(10, 0)).toBe(0);
  });
});

describe("velocity", () => {
  it("smooths each sample 0.6 new / 0.4 old", () => {
    let v = trackVelocity(null, 0, 0);
    expect(v.v).toBe(0);
    v = trackVelocity(v, 10, 10); // 1000 px/s, the first sample stands as it is
    expect(v.v).toBeCloseTo(1000);
    v = trackVelocity(v, 10, 20); // 0 px/s
    expect(v.v).toBeCloseTo(400);
    v = trackVelocity(v, 15, 30); // 500 px/s
    expect(v.v).toBeCloseTo(0.6 * 500 + 0.4 * 400);
  });
  it("keeps the last velocity when two samples share a timestamp", () => {
    const a = trackVelocity(trackVelocity(null, 0, 0), 10, 10);
    const b = trackVelocity(a, 30, 10);
    expect(b.v).toBe(a.v);
    expect(b.y).toBe(30);
  });
  it("ignores a sample older than 80 ms at release", () => {
    const v = trackVelocity(trackVelocity(null, 0, 0), 20, 10);
    expect(VELOCITY_STALE_MS).toBe(80);
    expect(releaseVelocity(v, 10 + 80)).toBeCloseTo(2000);
    expect(releaseVelocity(v, 10 + 81)).toBe(0);
    expect(releaseVelocity(null, 5)).toBe(0);
  });
});

describe("shouldDismiss", () => {
  const h = 844;
  it("past a quarter of the height", () => {
    expect(DISMISS_FRACTION).toBe(0.25);
    expect(shouldDismiss(h * 0.4, 0, h)).toBe(true);
    expect(shouldDismiss(h * 0.25 + 1, 0, h)).toBe(true);
    expect(shouldDismiss(h * 0.1, 0, h)).toBe(false);
  });
  it("or flicked down faster than 500 px/s", () => {
    expect(DISMISS_VELOCITY).toBe(500);
    expect(shouldDismiss(20, 501, h)).toBe(true);
    expect(shouldDismiss(20, 499, h)).toBe(false);
  });
  it("never on a flick back up, however far it was dragged", () => {
    expect(shouldDismiss(h * 0.6, -501, h)).toBe(false);
    expect(shouldDismiss(h * 0.6, -100, h)).toBe(true);
  });
  it("never from above the top", () => {
    expect(shouldDismiss(-30, 0, h)).toBe(false);
  });
});

describe("springStep", () => {
  const run = (x: number, v: number, target: number, dt: number, sec: number) => {
    let s = { x, v };
    const seen = [s.x];
    for (let t = 0; t < sec; t += dt) {
      s = springStep(s, target, dt);
      seen.push(s.x);
    }
    return { s, seen };
  };
  it("is critically damped: from rest it never passes the target", () => {
    const { seen, s } = run(844, 0, 0, 1 / 60, 1.5);
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]!).toBeGreaterThanOrEqual(0);
      expect(seen[i]!).toBeLessThanOrEqual(seen[i - 1]!);
    }
    expect(springAtRest(s, 0)).toBe(true);
  });
  it("is mostly there after its response time", () => {
    expect(NOW_SPRING_RESPONSE).toBe(0.45);
    const { s } = run(100, 0, 0, 1 / 120, NOW_SPRING_RESPONSE);
    expect(s.x).toBeLessThan(3);
  });
  it("does not depend on the frame rate", () => {
    const a = run(0, 800, 844, 1 / 60, 0.3).s;
    const b = run(0, 800, 844, 1 / 120, 0.3).s;
    expect(a.x).toBeCloseTo(b.x, 3);
    expect(a.v).toBeCloseTo(b.v, 3);
  });
  it("carries the release velocity", () => {
    const s = springStep({ x: 100, v: 600 }, 0, 1 / 60);
    // still moving down for a moment, then back
    expect(s.x).toBeGreaterThan(100);
    expect(run(100, 600, 0, 1 / 60, 2).s.x).toBeCloseTo(0, 1);
  });
  it("is at rest only when close and slow", () => {
    expect(springAtRest({ x: 0.2, v: 1 }, 0)).toBe(true);
    expect(springAtRest({ x: 0.2, v: 400 }, 0)).toBe(false);
    expect(springAtRest({ x: 4, v: 0 }, 0)).toBe(false);
  });
});

describe("morphTransform", () => {
  const big = { left: 40, top: 80, width: 300, height: 300 };
  const mini = { left: 12, top: 760, width: 44, height: 44 };
  it("is nothing at 0 and lands on the small cover at 1", () => {
    expect(morphTransform(big, mini, 0)).toBe("translate3d(0px, 0px, 0) scale(1)");
    expect(morphTransform(big, mini, 1)).toBe(`translate3d(-28px, 680px, 0) scale(${44 / 300})`);
  });
  it("is in step with the progress between the two", () => {
    expect(morphTransform(big, mini, 0.5)).toBe(`translate3d(-14px, 340px, 0) scale(${(1 + 44 / 300) / 2})`);
  });
  it("clamps the progress", () => {
    expect(morphTransform(big, mini, 2)).toBe(morphTransform(big, mini, 1));
    expect(morphTransform(big, mini, -1)).toBe(morphTransform(big, mini, 0));
  });
});
