/**
 * Where a page's parts go (edicion/Page.tsx draws them). Pure, so the store pipeline and its tests can check that a
 * device is whole in the frame and under the words without the renderer.
 */
import { deviceBox, type Frame, fitScale } from "./geometry";

export type Family = "wide" | "portrait" | "page";
export const familyOf = (W: number, H: number): Family =>
  W / H > 1.2 ? "wide" : W / H < 0.6 ? "portrait" : "page";

export interface ScreenSpec {
  frame: Frame;
  /** the screen in points (for a capture taken without the status bar's room: its height plus `status`) */
  sw: number;
  sh: number;
  dark?: boolean;
  status?: number;
  band?: string;
}

/** where a page's parts go, in px (pure, so a test can check that nothing is cut or covered) */
export function pageLayout(W: number, H: number, d: ScreenSpec, flip = false, second?: ScreenSpec) {
  const fam = familyOf(W, H);
  const m = Math.round(W * (fam === "wide" ? 0.04 : 0.055));
  const label = fam === "wide" ? H * 0.021 : W * 0.026;
  const folioTop = fam === "wide" ? H * 0.062 : fam === "page" ? H * 0.036 : H * 0.034;
  const ruleBottom = folioTop + label * 1.25 + Math.max(3, Math.round(label * 0.16)) * 3.2;
  const box = deviceBox(d.frame, d.sw, d.sh);
  const box2 = second ? deviceBox(second.frame, second.sw, second.sh) : null;
  if (fam === "wide") {
    const textW = W * 0.285;
    const gap = W * 0.035;
    const area = {
      x: flip ? m : m + textW + gap,
      y: ruleBottom + H * 0.05,
      w: W - 2 * m - textW - gap,
      h: 0,
    };
    area.h = H * 0.965 - area.y;
    // a second device takes a strip on the far side of the type; the first keeps the rest and they overlap a little
    const k2 = box2 ? (area.h * 0.84) / box2.h : 0;
    const strip = box2 ? box2.w * k2 * 0.7 : 0;
    const k = fitScale(d.frame, d.sw, d.sh, area.w - strip, area.h);
    const x = area.x + (flip ? strip : 0) + (area.w - strip - box.w * k) / 2;
    const dev = { x, y: area.y + (area.h - box.h * k) / 2, k };
    const dev2 = box2
      ? {
          x: flip ? area.x : area.x + area.w - box2.w * k2,
          y: area.y + area.h - box2.h * k2,
          k: k2,
        }
      : null;
    const text = {
      x: flip ? W - m - textW : m,
      y: ruleBottom + H * 0.09,
      w: textW,
      h: H * 0.4,
      max: H * 0.115,
    };
    return { fam, m, label, folioTop, dev, box, dev2, box2, text, deck: H * 0.03 };
  }
  // a wide screen on a tall page leaves room: the type takes more of it
  const lying = box.w > box.h;
  const textTop = ruleBottom + H * (fam === "page" ? 0.03 : 0.028);
  const textH = H * (lying ? 0.2 : fam === "page" ? 0.125 : 0.118);
  const deck = W * (fam === "page" ? 0.03 : 0.04);
  const top = textTop + textH + deck * (lying ? 5 : 3.4);
  const area = { x: m, y: top, w: W - 2 * m, h: H * 0.975 - top };
  const k = fitScale(d.frame, d.sw, d.sh, lying ? W - m : area.w, area.h);
  const dev = {
    x: (W - box.w * k) / 2,
    y: area.y + Math.min((area.h - box.h * k) / 2, H * (lying ? 0.05 : 0.04)),
    k,
  };
  const k2 = box2 ? (H * 0.3) / box2.h : 0;
  const dev2 = box2
    ? { x: W - m - box2.w * k2, y: Math.min(dev.y + box.h * k * 0.62, H * 0.975 - box2.h * k2), k: k2 }
    : null;
  const text = {
    x: m,
    y: textTop,
    w: W - 2 * m,
    h: textH,
    max: W * (lying ? 0.15 : fam === "page" ? 0.1 : 0.125),
  };
  return { fam, m, label, folioTop, dev, box, dev2, box2, text, deck };
}
