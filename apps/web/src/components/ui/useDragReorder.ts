"use client";
import { type PointerEvent as ReactPointerEvent, useCallback, useRef } from "react";

/**
 * 2026-11 — drag to reorder rows (songs in a tanda, tandas in a hand-built night): mouse drags at once, touch after a
 * long-press (350 ms, so a scroll stays a scroll). The rows carry `data-reorder-row` inside one `data-reorder-list`
 * element; the dragged row dims and a tint line marks where it lands. Only the handle starts a drag, so a drag never
 * plays the row. `onMove(from, to)` uses splice semantics (remove `from`, insert at `to`).
 */
export function useDragReorder(onMove: (from: number, to: number) => void, disabled = false) {
  const live = useRef<(() => void) | null>(null);
  const handle = useCallback(
    (from: number) => ({
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (disabled || e.button > 0) return;
        e.stopPropagation();
        const el = e.currentTarget;
        const row = el.closest<HTMLElement>("[data-reorder-row]");
        const list = row?.closest<HTMLElement>("[data-reorder-list]");
        if (!row || !list) return;
        live.current?.();
        const touch = e.pointerType === "touch" || e.pointerType === "pen";
        if (!touch) e.preventDefault();
        const x0 = e.clientX;
        const y0 = e.clientY;
        let dragging = false;
        let to = from;
        const rows = () =>
          [...list.querySelectorAll<HTMLElement>("[data-reorder-row]")].filter(
            (r) => r.closest("[data-reorder-list]") === list,
          );
        const clearMarks = () => {
          for (const r of rows()) delete r.dataset.dropBefore;
        };
        // 2026-12: near the top or bottom edge the page (or the sheet) scrolls under the held row, so a tanda
        // can be carried past the fold; the speed grows with how close the finger is to the edge
        let lastY = y0;
        let raf = 0;
        let lastT = 0;
        const scroller = edgeScroller(list);
        const step = (t: number) => {
          raf = requestAnimationFrame(step);
          const dt = Math.min(1 / 30, lastT ? (t - lastT) / 1000 : 0);
          lastT = t;
          const v = edgeSpeed(lastY, scroller.top(), scroller.bottom());
          if (!v || !dt) return;
          scroller.by(v * dt);
          place(lastY);
        };
        const begin = () => {
          raf = requestAnimationFrame(step);
          dragging = true;
          row.dataset.dragging = "1";
          try {
            el.setPointerCapture(e.pointerId);
          } catch {}
          navigator.vibrate?.(8);
        };
        const timer = touch ? setTimeout(begin, 350) : null;
        const move = (ev: PointerEvent) => {
          if (!dragging) {
            const d = Math.hypot(ev.clientX - x0, ev.clientY - y0);
            if (touch && d > 8) return end(false);
            if (!touch && d > 4) begin();
            if (!dragging) return;
          }
          ev.preventDefault();
          lastY = ev.clientY;
          place(lastY);
        };
        const place = (y: number) => {
          const others = rows().filter((r) => r !== row);
          to = others.filter((r) => {
            const b = r.getBoundingClientRect();
            return b.top + b.height / 2 < y;
          }).length;
          clearMarks();
          const mark = others[to];
          if (mark && to !== from) mark.dataset.dropBefore = "1";
        };
        const up = () => end(dragging);
        const end = (commit: boolean) => {
          if (timer) clearTimeout(timer);
          if (raf) cancelAnimationFrame(raf);
          window.removeEventListener("pointermove", move);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", cancel);
          delete row.dataset.dragging;
          clearMarks();
          live.current = null;
          if (commit && to !== from) {
            const before = rowTops(rows());
            onMove(from, to);
            glide(before);
          }
        };
        const cancel = () => end(false);
        live.current = cancel;
        window.addEventListener("pointermove", move, { passive: false });
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
      },
      // the handle's own long-press starts the drag: never the long-press menu of the card it is in (Menu.tsx)
      "data-reorder-handle": "",
      // a long-press must not open the browser's context menu or select text
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onClick: (e: React.MouseEvent) => e.stopPropagation(),
    }),
    [onMove, disabled],
  );
  return handle;
}

/** How close to an edge the held row starts the scroll, and the top speed (px/s). */
export const EDGE_PX = 56;
export const EDGE_MAX_SPEED = 520;

/** px/s to scroll for a pointer at `y` between `top` and `bottom`: negative up, positive down, 0 away from the edges. */
export function edgeSpeed(y: number, top: number, bottom: number): number {
  const up = top + EDGE_PX - y;
  const down = y - (bottom - EDGE_PX);
  const ramp = (d: number) => EDGE_MAX_SPEED * (0.2 + 0.8 * Math.min(1, d / EDGE_PX));
  if (up > 0) return -ramp(up);
  if (down > 0) return ramp(down);
  return 0;
}

/** The nearest element that scrolls vertically around the list, else the window. */
function edgeScroller(list: HTMLElement) {
  let el: HTMLElement | null = list.parentElement;
  while (el && el !== document.body) {
    const o = getComputedStyle(el).overflowY;
    if ((o === "auto" || o === "scroll") && el.scrollHeight > el.clientHeight + 1) break;
    el = el.parentElement;
  }
  if (el && el !== document.body) {
    const box = el;
    return {
      top: () => box.getBoundingClientRect().top,
      bottom: () => box.getBoundingClientRect().bottom,
      by: (d: number) => box.scrollBy(0, d),
    };
  }
  return { top: () => 0, bottom: () => window.innerHeight, by: (d: number) => window.scrollBy(0, d) };
}

const rowTops = (rows: HTMLElement[]) =>
  new Map(rows.map((r) => [r, r.getBoundingClientRect().top] as const));

/**
 * 2026-12: after a drop the rows slide to their new places (200 ms, no fade) instead of jumping. Each row that the
 * page kept (same element, new position) starts from where it was. Nothing moves under "Reduce motion", and a list
 * that redraws its rows in place (no element moved) is left as it is.
 */
function glide(before: Map<HTMLElement, number>) {
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)
    return;
  // two frames: the page commits the new order in the first
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      for (const [el, top] of before) {
        if (!el.isConnected || !el.animate) continue;
        const d = top - el.getBoundingClientRect().top;
        if (Math.abs(d) < 1 || Math.abs(d) > window.innerHeight) continue;
        el.animate([{ transform: `translateY(${d}px)` }, { transform: "none" }], {
          duration: 200,
          easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
        });
      }
    }),
  );
}
