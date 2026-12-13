"use client";
import { motion, useReducedMotion } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import { calm, ease, t } from "@/lib/motion";
import { fromHistory, RESTORE_WINDOW_MS, reachable, scrollMemory } from "@/lib/scrollMemory";

/** the places pages were left at, for this visit */
const places = scrollMemory();
const here = () => window.location.pathname + window.location.search;

/** the rise: this far (px), this long (ms) */
const RISE_PX = 8;
const RISE_MS = 320;
/** at most this many elements are asked for their position before a block is left alone */
const SCAN_BUDGET = 1500;

/**
 * The blocks of a page that may rise: the children of its root (a root with one child is followed down). Never a
 * block that holds something fixed to the window (a bar, the Booth's transport, a floating button): a transform on
 * its ancestor would carry it along and place it against that ancestor. A block too large to be sure of stays too.
 */
function risers(wrapper: HTMLElement): HTMLElement[] {
  let host: Element = wrapper;
  for (let depth = 0; depth < 3 && host.children.length === 1; depth++) host = host.children[0]!;
  const out: HTMLElement[] = [];
  let budget = SCAN_BUDGET;
  const edge = window.innerHeight;
  for (const block of host.children) {
    if (!(block instanceof HTMLElement) || out.length >= 12) continue;
    const box = block.getBoundingClientRect();
    if (box.height === 0 || box.bottom < 0 || box.top > edge) continue;
    let fixed = getComputedStyle(block).position === "fixed";
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT);
    while (!fixed && walk.nextNode()) {
      if (--budget < 0) fixed = true;
      else fixed = getComputedStyle(walk.currentNode as Element).position === "fixed";
    }
    if (!fixed) out.push(block);
  }
  return out;
}

/**
 * Pages are siblings: one fade on arrival, never a directional slide, never two.
 *
 * Round 23: this used to be `AnimatePresence mode="wait"` keyed by the path. In the App Router `children` is the
 * layout router, which renders the *current* segment from context, so the leaving copy already showed the new page:
 * the new page faded out, then mounted again and faded in (the "jump" after every tab tap), and the scroll-to-top
 * ran only after the exit. Now the keyed wrapper only enters; Next resets the scroll on navigation.
 *
 * 2026-12: with the fade the page's content rises 8 px into place (its blocks, each on its own transform, run by the
 * Web Animations API on the compositor and gone when done). The bars stay where they are: the wrapper itself is never
 * transformed (it holds the page's fixed bars), and a block that holds one does not rise. Not in the Booth (its
 * surface arrives as it always did), not when the page comes back scrolled, not in the calm modes.
 * And Back returns to where the page was: the place is kept per address (lib/scrollMemory.ts) and taken again once
 * the page has drawn enough of itself to be scrolled there; the first touch of the user ends the attempt.
 * The View Transitions API was weighed and left out: it holds the whole window's rendering and input until the new
 * route has rendered, the Booth's meters and transport included, which a live set cannot give away.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const path = usePathname();
  const r = useReducedMotion();
  // Opacity only: a transform on this wrapper would carry the page's fixed bars (the phone's primary bar) with it.
  // The first page of a visit appears without an entrance (as AnimatePresence initial={false} did).
  const navigated = useRef(false);
  const wrap = useRef<HTMLDivElement>(null);
  const popped = useRef(Number.NEGATIVE_INFINITY);

  // where each page is left: every scroll is written under the address on screen. Not between a Back and its page:
  // the address is already the page's to come while the one on screen is still the one being left
  useEffect(() => {
    const onScroll = () => {
      if (!fromHistory(performance.now() - popped.current)) places.remember(here(), window.scrollY);
    };
    const onPop = () => {
      popped.current = performance.now();
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("popstate", onPop, true);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("popstate", onPop, true);
    };
  }, []);

  useLayoutEffect(() => {
    if (!navigated.current) {
      navigated.current = true;
      return;
    }
    const back = fromHistory(performance.now() - popped.current);
    popped.current = Number.NEGATIVE_INFINITY;
    const target = back ? places.recall(here()) : 0;
    const el = wrap.current;
    if (!el) return;

    if (target > 0) {
      // Back: to where the page was, as soon as it is tall enough; the user's own first move ends the attempt
      let ro: ResizeObserver | null = null;
      const stop = () => {
        ro?.disconnect();
        clearTimeout(timer);
        for (const ev of GIVE_UP) window.removeEventListener(ev, stop, true);
      };
      const tryNow = () => {
        if (!reachable(target, document.documentElement.scrollHeight, window.innerHeight)) return;
        window.scrollTo({ top: target, behavior: "instant" });
        stop();
      };
      const timer = setTimeout(stop, RESTORE_WINDOW_MS);
      for (const ev of GIVE_UP) window.addEventListener(ev, stop, { capture: true, passive: true });
      if (typeof ResizeObserver === "function") {
        ro = new ResizeObserver(tryNow);
        ro.observe(el);
      }
      tryNow();
      return stop;
    }

    if (calm() || path.startsWith("/booth") || window.scrollY > 0) return;
    const running = risers(el).map((block) =>
      block.animate(
        [{ transform: `translate3d(0, ${RISE_PX}px, 0)` }, { transform: "translate3d(0, 0, 0)" }],
        { duration: RISE_MS, easing: `cubic-bezier(${ease.out.join(",")})` },
      ),
    );
    return () => {
      for (const a of running) a.cancel();
    };
  }, [path]);

  return (
    <motion.div
      ref={wrap}
      key={path}
      data-testid="page-transition"
      initial={navigated.current ? { opacity: 0 } : false}
      animate={{ opacity: 1, transition: r ? t.press : t.fade }}
    >
      {children}
    </motion.div>
  );
}

/** what the user does to say "I am scrolling now" */
const GIVE_UP = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
