"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { STAGGER_ROW, staggerIn } from "@/lib/stagger";

/** the title / subtitle widths cycle, so the placeholder reads as a list and not as a grid */
const TITLE = [68, 46, 58, 74, 52];
const SUB = [34, 44, 27, 38, 31];

/**
 * 2026-12: the rows a list will show, while it loads (in place of the word "Loading…"): a square for the cover and
 * two lines, on the surface, breathing on opacity only (`.skeleton`, globals.css). Nothing is drawn for the first
 * 300 ms, so a list that is ready at once never flashes a placeholder. `label` is what a screen reader hears.
 * When the list takes its place, its first rows come in one after the other, once (lib/stagger.ts).
 */
export function SkeletonRows({
  n = 4,
  label,
  art = true,
  size = 44,
}: {
  n?: number;
  label: string;
  art?: boolean;
  /** the cover's side in px (56 where the list's rows carry a night's cover) */
  size?: number;
}) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setShow(true), 300);
    return () => clearTimeout(id);
  }, []);
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = root.current?.parentElement;
    return () => {
      if (!host) return;
      // gone because the list arrived (the host is still there): the rows that take its place come in, next frame;
      // the rows that were already beside it (read here, before the new ones are placed) stay as they are
      const old = new Set<Element>(host.querySelectorAll(STAGGER_ROW));
      requestAnimationFrame(() => staggerIn(host, old));
    };
  }, []);
  return (
    <div ref={root} role="status" aria-busy="true" aria-label={label} data-testid="skeleton-rows">
      {show &&
        Array.from({ length: n }, (_, i) => (
          <div key={i} className="cell" aria-hidden style={{ gap: 12 }}>
            {art && (
              <span className="skeleton skeleton-art flex-none" style={{ width: size, height: size }} />
            )}
            <span className="grid min-w-0 flex-1 gap-2">
              <span className="skeleton block" style={{ height: 14, width: `${TITLE[i % TITLE.length]}%` }} />
              <span className="skeleton block" style={{ height: 11, width: `${SUB[i % SUB.length]}%` }} />
            </span>
          </div>
        ))}
      {!show && <span className="sr-only">{label}</span>}
    </div>
  );
}
