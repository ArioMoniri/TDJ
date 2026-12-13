/**
 * 2026-12 — the maths of Now playing following the finger (Apple Music's player): pure, so vitest can hold it
 * (nowDrag.test.ts). components/booth/useNowDrag.ts reads the pointer and writes the transforms; nothing here touches
 * the DOM. Distances in CSS pixels, velocities in pixels per second, `y` the view's offset from its open place
 * (0 = open, its height = away).
 */

export type Box = { left: number; top: number; width: number; height: number };

/** dragged further than this share of the view's height, a release dismisses it */
export const DISMISS_FRACTION = 0.25;
/** or flicked down faster than this (px/s) */
export const DISMISS_VELOCITY = 500;
/** the settle: a critically damped spring (no overshoot) with this response, in seconds */
export const NOW_SPRING_RESPONSE = 0.45;
/** each velocity sample counts this much, the smoothed past the rest */
export const VELOCITY_WEIGHT = 0.6;
/** a finger that rested this long before lifting has no velocity left */
export const VELOCITY_STALE_MS = 80;
/** UIKit's rubber-band constant */
const RUBBER = 0.55;

/** how far a pull of `x` past an edge shows, with `room` the most it could ever show (UIScrollView's curve) */
export function rubberBand(x: number, room: number): number {
  if (!(x > 0) || !(room > 0)) return 0;
  return (x * room * RUBBER) / (room + RUBBER * x);
}

/** the view's offset for a finger that moved `dy` from where it took hold: 1:1 down, a rubber band above the top */
export function dragOffset(dy: number, height: number): number {
  return dy >= 0 ? dy : -rubberBand(-dy, height);
}

/** 0 open … 1 away: the one value the view, the backdrop and the cover all follow */
export function progressOf(y: number, height: number): number {
  if (!(height > 0)) return 0;
  return Math.min(1, Math.max(0, y / height));
}

export type Velocity = { y: number; t: number; v: number; n: number };

/** one more pointer sample (`t` in ms): the velocity is smoothed 0.6 new / 0.4 old */
export function trackVelocity(prev: Velocity | null, y: number, t: number): Velocity {
  if (!prev) return { y, t, v: 0, n: 0 };
  const dt = t - prev.t;
  if (!(dt > 0)) return { ...prev, y };
  const now = ((y - prev.y) / dt) * 1000;
  const v = prev.n === 0 ? now : VELOCITY_WEIGHT * now + (1 - VELOCITY_WEIGHT) * prev.v;
  return { y, t, v, n: prev.n + 1 };
}

/** the velocity a release carries: none when the last sample is older than 80 ms (the finger had stopped) */
export function releaseVelocity(track: Velocity | null, now: number): number {
  if (!track || now - track.t > VELOCITY_STALE_MS) return 0;
  return track.v;
}

/** released at offset `y` with velocity `v`: does the view leave? */
export function shouldDismiss(y: number, v: number, height: number): boolean {
  if (v < -DISMISS_VELOCITY) return false;
  if (v > DISMISS_VELOCITY) return y > 0 || height <= 0;
  return height > 0 && y > height * DISMISS_FRACTION;
}

export type Spring = { x: number; v: number };

/**
 * A critically damped spring, advanced by `dt` seconds with its exact solution (so it is the same at 60 and 120 Hz,
 * steady for any step, and can be taken over at any moment: its whole state is position and velocity).
 */
export function springStep(s: Spring, target: number, dt: number, response = NOW_SPRING_RESPONSE): Spring {
  if (!(dt > 0)) return s;
  const w = (2 * Math.PI) / response;
  const a = s.x - target;
  const b = s.v + w * a;
  const e = Math.exp(-w * dt);
  return { x: target + (a + b * dt) * e, v: (b - w * (a + b * dt)) * e };
}

/** close enough and slow enough to stop (half a pixel, a few pixels a second) */
export function springAtRest(s: Spring, target: number): boolean {
  return Math.abs(s.x - target) < 0.5 && Math.abs(s.v) < 5;
}

/** the big cover's transform (origin 0 0) at progress `p` of its way to the small one */
export function morphTransform(from: Box, to: Box, p: number): string {
  const k = Math.min(1, Math.max(0, p));
  const scale = 1 - k + (to.width / Math.max(1, from.width)) * k;
  return `translate3d(${(to.left - from.left) * k}px, ${(to.top - from.top) * k}px, 0) scale(${scale})`;
}
