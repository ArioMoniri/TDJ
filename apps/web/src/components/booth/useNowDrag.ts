"use client";
import {
  type DragEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";
import { hasNative } from "@/lib/app/native";
import { calm } from "@/lib/motion";
import {
  dragOffset,
  progressOf,
  releaseVelocity,
  type Spring,
  shouldDismiss,
  springAtRest,
  springStep,
  trackVelocity,
  type Velocity,
} from "@/lib/nowDrag";
import { type CoverGhost, coverGhost, nowSourceBox, takeNowSource } from "@/lib/nowMorph";

/** a finger has to travel this far before a press becomes a drag (px) */
const SLOP = 6;
/**
 * Where a drag of the view never starts: anything that answers a press itself. The seek bar, the transport, a fader
 * and a reorder handle keep their own gestures; the view's drag only ever moves or closes the view (it calls nothing
 * of the Booth's).
 */
const NO_DRAG =
  'button, a[href], input, select, textarea, label, [role="slider"], [role="tab"], [contenteditable], [data-reorder-handle], [data-no-view-drag], .now-progress, .now-transport';

type Zone = "bar" | "cover" | "any";
type Gesture = {
  id: number;
  x0: number;
  y0: number;
  /** the view's offset when the finger took hold */
  base: number;
  zone: Zone;
  state: "pending" | "drag";
  /** the furthest the finger went from where it took hold */
  travel: number;
  /** Reduce Motion, Battery saver: the view does not follow, a long enough drag still closes it */
  still: boolean;
  track: Velocity;
};

/**
 * 2026-12 — Now playing follows the finger (Apple Music's player). One value moves everything: `y`, the view's offset
 * from its open place. The finger sets it 1:1 (a rubber band above the top); released, a critically damped spring
 * takes it to 0 (open) or to the view's height (away) from wherever it is, at the speed it had; a new press takes it
 * back from the spring at any moment. The backdrop's dim and the cover's travel (lib/nowMorph.ts) are read off the
 * same value in the same frame. Only transform and opacity are written, and `will-change` only while it moves
 * (`data-moving`, motion.css). The maths is lib/nowDrag.ts.
 *
 * A drag starts on the bar, or on the cover while everything that scrolls above it is at its top; never on a control
 * (NO_DRAG). Scrolling the lyrics or the page stays a scroll. `closing` is the store's word (the close button, Escape,
 * the back gesture): the view then travels away and `onGone` unmounts it.
 */
export function useNowDrag({
  view,
  scrim,
  ghost,
  closing,
  close,
  reopen,
  onGone,
}: {
  view: RefObject<HTMLDivElement | null>;
  scrim: RefObject<HTMLDivElement | null>;
  ghost: RefObject<HTMLDivElement | null>;
  closing: boolean;
  close: () => void;
  reopen: () => void;
  onGone: () => void;
}) {
  const live = useRef({ closing, close, reopen, onGone });
  live.current = { closing, close, reopen, onGone };

  const api = useMemo(() => {
    let s: Spring = { x: 0, v: 0 };
    let aim: "open" | "away" | null = null;
    let raf = 0;
    let moving = false;
    let morph: CoverGhost | null = null;
    let g: Gesture | null = null;
    let eatClick = false;
    /** the cover the view was opened from, taken once (a second mount of the effect in development keeps it) */
    let born: ReturnType<typeof takeNowSource> | undefined;

    const height = () => view.current?.offsetHeight || window.innerHeight;

    const apply = (y: number, h: number) => {
      const p = progressOf(y, h);
      if (view.current) view.current.style.transform = `translate3d(0, ${y}px, 0)`;
      if (scrim.current) scrim.current.style.opacity = String(1 - p);
      morph?.set(p);
    };
    const lift = () => {
      if (moving) return;
      moving = true;
      view.current?.setAttribute("data-moving", "");
      scrim.current?.setAttribute("data-moving", "");
    };
    /** open and still: nothing of the travel is left behind (fixed descendants keep the viewport) */
    const rest = () => {
      moving = false;
      aim = null;
      s = { x: 0, v: 0 };
      morph?.remove();
      morph = null;
      view.current?.removeAttribute("data-moving");
      scrim.current?.removeAttribute("data-moving");
      if (view.current) view.current.style.transform = "";
      if (scrim.current) scrim.current.style.opacity = "";
    };
    const morphTo = (to: ReturnType<typeof nowSourceBox>) => {
      if (morph || !to || !view.current || !ghost.current) return;
      morph = coverGhost(view.current, ghost.current, to, s.x);
    };
    const settle = (to: "open" | "away", v?: number) => {
      cancelAnimationFrame(raf);
      lift();
      const h = height();
      const target = to === "open" ? 0 : h;
      aim = to;
      if (v !== undefined) s = { x: s.x, v };
      // (the layers are promoted with their values already on them: never a frame at the stylesheet's)
      apply(s.x, h);
      let last = performance.now();
      const tick = (now: number) => {
        // (a frame after a stall never jumps the spring)
        const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
        last = now;
        s = springStep(s, target, dt);
        if (springAtRest(s, target) || (to === "away" && s.x >= target - 0.5)) {
          if (to === "open") return rest();
          s = { x: target, v: 0 };
          apply(target, h);
          aim = null;
          return live.current.onGone();
        }
        apply(s.x, h);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    /** on mount: up from the bottom edge, the cover from the cover it was opened from */
    const enter = () => {
      if (calm() || !view.current) return;
      const h = height();
      s = { x: 0, v: 0 };
      lift();
      if (born === undefined) born = takeNowSource();
      morphTo(born);
      s = { x: h, v: 0 };
      apply(h, h);
      settle("open");
    };
    /** the store closed or opened the view (the close button, Escape, the back gesture, opened again meanwhile) */
    const follow = (closed: boolean) => {
      if (g?.state === "drag") return;
      if (closed) {
        if (calm()) return live.current.onGone();
        if (aim === "away") return;
        morphTo(nowSourceBox());
        settle("away");
      } else if (aim !== "open" && moving) settle("open");
    };
    const dispose = () => {
      cancelAnimationFrame(raf);
      morph?.remove();
      morph = null;
      g = null;
    };

    const zoneOf = (target: EventTarget | null): Zone | null => {
      const v = view.current;
      if (!v || !(target instanceof Element) || !v.contains(target)) return null;
      // on its way out its content is inert: the whole view is the handle
      if (live.current.closing) return "any";
      if (target.closest(NO_DRAG)) return null;
      if (target.closest(".now-view-bar")) return "bar";
      if (!target.closest(".now-cover-wrap")) return null;
      // the cover drags the view only while nothing above it is scrolled
      for (let el = target.parentElement; el && el !== v; el = el.parentElement)
        if (el.scrollTop > 0) return null;
      return "cover";
    };
    const capture = (id: number) => {
      try {
        view.current?.setPointerCapture(id);
      } catch {}
    };
    const take = (cur: Gesture, y: number, t: number) => {
      cur.state = "drag";
      cur.y0 = y;
      cur.track = trackVelocity(null, y, t);
      capture(cur.id);
      if (cur.still) return;
      cancelAnimationFrame(raf);
      aim = null;
      lift();
      morphTo(nowSourceBox());
      apply(s.x, height());
    };
    const move = (x: number, y: number, t: number) => {
      const cur = g;
      if (!cur) return;
      const dx = x - cur.x0;
      const dy = y - cur.y0;
      if (cur.state === "pending") {
        if (Math.hypot(dx, dy) < SLOP) return;
        // sideways, or up from the cover: not the view's (the page scrolls)
        if (Math.abs(dy) <= Math.abs(dx) || (cur.zone === "cover" && dy < 0)) {
          g = null;
          return;
        }
        cur.travel = SLOP;
        take(cur, y, t);
        return;
      }
      cur.travel = Math.max(cur.travel, Math.abs(dy));
      cur.track = trackVelocity(cur.track, y, t);
      if (cur.still) return;
      const h = height();
      s = { x: dragOffset(cur.base + dy, h), v: cur.track.v };
      apply(s.x, h);
    };
    /** Reduce Motion: nothing followed the finger; the view leaves on a short fade (at once in Battery saver) */
    const fadeAway = () => {
      const v = view.current;
      const done = () => live.current.close();
      if (!v || document.documentElement.classList.contains("power-saver")) return done();
      try {
        const a = v.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
        a.onfinish = done;
        a.oncancel = done;
      } catch {
        done();
      }
    };
    const release = (t: number) => {
      const cur = g;
      g = null;
      if (cur?.state !== "drag") return;
      const h = height();
      const v = releaseVelocity(cur.track, t);
      if (cur.travel >= SLOP) {
        eatClick = true;
        setTimeout(() => {
          eatClick = false;
        }, 60);
      }
      if (cur.still) {
        if (shouldDismiss(cur.track.y - cur.y0, v, h)) fadeAway();
        return;
      }
      // a press that never moved, on a view in flight: it stays (opening goes on, closing comes back)
      const away = cur.travel >= SLOP && shouldDismiss(s.x, v, h);
      settle(away ? "away" : "open", cur.travel >= SLOP ? v : 0);
      if (away) live.current.close();
      else if (live.current.closing) live.current.reopen();
    };

    const handlers = {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        if (g || (e.pointerType === "mouse" && e.button !== 0)) return;
        const zone = zoneOf(e.target);
        if (!zone) return;
        // in the Mac app the bar moves the window (data-tauri-drag-region): a mouse there never drags the view too
        if (zone === "bar" && e.pointerType === "mouse" && hasNative()) return;
        const still = calm();
        g = {
          id: e.pointerId,
          x0: e.clientX,
          y0: e.clientY,
          base: s.x,
          zone,
          state: "pending",
          travel: 0,
          still,
          track: trackVelocity(null, e.clientY, e.timeStamp),
        };
        // opening or closing: the finger has it from where it is, now
        if (aim && !still) {
          take(g, e.clientY, e.timeStamp);
          s = { x: s.x, v: 0 };
        }
      },
      onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
        if (g && e.pointerId === g.id) move(e.clientX, e.clientY, e.timeStamp);
      },
      onPointerUp: (e: PointerEvent<HTMLDivElement>) => {
        if (g && e.pointerId === g.id) release(e.timeStamp);
      },
      onPointerCancel: (e: PointerEvent<HTMLDivElement>) => {
        if (!g || e.pointerId !== g.id) return;
        const cur = g;
        g = null;
        // the system took the touch: back to where the view was heading
        if (cur.state === "drag" && !cur.still) settle(live.current.closing ? "away" : "open", 0);
      },
      // the release of a drag is not a click on what lay under it
      onClickCapture: (e: MouseEvent<HTMLDivElement>) => {
        if (!eatClick) return;
        eatClick = false;
        e.preventDefault();
        e.stopPropagation();
      },
      // (a mouse on the cover would otherwise pick the picture up)
      onDragStart: (e: DragEvent<HTMLDivElement>) => {
        if (g) e.preventDefault();
      },
    };
    /**
     * Touch: the browser would take a vertical drag for a scroll (and cancel the pointer). The first touchmove
     * decides, and a drag of the view keeps its touch (WebKit has no `touch-action: pan-up`; this works in both).
     */
    const onTouchMove = (e: TouchEvent) => {
      if (!g || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      if (g.state === "pending") move(t.clientX, t.clientY, e.timeStamp);
      if (g?.state === "drag" && !g.still && e.cancelable) e.preventDefault();
    };
    return { handlers, enter, follow, dispose, onTouchMove };
  }, [view, scrim, ghost]);

  useLayoutEffect(() => {
    api.enter();
    return api.dispose;
  }, [api]);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    api.follow(closing);
  }, [api, closing]);
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    v.addEventListener("touchmove", api.onTouchMove, { passive: false });
    return () => v.removeEventListener("touchmove", api.onTouchMove);
  }, [api, view]);
  return api.handlers;
}
