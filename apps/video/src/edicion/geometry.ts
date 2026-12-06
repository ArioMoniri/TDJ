/**
 * The flat devices' proportions, in points (the store creative's own: apps/desktop/store/creative/print.ts → GEOM).
 * Pure, so the store pipeline and its tests can lay a page out without the renderer.
 */
/** "window": no device at all, the recording inset on the page with rounded corners and a soft shadow */
export type Frame = "phone" | "tablet" | "laptop" | "window";
export interface Geom {
  r: number;
  bezel: number;
  band: number;
  menu?: number;
  lip?: number;
}
export const GEOM: Record<Frame, Geom> = {
  phone: { r: 62, bezel: 9, band: 5 },
  tablet: { r: 18, bezel: 40, band: 5 },
  laptop: { r: 12, bezel: 12, band: 3, menu: 30, lip: 20 },
  window: { r: 14, bezel: 0, band: 0 },
};
/** the base of the laptop is this much wider than its lid */
export const BASE_OVER = 1.15;

/** a device's outer box in points for a screen of sw × sh points, and where that screen sits in it */
export function deviceBox(frame: Frame, sw: number, sh: number) {
  const g = GEOM[frame];
  const e = g.bezel + g.band;
  const lidW = sw + 2 * e;
  const lidH = sh + 2 * e + (g.menu ?? 0);
  const w = frame === "laptop" ? lidW * BASE_OVER : lidW;
  const h = lidH + (g.lip ?? 0);
  return { w, h, lidW, lidH, screen: { x: (w - lidW) / 2 + e, y: e + (g.menu ?? 0), w: sw, h: sh } };
}

/** px per point for the largest device that fits maxW × maxH */
export const fitScale = (frame: Frame, sw: number, sh: number, maxW: number, maxH: number) => {
  const b = deviceBox(frame, sw, sh);
  return Math.min(maxW / b.w, maxH / b.h);
};
