/**
 * 2026-12 — the maths of a sheet following the finger (UIKit's sheet): pure, so vitest can hold it
 * (sheetDrag.test.ts). components/useSheetDrag.ts reads the pointer and writes the transforms; nothing here touches
 * the DOM. It stands on the same spring, rubber band and velocity tracker as Now playing (lib/nowDrag.ts).
 * Distances in CSS pixels, velocities in pixels per second, `y` the sheet's offset from where its layout puts it
 * (0 = at rest, positive = lower).
 *
 * The thresholds are the ones the sheet had while motion/react dragged it (Sheet.tsx before 2026-12), so a sheet,
 * and a confirmation above all, is no easier to send away than it was: 120 px or 600 px/s down to leave a detent,
 * 60 px or 400 px/s up to raise it. One rule was added and it only ever keeps a sheet: a release that is moving up
 * never dismisses.
 */

export type Detent = "medium" | "large";
export type Target = Detent | "dismiss";

/** dragged down further than this from its detent, a release lowers the sheet (px) */
export const LOWER_OFFSET = 120;
/** or flicked down faster than this (px/s) */
export const LOWER_VELOCITY = 600;
/** from large with a medium detent: this far, or this fast, skips medium and dismisses */
export const SKIP_OFFSET = 260;
export const SKIP_VELOCITY = 1200;
/** from medium: dragged up further than this, a release raises the sheet to large (px) */
export const RAISE_OFFSET = 60;
/** or flicked up faster than this (px/s) */
export const RAISE_VELOCITY = 400;
/** a finger has to travel this far before a press becomes a drag (px) */
export const SLOP = 6;

/** the settle of a sheet on a phone: critically damped, at rest in ~0.45 s, most of the way in 0.2 s */
export const SHEET_RESPONSE = 0.3;
/** a centred panel popping in or growing from its trigger (wider windows): critically damped (no bounce), at rest
 * in ~190 ms (rg3: ≤ 300 ms from the first frame, sheetDrag.test.ts) */
export const PANEL_RESPONSE = 0.15;
/** the way out aims a little past the edge, so the sheet leaves at speed instead of creeping the last pixels */
export const AWAY_OVERSHOOT = 1.08;

/**
 * Where a released sheet goes. `from` is the detent it was resting at (or heading to) when the finger took hold,
 * `off` how far its top has moved from that detent's place (positive = down), `v` the release velocity.
 * `canMedium` says the sheet has both detents; with one detent a sheet only stays or leaves.
 */
export function releaseTarget(from: Detent, off: number, v: number, canMedium: boolean): Target {
  // moving up at the release: never down a detent, never away
  if (v < -RAISE_VELOCITY) return canMedium ? "large" : from;
  if (off > LOWER_OFFSET || v > LOWER_VELOCITY) {
    if (canMedium && from === "large" && off < SKIP_OFFSET && v < SKIP_VELOCITY) return "medium";
    return "dismiss";
  }
  if (canMedium && from === "medium" && off < -RAISE_OFFSET) return "large";
  return from;
}

export type Zone = "handle" | "body";

/**
 * A press that moved (`dx`, `dy`) past the slop: is it the sheet's drag, or the content's (a scroll, a sideways
 * swipe of a row)? The handle (grabber, title bar) drags both ways. The body hands a pull down over to the sheet only
 * while nothing in it is scrolled, and a pull up only when the sheet can still rise to large (`canRaise`) — as a
 * UIKit sheet expands before its content scrolls.
 */
export function claims(zone: Zone, dx: number, dy: number, scrolled: boolean, canRaise: boolean): boolean {
  if (Math.abs(dy) <= Math.abs(dx)) return false;
  if (zone === "handle") return true;
  if (scrolled) return false;
  return dy > 0 || canRaise;
}

/**
 * How much of the backdrop's dim is gone (0 dimmed … 1 clear) with the sheet's top at `top`: nothing while it is at
 * or above its lowest detent (`floorTop`), then in step with the way down to the bottom edge (`bottom`).
 */
