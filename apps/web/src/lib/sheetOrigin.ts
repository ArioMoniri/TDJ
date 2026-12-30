/**
 * 2026-12 — Liquid Glass pass 3: a centred sheet grows out of the control that opened it and shrinks back into it
 * (iOS 26 / macOS Tahoe). The control is the last one pressed (a pointer or Enter / Space) just before the sheet
 * opened; its rect is read at the press, so a menu item that closes as the sheet opens still counts. One passive
 * capture listener per kind, installed once; nothing per frame.
 */
type Press = { el: Element; at: number };
let last: Press | null = null;
let installed = false;

const CONTROL = 'button, a[href], [role="button"], [role="menuitem"], [role="tab"], [role="option"], summary';

function note(el: Element | null) {
  const c = el?.closest?.(CONTROL);
  if (!c) return;
  // no layout read at the press: a press that starts an animation (the sidebar) must not force a reflow
  last = { el: c, at: performance.now() };
}

export function watchTriggers(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("pointerdown", (e) => note(e.target as Element), { capture: true, passive: true });
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter" || e.key === " ") note(document.activeElement);
    },
    { capture: true, passive: true },
  );
}

/** the centre of the control pressed within `maxAge` ms, or null (a sheet opened by a script, a deep link) */
export function recentTrigger(maxAge = 1200): { x: number; y: number } | null {
  if (!last || performance.now() - last.at > maxAge) return null;
  const r = last.el.getBoundingClientRect();
  if (r.width === 0 && r.height === 0) return null;
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * The `transform-origin` (px, in the panel's own box) for a panel at `box` growing from `p`: the point is kept within
 * the panel, so a trigger far outside it still reads as the direction it came from, not a fling across the screen.
 */
export function originIn(
  p: { x: number; y: number },
  box: { left: number; top: number; width: number; height: number },
): string {
  const x = Math.min(box.width, Math.max(0, p.x - box.left));
  const y = Math.min(box.height, Math.max(0, p.y - box.top));
  return `${Math.round(x)}px ${Math.round(y)}px`;
}

// installed as soon as the client loads this module, not when the first sheet mounts: the press that opens the
// very first sheet (before any Sheet has rendered) must be seen too, or that sheet grows from its own centre
if (typeof window !== "undefined") watchTriggers();
