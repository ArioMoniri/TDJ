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
import { flushSync } from "react-dom";
import { haptic } from "@/lib/haptics";
import { calm } from "@/lib/motion";
import {
  dragOffset,
  releaseVelocity,
  type Spring,
  springAtRest,
  springStep,
  trackVelocity,
  type Velocity,
} from "@/lib/nowDrag";
import {
  AWAY_OVERSHOOT,
  claims,
  clearOf,
  type Detent,
  insetScale,
  type MorphFrom,
  morphFrom,
  morphStyle,
  PANEL_RESPONSE,
  popStyle,
  releaseTarget,
  SHEET_RESPONSE,
  SLOP,
  type Zone,
} from "@/lib/sheetDrag";
import { recentTriggerBox, watchTriggers } from "@/lib/sheetOrigin";

/** Reduce Motion without Battery saver: the sheet fades in and out in place (Battery saver: there, then not) */
const fadeOnly = () =>
  !document.documentElement.classList.contains("power-saver") &&
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
const FADE_MS = 150;

/**
 * Where a drag of the sheet never starts: anything that takes the finger's travel itself (a field, a slider, a
 * reorder handle), and every hold-to-confirm control of the Booth (`.confirm-host`, components/booth/Confirm.tsx): a
 * hold there is a hold, its ring fills on its own clock and the sheet stays put under it. A plain button or a row is
 * not one of them: a press on it that travels is the sheet's drag, and the release of a drag is never a click.
 */
const NO_DRAG =
  'input, select, textarea, [role="slider"], [contenteditable=""], [contenteditable="true"], [data-reorder-handle], [data-no-sheet-drag], .confirm-host';
/** the centred panel has no height to travel: its spring runs over this many notional pixels */
const POP = 100;

type Geo = { top: number; bottom: number; width: number };
type Aim = "rest" | "medium" | "away";
type Gesture = {
  id: number;
  x0: number;
  y0: number;
  /** the sheet's offset when the finger took hold */
  base: number;
  zone: Zone;
  state: "pending" | "drag";
  /** the detent the sheet was resting at, or heading to */
  from: Detent;
  /** something between the press and the sheet was scrolled: the content keeps a pull down */
  scrolled: boolean;
  /** the furthest the finger went from where it took hold */
  travel: number;
  /** Reduce Motion, Battery saver: the sheet does not follow, a long enough drag still acts */
  still: boolean;
  /** a settle the press interrupted; a press that never becomes a drag lets it go on */
  held: Aim | null;
  track: Velocity;
};

/**
 * 2026-12 — a sheet follows the finger, as UIKit's does and as Now playing does here (components/booth/useNowDrag.ts
 * is the pattern). One value moves everything: `y`, the panel's offset from where its layout puts it. The finger sets
 * it 1:1 (a rubber band above the top detent); released, a critically damped spring takes it to a detent or away from
 * wherever it is, at the speed it had; a new press takes it back from the spring at any moment. The backdrop's dim is
 * read off the same value in the same frame. Only transform and opacity are written, and `will-change` only while it
 * moves (`data-moving`, redesign-motion.css). The maths is lib/sheetDrag.ts.
 *
 * Detents: the panel's height is its layout (`detent`, Sheet.tsx's max-height). Rising from medium, the layout
 * becomes large once (one layout, on the first pixel up) and the panel is offset back to where it was; settling to
 * medium from large, it travels there first and takes the medium layout at rest. Nothing is laid out per frame.
 *
 * A drag starts on the handle (the grabber and the title bar), or in the body while nothing in it is scrolled; never
 * on a field or a slider (NO_DRAG). On a wider window the panel is centred: it pops in and out on the same spring and
 * does not drag. In the calm modes nothing travels: the sheet is there, then it is not.
 */
