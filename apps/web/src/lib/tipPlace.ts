/**
 * 2026-12 (the owner: "hover guide appearing out of frame … for all available components"): where a help tag, hint
 * or hover label goes so it is always whole on screen. Below its anchor, centred; above when there is no room below;
 * to the trailing side, then the leading side, when neither fits; then shifted to stay `MARGIN` px inside the
 * viewport and under the window's title strip (the Mac app's `--titlebar-inset`). Pure, for components/ui/Tip.tsx,
 * the native-title layer (components/ui/TitleTips.tsx) and the Booth's hints.
 */
export const MARGIN = 8;
export const GAP = 8;

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
export type Side = "below" | "above" | "trailing" | "leading";
export interface View {
  width: number;
  height: number;
  /** the title strip's height (0 on the web) */
  top?: number;
  rtl?: boolean;
}

export function placeTip(
  a: Box,
  tag: { width: number; height: number },
  view: View,
  prefer: "below" | "above" = "below",
): { left: number; top: number; side: Side } {
  const minY = (view.top ?? 0) + MARGIN;
  const maxY = view.height - MARGIN;
  const minX = MARGIN;
  const maxX = view.width - MARGIN;
  const w = Math.min(tag.width, maxX - minX);
  const h = Math.min(tag.height, maxY - minY);
  const clampX = (x: number) => Math.min(Math.max(x, minX), maxX - w);
  const clampY = (y: number) => Math.min(Math.max(y, minY), maxY - h);
  const fitsBelow = a.top + a.height + GAP + h <= maxY;
  const fitsAbove = a.top - GAP - h >= minY;
  const order: Array<"below" | "above"> = prefer === "below" ? ["below", "above"] : ["above", "below"];
  for (const side of order) {
    if (side === "below" ? fitsBelow : fitsAbove) {
      const top = side === "below" ? a.top + a.height + GAP : a.top - GAP - h;
      return { left: clampX(a.left + a.width / 2 - w / 2), top, side };
    }
  }
  const right = a.left + a.width + GAP;
  const left = a.left - GAP - w;
  const fitsRight = right + w <= maxX;
  const fitsLeft = left >= minX;
  const sides: Array<"trailing" | "leading"> = ["trailing", "leading"];
  for (const side of sides) {
    const toRight = (side === "trailing") !== !!view.rtl;
    if (toRight ? fitsRight : fitsLeft) {
      return { left: toRight ? right : left, top: clampY(a.top + a.height / 2 - h / 2), side };
    }
  }
  return { left: clampX(a.left + a.width / 2 - w / 2), top: clampY(a.top + a.height + GAP), side: "below" };
}

/** the current viewport and title strip, as placeTip reads them */
export function currentView(): View {
  if (typeof window === "undefined") return { width: 1024, height: 768 };
  const root = document.documentElement;
  const inset = Number.parseFloat(getComputedStyle(root).getPropertyValue("--titlebar-inset")) || 0;
  return {
    width: root.clientWidth || window.innerWidth,
    height: window.innerHeight,
    top: inset,
    rtl: root.dir === "rtl",
  };
}

/** places a rendered, `position: fixed` tag beside its anchor (no transform), and says where it went */
export function placeTagEl(tag: HTMLElement, anchor: Box, prefer: "below" | "above" = "below"): Side {
  tag.style.transform = "none";
  tag.style.bottom = "auto";
  // measured at the origin: a fixed box near the right edge shrinks to the room left there
  tag.style.left = "0px";
  tag.style.top = "0px";
  // (offset sizes: the grow-in animation's scale is not the tag's size)
  const p = placeTip(anchor, { width: tag.offsetWidth, height: tag.offsetHeight }, currentView(), prefer);
  tag.style.left = `${p.left}px`;
  tag.style.top = `${p.top}px`;
  tag.dataset.side = p.side;
  return p.side;
}
