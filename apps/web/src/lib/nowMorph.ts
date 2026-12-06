import { calm } from "./motion";

/**
 * 2026-12 — the mini player growing into Now playing (Apple Music's move), with what the app already has: the view
 * rises and fades in CSS (motion.css `.now-view`), and its cover travels from the cover the DJ was looking at (the
 * mini player's, the Booth card's: `[data-now-source]`) with the same duration and curve, so the two read as one
 * element. Transform only, on the compositor; nothing is measured again after the first frame, nothing is animated
 * when calm (Reduce Motion, Battery saver) or when no source cover is on screen (the view then just rises).
 */

type Box = { left: number; top: number; width: number; height: number };

let from: (Box & { at: number }) | null = null;

/** the first source cover on screen right now */
function sourceBox(): Box | null {
  if (typeof document === "undefined") return null;
  for (const el of document.querySelectorAll<HTMLElement>("[data-now-source]")) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    if (r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.left >= innerWidth) continue;
    // the picture inside the button, when there is one (the button's 44 px hit area is wider than its cover)
    const pic = el.firstElementChild?.getBoundingClientRect();
    const b = pic && pic.width >= 8 ? pic : r;
    return { left: b.left, top: b.top, width: b.width, height: b.height };
  }
  return null;
}

/** called as Now playing is asked for: the cover to grow from may be gone by the time the view mounts (a page change) */
export function rememberNowSource() {
  const b = calm() ? null : sourceBox();
  from = b ? { ...b, at: Date.now() } : null;
}

const coverOf = (view: HTMLElement) => view.querySelector<HTMLElement>(".now-cover");

function travel(
  cover: HTMLElement,
  to: Box,
  at: Box,
  timing: KeyframeAnimationOptions,
  back: boolean,
  drop = 0,
): Animation | null {
  const moved = `translate(${to.left - at.left}px, ${to.top - at.top - drop}px) scale(${to.width / Math.max(1, at.width)})`;
  const frames: Keyframe[] = (back ? ["none", moved] : [moved, "none"]).map((transform) => ({
    transform,
    transformOrigin: "0 0",
  }));
  try {
    return cover.animate(frames, timing);
  } catch {
    // (an engine without `linear()` in the Web Animations API: the view still rises, the cover stays with it)
    return null;
  }
}

/** the view's own CSS animation, read back so the cover keeps its time and curve */
function timingOf(view: HTMLElement): KeyframeAnimationOptions | null {
  const cs = getComputedStyle(view);
  const ms = Number.parseFloat(cs.animationDuration) * 1000;
  if (!(ms > 20) || cs.animationName === "none") return null;
  return { duration: ms, easing: cs.animationTimingFunction || "ease" };
}

/** on mount: the cover comes from the remembered source (within the last second), in step with the rising view */
export function growNowCover(view: HTMLElement): Animation | null {
  const src = from;
  from = null;
  if (!src || Date.now() - src.at > 1000 || calm()) return null;
  const cover = coverOf(view);
  const timing = timingOf(view);
  if (!cover || !timing) return null;
  // both rects carry the view's first-frame offset, so their difference is the cover's own way to go
  const at = cover.getBoundingClientRect();
  if (at.width < 8) return null;
  return travel(cover, src, at, { ...timing, fill: "backwards" }, false);
}

/** on the way out: the cover goes back to the source cover, if one is on screen */
export function shrinkNowCover(view: HTMLElement): Animation | null {
  if (calm()) return null;
  const cover = coverOf(view);
  const to = sourceBox();
  if (!cover || !to) return null;
  const at = cover.getBoundingClientRect();
  const timing = timingOf(view);
  if (at.width < 8 || !timing) return null;
  // the view drops by --now-rise while it fades: the cover's travel takes that off, to land on the source
  const drop = Number.parseFloat(getComputedStyle(view).getPropertyValue("--now-rise")) || 0;
  return travel(cover, to, at, { ...timing, fill: "forwards" }, true, drop);
}

/** how long Now playing stays mounted after it is closed (the CSS exit: motion.css `now-view-out`, --motion-pop) */
export const NOW_EXIT_MS = 250;
