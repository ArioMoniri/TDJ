import { calm } from "./motion";
import { type Box, morphTransform } from "./nowDrag";

/**
 * 2026-12 — the mini player growing into Now playing (Apple Music's move). The view travels on one progress value
 * (0 open … 1 away: components/booth/useNowDrag.ts, a spring or the finger), and its cover travels between its place
 * in the view and the cover the DJ was looking at (the mini player's, the Booth card's: `[data-now-source]`) on that
 * same value, so the two read as one element. The travelling cover is a copy outside the view (the view's scroller
 * would clip the real one, which only hides meanwhile): transform only, on the compositor; both places are measured
 * once, when the travel begins. Nothing travels when calm (Reduce Motion, Battery saver) or when no source cover is on
 * screen (the view then just slides).
 */

let from: (Box & { at: number }) | null = null;

/** the first source cover on screen right now */
export function nowSourceBox(): Box | null {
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
  const b = calm() ? null : nowSourceBox();
  from = b ? { ...b, at: Date.now() } : null;
}

/** on mount: the source remembered within the last second, once */
export function takeNowSource(): Box | null {
  const src = from;
  from = null;
  if (!src || Date.now() - src.at > 1000 || calm()) return null;
  return { left: src.left, top: src.top, width: src.width, height: src.height };
}

export type CoverGhost = { set: (progress: number) => void; remove: () => void };

/**
 * The travelling cover: a copy of the view's cover in `host` (a fixed, empty element beside the view), from the
 * cover's own place (the view is `y` px below its open place right now) to `to`. The real cover hides until `remove`.
 * Null when the cover is not on screen in the open view (scrolled away): the view then travels without it.
 */
export function coverGhost(view: HTMLElement, host: HTMLElement, to: Box, y: number): CoverGhost | null {
  const cover = view.querySelector<HTMLElement>(".now-cover");
  if (!cover) return null;
  const r = cover.getBoundingClientRect();
  const at: Box = { left: r.left, top: r.top - y, width: r.width, height: r.height };
  if (at.width < 8 || at.top + at.height <= 0 || at.top >= innerHeight) return null;
  const copy = cover.cloneNode(true) as HTMLElement;
  copy.removeAttribute("data-testid");
  copy.style.width = "100%";
  copy.style.height = "100%";
  host.replaceChildren(copy);
  Object.assign(host.style, {
    display: "block",
    left: `${at.left}px`,
    top: `${at.top}px`,
    width: `${at.width}px`,
    height: `${at.height}px`,
  });
  cover.style.opacity = "0";
  return {
    set: (p) => {
      host.style.transform = morphTransform(at, to, p);
    },
    remove: () => {
      host.replaceChildren();
      host.style.display = "";
      host.style.transform = "";
      cover.style.opacity = "";
    },
  };
}
