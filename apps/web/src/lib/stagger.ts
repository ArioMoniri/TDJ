import { calm } from "@/lib/motion";
import { STAGGER_ROWS, staggerOf } from "@/lib/sheetDrag";

/** what counts as a row inside a list that just loaded */
export const STAGGER_ROW = "li, .cell, [data-stagger-row]";
const ROWS = STAGGER_ROW;

/**
 * 2026-12 — rows arriving after a load come in one after the other, once: the first eight on screen, 20 ms apart, on
 * opacity and 6 px (lib/sheetDrag.ts `staggerOf`); the rest are simply there. One call per load, from the moment the
 * rows are in the document: ui/SkeletonRows.tsx calls it for the list that takes its place, and `useStaggerIn`
 * (components/ui/Stagger.tsx) is for a list with no skeleton. The Web Animations API runs it on the compositor and
 * leaves nothing behind, so a scroll or a re-render never plays it again. Nothing in the calm modes.
 */
export function staggerIn(
  container: Element | null | undefined,
  /** rows that were already there (they stay as they are) */
  old?: ReadonlySet<Element>,
  selector: string = ROWS,
): number {
  if (!container?.isConnected || calm()) return 0;
  const rows: HTMLElement[] = [];
  const edge = window.innerHeight;
  for (const el of container.querySelectorAll<HTMLElement>(selector)) {
    // (the outermost match is the row: a cell inside a list item is not a second one)
    if (old?.has(el) || rows.some((r) => r.contains(el))) continue;
    const box = el.getBoundingClientRect();
    if (box.height === 0 || box.bottom < 0) continue;
    if (box.top > edge) break;
    rows.push(el);
    if (rows.length >= STAGGER_ROWS) break;
  }
  rows.forEach((el, i) => {
    const delay = staggerOf(i);
    if (delay === null || typeof el.animate !== "function") return;
    el.animate(
      [
        { opacity: 0, transform: "translate3d(0, 6px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ],
      { duration: 260, delay, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "backwards" },
    );
  });
  return rows.length;
}