export function useSheetDrag({
  panel,
  scrim,
  phone,
  detent,
  setDetent,
  canMedium,
  present,
  onClose,
  onGone,
}: {
  panel: RefObject<HTMLDivElement | null>;
  scrim: RefObject<HTMLElement | null>;
  phone: boolean;
  detent: Detent;
  setDetent: (d: Detent) => void;
  canMedium: boolean;
  /** false once the sheet was closed: it travels away, then `onGone` */
  present: boolean;
  onClose: () => void;
  onGone: () => void;
}) {
  const live = useRef({ phone, detent, setDetent, canMedium, present, onClose, onGone });
  live.current = { phone, detent, setDetent, canMedium, present, onClose, onGone };

  watchTriggers();
  const api = useMemo(() => {
    /** the centred panel grows from the control that opened it (lib/sheetOrigin.ts) */
    let morph: MorphFrom | null = null;
    /** reads the trigger's rect again (at the close) */
    let again: (() => { left: number; top: number; width: number; height: number } | null) | null = null;
    let s: Spring = { x: 0, v: 0 };
    let aim: Aim | null = null;
    let raf = 0;
    let moving = false;
    let entering = false;
    let g: Gesture | null = null;
    let eatClick = false;
    let geo: Geo = { top: 0, bottom: 0, width: 0 };
    /** the panel's place and width when it was last laid out at medium */
    let medium: { top: number; width: number } | null = null;

    const measure = () => {
      const el = panel.current;
      if (!el) return;
      const box = el.offsetParent as HTMLElement | null;
      geo = {
        top: el.offsetTop,
        bottom: box?.clientHeight ?? window.innerHeight,
        width: el.offsetWidth,
      };
      if (live.current.detent === "medium") medium = { top: geo.top, width: geo.width };
    };
    /** how far the panel is from the bottom edge */
    const room = () => Math.max(1, geo.bottom - geo.top);
    /** where medium is, as an offset of the large layout (0 when the layout is medium, or has no medium) */
    const mediumY = () => {
      const c = live.current;
      if (!c.canMedium || c.detent !== "large") return 0;
      if (medium) return Math.max(0, medium.top - geo.top);
      // never laid out at medium: the detent's cap (Sheet.tsx: 62dvh)
      return Math.max(0, room() - Math.min(room(), window.innerHeight * 0.62));
    };

    const apply = (y: number) => {
      const el = panel.current;
      if (!el) return;
      if (!live.current.phone) {
        const p = y / POP;
        const st = morph ? morphStyle(p, morph) : popStyle(p);
        el.style.transform = st.transform;
        el.style.opacity = String(st.opacity);
        if (scrim.current) scrim.current.style.opacity = String(st.opacity);
        return;
      }
      const mY = mediumY();
      const k = medium && geo.width > 0 ? insetScale(y, mY, medium.width / geo.width) : 1;
      el.style.transform = `translate3d(0, ${y}px, 0)${k !== 1 ? ` scaleX(${k})` : ""}`;
      // (a window that became phone-sized mid-flight: nothing of the centred panel's fade stays on it)
      if (el.style.opacity) el.style.opacity = "";
      if (scrim.current)
        scrim.current.style.opacity = String(1 - clearOf(geo.top + y, geo.top + mY, geo.bottom));
    };
    const lift = () => {
      if (moving) return;
      moving = true;
      panel.current?.setAttribute("data-moving", "");
      scrim.current?.setAttribute("data-moving", "");
    };
    /** in place and still: nothing of the travel is left on the elements */
    const rest = () => {
      const was = entering;
      moving = false;
      entering = false;
      aim = null;
      s = { x: 0, v: 0 };
      const el = panel.current;
      if (el) {
        el.removeAttribute("data-moving");
        el.classList.remove("glass-settling");
        el.style.transform = "";
        el.style.opacity = "";
      }
      if (scrim.current) {
        scrim.current.removeAttribute("data-moving");
        scrim.current.style.opacity = "";
      }
      if (was && live.current.phone) haptic(6);
    };
    const settle = (to: Aim, v?: number) => {
      cancelAnimationFrame(raf);
      lift();
      measure();
      const phoneNow = live.current.phone;
      const away = phoneNow ? room() : POP;
      const target = to === "rest" ? 0 : to === "medium" ? mediumY() : away * AWAY_OVERSHOOT;
      const response = phoneNow ? SHEET_RESPONSE : PANEL_RESPONSE;
      aim = to;
      if (v !== undefined) s = { x: s.x, v };
      apply(s.x);
      let last = performance.now();
      const tick = (now: number) => {
        // (a frame after a stall never jumps the spring)
        const dt = Math.min(0.064, Math.max(0, (now - last) / 1000));
        last = now;
        s = springStep(s, target, dt, response);
        if (to === "away") {
          if (s.x >= away) {
            s = { x: away, v: 0 };
            apply(away);
            aim = null;
            // closed by its owner: gone. Still open (the owner refused the close): it comes back
            if (!live.current.present) return live.current.onGone();
            return settle("rest");
          }
        } else if (springAtRest(s, target)) {
          if (to === "rest") return rest();
          // at the medium place of the large layout: take the medium layout (one layout, at rest)
          s = { x: target, v: 0 };
          apply(target);
          aim = null;
          flushSync(() => live.current.setDetent("medium"));
          // (relayout has put it in place; with the detent unchanged it is simply let go)
          if (aim === null && moving) Math.abs(s.x) > 0.5 ? settle("rest") : rest();
          return;
        }
        apply(s.x);
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };

    /** on mount: up from the bottom edge (phone), or popping in (wider) */
    const enter = () => {
      if (!panel.current) return;
      if (calm()) {
        if (fadeOnly()) {
          panel.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
          scrim.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: FADE_MS, easing: "ease-out" });
        }
        return;
      }
      measure();
      if (!live.current.phone) {
        const t = recentTriggerBox();
        if (t) {
          // (read before the first frame writes a transform: the panel's own place) it opens from the trigger's
          // rect, wherever on the screen that is (rg3: a Settings row far right of the centred panel)
          panel.current.style.transformOrigin = "50% 50%";
          morph = morphFrom(t.box, panel.current.getBoundingClientRect());
          again = t.again;
          // (where it came from, for the e2e: the trigger's centre, a page point)
          panel.current.dataset.origin = `${Math.round(t.box.left + t.box.width / 2)},${Math.round(t.box.top + t.box.height / 2)}`;
        }
      }
      entering = true;
      if (live.current.phone) panel.current.classList.add("glass-settling");
      s = { x: live.current.phone ? room() : POP, v: 0 };
      settle("rest");
    };
    /** closed by its owner (a button, Escape, the backdrop, a drag): it travels away, then it is gone */
    const leave = () => {
      g = null;
      if (panel.current && calm() && fadeOnly()) {
        cancelAnimationFrame(raf);
        const opts = { duration: FADE_MS, easing: "ease-in", fill: "forwards" } as const;
        scrim.current?.animate([{ opacity: 1 }, { opacity: 0 }], opts);
        const a = panel.current.animate([{ opacity: 1 }, { opacity: 0 }], opts);
        a.onfinish = a.oncancel = () => live.current.onGone();
        return;
      }
      if (calm() || !panel.current) {
        cancelAnimationFrame(raf);
        // gone at once (after this commit: AnimatePresence notes the exit in its own layout effect, after ours)
        queueMicrotask(() => live.current.onGone());
        return;
      }
      if (live.current.phone) panel.current.classList.add("glass-settling");
      if (aim === "away") return;
      if (!moving) {
        measure();
        // at rest the panel's rect is its layout: it goes back into where its trigger is now
        const b = morph && again?.();
        if (b && panel.current) morph = morphFrom(b, panel.current.getBoundingClientRect());
      }
      settle("away");
    };
    /**
     * The layout changed detent (a drag up from medium, a field taking the focus, the settle to medium arriving):
     * the panel is offset so that it is where it was, and let go from there.
     */
    const relayout = () => {
      const old = geo;
      measure();
      if (!live.current.phone || !live.current.present || calm()) return;
      const delta = old.top - geo.top;
      s = { x: s.x + delta, v: s.v };
      if (g) g.base += delta;
      if (g?.state === "drag") return apply(s.x);
      if (aim) return settle(aim);
      if (Math.abs(s.x) > 0.5) settle("rest");
      else if (moving) rest();
    };
    const dispose = () => {
      cancelAnimationFrame(raf);
      g = null;
    };

    const zoneOf = (target: EventTarget | null): Zone | null => {
      const el = panel.current;
      const c = live.current;
      // (React events cross portals: a sheet opened from inside this one is not this one's)
      if (!el || !c.phone || !c.present || aim === "away") return null;
      if (!(target instanceof Element) || !el.contains(target)) return null;
      if (target.closest(NO_DRAG)) return null;
      if (target.closest("[data-sheet-handle]")) return "handle";
      // something under the finger keeps the touch for itself (a seek bar, a swipe row)
      for (let at: Element | null = target; at && at !== el; at = at.parentElement) {
        const ta = getComputedStyle(at).touchAction;
        if (ta === "none" || ta === "pan-x") return null;
      }
      return "body";
    };
    const scrolledAbove = (target: EventTarget | null) => {
      const el = panel.current;
      for (let at = target instanceof Element ? target : null; at && at !== el; at = at.parentElement)
        if (at.scrollTop > 0) return true;
      return false;
    };
    const canRaise = () => live.current.canMedium && live.current.detent === "medium";
    const capture = (id: number) => {
      try {
        panel.current?.setPointerCapture(id);
      } catch {}
    };
    const take = (cur: Gesture, y: number, t: number) => {
      cur.state = "drag";
      cur.y0 = y;
      cur.travel = SLOP;
      cur.track = trackVelocity(null, y, t);
      capture(cur.id);
      if (cur.still) return;
      cancelAnimationFrame(raf);
      aim = null;
      lift();
      measure();
      cur.base = s.x;
      apply(s.x);
    };
    /** `first`: a touch decides on its first move (the browser would take it for a scroll otherwise) */
    const move = (x: number, y: number, t: number, first = false) => {
      const cur = g;
      if (!cur) return;
      const dx = x - cur.x0;
      const dy = y - cur.y0;
      if (cur.state === "pending") {
        const far = Math.hypot(dx, dy);
        if (far < SLOP && !(first && far > 0)) return;
        if (!claims(cur.zone, dx, dy, cur.scrolled, canRaise())) {
          g = null;
          if (cur.held) settle(cur.held);
          return;
        }
        take(cur, y, t);
        return;
      }
      cur.travel = Math.max(cur.travel, Math.abs(dy));
      cur.track = trackVelocity(cur.track, y, t);
      if (cur.still) return;
      // the first pixel above medium: the layout becomes large, once (relayout keeps the panel where it is)
      if (cur.base + dy < 0 && canRaise()) flushSync(() => live.current.setDetent("large"));
      s = { x: dragOffset(cur.base + dy, room()), v: cur.track.v };
      apply(s.x);
    };
    const go = (target: Detent | "dismiss", v: number) => {
      const c = live.current;
      if (target === "dismiss") {
        settle("away", v);
        return c.onClose();
      }
      if (target === "large") {
        if (c.detent !== "large") flushSync(() => c.setDetent("large"));
        return settle("rest", v);
      }
      settle(c.detent === "medium" ? "rest" : "medium", v);
    };
    const release = (t: number, cancelled = false) => {
      const cur = g;
      g = null;
      if (!cur) return;
      if (cur.state !== "drag") {
        // a press that never moved, on a sheet in flight: the flight goes on
        if (cur.held) settle(cur.held);
        return;
      }
      const c = live.current;
      const v = cancelled ? 0 : releaseVelocity(cur.track, t);
      if (cur.travel >= SLOP && !cancelled) {
        eatClick = true;
        setTimeout(() => {
          eatClick = false;
        }, 60);
      }
      if (cur.still) {
        // nothing followed the finger; a long enough drag still acts, at once
        if (cancelled) return;
        const to = releaseTarget(cur.from, cur.track.y - cur.y0, v, c.canMedium);
        if (to === "dismiss") c.onClose();
        else if (to !== c.detent) c.setDetent(to);
        return;
      }
      // how far the sheet's top is from the detent the finger took it at
      const off = cur.from === "medium" && c.detent === "large" ? s.x - mediumY() : s.x;
      const to = cancelled ? cur.from : releaseTarget(cur.from, off, v, c.canMedium);
      if (to !== cur.from && to !== "dismiss") haptic(6);
      go(to, v);
    };

    const handlers = {
      onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
        if (g || (e.pointerType === "mouse" && e.button !== 0)) return;
        const zone = zoneOf(e.target);
        if (!zone) return;
        const still = calm();
        g = {
          id: e.pointerId,
          x0: e.clientX,
          y0: e.clientY,
          base: s.x,
          zone,
          state: "pending",
          from: aim === "medium" ? "medium" : live.current.detent,
          scrolled: scrolledAbove(e.target),
          travel: 0,
          still,
          held: null,
          track: trackVelocity(null, e.clientY, e.timeStamp),
        };
        // rising or settling: the finger has it from where it is, now
        if (aim && !still) {
          g.held = aim;
          cancelAnimationFrame(raf);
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
        // the system took the touch (a scroll began): back to where the sheet was
        if (g && e.pointerId === g.id) release(e.timeStamp, true);
      },
      // the release of a drag is not a click on what lay under it
      onClickCapture: (e: MouseEvent<HTMLDivElement>) => {
        if (!eatClick) return;
        eatClick = false;
        e.preventDefault();
        e.stopPropagation();
      },
      // (a mouse on a picture would otherwise pick the picture up)
      onDragStart: (e: DragEvent<HTMLDivElement>) => {
        if (g) e.preventDefault();
      },
    };
    /**
     * Touch: the browser would take a vertical drag for a scroll (and cancel the pointer). The first touchmove
     * decides, and a drag of the sheet keeps its touch (the same in WebKit and Chromium; no `touch-action` trick).
     */
    const onTouchMove = (e: TouchEvent) => {
      if (!g || e.touches.length !== 1) return;
      const t = e.touches[0]!;
      if (g.state === "pending") move(t.clientX, t.clientY, e.timeStamp, true);
      if (g?.state === "drag" && !g.still && e.cancelable) e.preventDefault();
    };
    return { handlers, enter, leave, relayout, dispose, onTouchMove };
  }, [panel, scrim]);

  useLayoutEffect(() => {
    api.enter();
    return api.dispose;
  }, [api]);
  const first = useRef(true);
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when the layout's detent changed
  useLayoutEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    api.relayout();
  }, [api, detent]);
  useLayoutEffect(() => {
    if (!present) api.leave();
  }, [api, present]);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    el.addEventListener("touchmove", api.onTouchMove, { passive: false });
    return () => el.removeEventListener("touchmove", api.onTouchMove);
  }, [api, panel]);
  return api.handlers;
}
