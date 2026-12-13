"use client";
import { type RefObject, useEffect, useRef } from "react";
import { staggerIn } from "@/lib/stagger";

/**
 * 2026-12 — a list whose rows arrive after a load: `const ref = useStaggerIn<HTMLUListElement>(rows !== null)` and
 * `<ul ref={ref}>`. The first time `ready` is true the rows on screen come in one after the other (lib/stagger.ts);
 * never again for this mount, whatever re-renders or scrolls.
 */
export function useStaggerIn<T extends HTMLElement>(ready: boolean): RefObject<T | null> {
  const ref = useRef<T>(null);
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    done.current = true;
    staggerIn(ref.current);
  }, [ready]);
  return ref;
}