export function clearOf(top: number, floorTop: number, bottom: number): number {
  const room = bottom - floorTop;
  if (!(room > 0)) return 0;
  return Math.min(1, Math.max(0, (top - floorTop) / room));
}

/**
 * The half-height sheet is an inset card, the full-height one runs edge to edge. Between the two the sheet is laid
 * out at full height and narrowed on a transform: `ratio` (the card's width over the full width) at the medium
 * place (`mediumY`) and below, 1 at the top.
 */
export function insetScale(y: number, mediumY: number, ratio: number): number {
  if (!(mediumY > 0) || !(ratio > 0) || ratio >= 1) return 1;
  const k = Math.min(1, Math.max(0, y / mediumY));
  return 1 - (1 - ratio) * k;
}

/** a centred panel at progress `p` (0 in place … 1 away): it fades, sinks 12 px and gives 4 % */
export function popStyle(p: number): { opacity: number; transform: string } {
  const k = Math.min(1, Math.max(0, p));
  return { opacity: 1 - k, transform: `translate3d(0, ${12 * k}px, 0) scale(${1 - 0.04 * k})` };
}

/** the map from a centred panel's laid-out box to the trigger's: centre offset (px) and a uniform scale */
export type MorphFrom = { dx: number; dy: number; s: number };
type Rect = { left: number; top: number; width: number; height: number };

/**
 * rg3 2026-12: where a centred panel is when it is away: centred on the control that opened it and scaled down to
 * it (the smaller of the two ratios, kept within 0.08…0.9 so a 44 px row still reads as a panel and a huge trigger
 * never grows it), so it opens from, and closes back into, the trigger's rect — from anywhere on the screen.
 */
export function morphFrom(trigger: Rect, panel: Rect): MorphFrom {
  const s = Math.min(trigger.width / Math.max(1, panel.width), trigger.height / Math.max(1, panel.height));
  return {
    dx: trigger.left + trigger.width / 2 - (panel.left + panel.width / 2),
    dy: trigger.top + trigger.height / 2 - (panel.top + panel.height / 2),
    s: Math.min(0.9, Math.max(0.08, s)),
  };
}

/**
 * The centred panel at progress `p` (0 in place … 1 away) on its way from / back to its trigger (`morphFrom`,
 * transform-origin at the panel's centre): it travels to the trigger and shrinks to it, clearing as it goes.
 * Transform and opacity only.
 */
export function morphStyle(p: number, f: MorphFrom): { opacity: number; transform: string } {
  const k = Math.min(1, Math.max(0, p));
  const r = (v: number) => Math.round(v * 10) / 10 + 0;
  return {
    opacity: 1 - k,
    transform: `translate3d(${r(f.dx * k)}px, ${r(f.dy * k)}px, 0) scale(${Math.round((1 - (1 - f.s) * k) * 1000) / 1000})`,
  };
}

/* ---- a toast flicked away ---- */

/** a toast dragged this far (px) or flicked this fast (px/s), up or down, goes */
export const TOAST_OFFSET = 28;
export const TOAST_VELOCITY = 400;
/** -1 it leaves upwards, 1 downwards, 0 it springs back */
export function toastFlick(off: number, v: number): -1 | 0 | 1 {
  if (Math.abs(off) <= TOAST_OFFSET && Math.abs(v) <= TOAST_VELOCITY) return 0;
  // the flick's own direction wins over where the toast happens to be
  const dir = Math.abs(v) > TOAST_VELOCITY ? v : off;
  return dir < 0 ? -1 : 1;
}

/* ---- rows arriving after a load ---- */

/** at most this many rows arrive one after the other; the rest are simply there */
export const STAGGER_ROWS = 8;
/** this far apart (ms) */
export const STAGGER_STEP_MS = 20;
/** the delay of row `i` (ms), or null for a row that does not animate at all */
export function staggerOf(i: number): number | null {
  if (!(i >= 0) || i >= STAGGER_ROWS) return null;
  return i * STAGGER_STEP_MS;
}
