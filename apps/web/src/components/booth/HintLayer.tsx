"use client";
import "../ui/indicators.css";
import { useReducedMotion } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { hoverHintAllowed } from "@/lib/hoverGate";
import { type Box, placeTagEl } from "@/lib/tipPlace";
import { coversShield, forPointer, HIDE_HINTS_EVENT, keyboardFocus } from "../ui/Tip";

/**
 * Hover / long-press explanations for any element with `data-hint` inside the page: a pointer shows the bubble
 * after a short rest, a finger after a 0.5 s press (the tap that follows is swallowed), the keyboard on focus.
 * One fixed bubble, so a scrolling list never clips it.
 */
export function HintLayer() {
  const [hint, setHint] = useState<{ text: string; x: number; y: number; below: boolean; box: Box } | null>(
    null,
  );
  const tagRef = useRef<HTMLDivElement | null>(null);
  // 2026-12: measured once rendered and kept whole inside the viewport and below the title strip (lib/tipPlace.ts)
  useLayoutEffect(() => {
    if (hint && tagRef.current) placeTagEl(tagRef.current, hint.box, hint.below ? "below" : "above");
  }, [hint]);
  const reduced = useReducedMotion();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const swallow = useRef(false);
  useEffect(() => {
    const target = (ev: Event) =>
      (ev.target as Element | null)?.closest?.<HTMLElement>("[data-hint]") ?? null;
    // the element the hint explains: once it leaves the page (a dismissed banner), so does the hint
    let anchor: HTMLElement | null = null;
    let anchorHint: string | undefined;
    let watch: ReturnType<typeof setInterval> | null = null;
    const show = (el: HTMLElement, touch = false) => {
      const raw = el.dataset.hint;
      if (!raw) return;
      // 2026-11: a keyboard shortcut in the words only where there is a keyboard or a pointer
      const text = forPointer(raw, touch);
      const r = el.getBoundingClientRect();
      const below = r.top < 90;
      // never over an open panel's controls (the Controls panel over the transport)
      if (below ? coversShield(el, r.bottom, r.bottom + 72) : coversShield(el, r.top - 72, r.top)) return;
      anchor = el;
      anchorHint = raw;
      if (!watch)
        watch = setInterval(() => {
          // 2026-12 (the DJ walkthrough: "Play (space)" stayed over the bar after Start): the hint also goes when
          // its element now explains something else (React keeps the node: Play becomes Pause in place)
          if (anchor && (!anchor.isConnected || anchor.dataset.hint !== anchorHint)) hide();
        }, 250);
      setHint({
        text,
        x: r.left + r.width / 2,
        y: below ? r.bottom + 8 : r.top - 8,
        below,
        box: { left: r.left, top: r.top, width: r.width, height: r.height },
      });
    };
    const clear = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
    };
    // hover hints for a real pointer: a mouse, or an iPad's trackpad (wave 2: the iPad reports `hover: none`, so the
    // media check alone left its trackpad without hints); a phone keeps the check (its mouse is only ever emulated),
    // and never the mouse a touch screen emulates right after a tap
    const canHover = typeof matchMedia === "function" && matchMedia("(hover: hover)").matches;
    let lastTouch = Number.NEGATIVE_INFINITY;
    // DJ round 5: the mouse a touch screen emulates never moves; a real one (an iPad trackpad) does (hoverGate.ts)
    let touchSeen = false;
    let touchPos: { x: number; y: number } | null = null;
    let mouseMoved = false;
    const over = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const ok = hoverHintAllowed({
        canHover,
        width: window.innerWidth,
        sinceTouchMs: ev.timeStamp - lastTouch,
        mouseMovedSinceTouch: mouseMoved,
        touchSeen,
      });
      if (!ok) return;
      const el = target(ev);
      clear();
      if (!el) return setHint(null);
      timer.current = setTimeout(() => {
        shownAt = { x: ev.clientX, y: ev.clientY };
        show(el);
      }, 350);
    };
    // 2026-11 (an iPad trackpad: a tanda's hint sat over Last 4 tandas and Birthday vals): a hover hint needs the
    // pointer at rest — any move restarts the wait, and a move of a few px once it shows takes it away, so it never
    // covers the control the DJ is heading for
    let shownAt: { x: number; y: number } | null = null;
    // 2026-11: a finger that moves is a drag (a transition edge, a fader), not a long press: no hint, and the next
    // tap is never swallowed (a slow drag on a phone used to eat the following tap on Save)
    let touchAt: { x: number; y: number } | null = null;
    const move = (ev: PointerEvent) => {
      if (
        ev.pointerType === "mouse" &&
        !mouseMoved &&
        (!touchPos || Math.hypot(ev.clientX - touchPos.x, ev.clientY - touchPos.y) > 8)
      )
        mouseMoved = true;
      if (ev.pointerType !== "mouse") {
        if (touchAt && Math.hypot(ev.clientX - touchAt.x, ev.clientY - touchAt.y) > 8) {
          touchAt = null;
          clear();
          if (swallow.current) {
            swallow.current = false;
            setHint(null);
          }
        }
        return;
      }
      if (shownAt && Math.hypot(ev.clientX - shownAt.x, ev.clientY - shownAt.y) > 6) {
        const was = anchor;
        shownAt = null;
        clear();
        setHint(null);
        // 2026-12: the move that takes one hint away may have landed on another hinted element (its pointerover
        // came just before this move, and its wait was cleared with the old hint): its own rest starts here, else
        // it stayed unexplained until the pointer left and came back
        const el = target(ev);
        if (el && el !== was)
          timer.current = setTimeout(() => {
            shownAt = { x: ev.clientX, y: ev.clientY };
            show(el);
          }, 450);
        return;
      }
      if (timer.current && !shownAt) {
        const el = target(ev);
        clear();
        if (el)
          timer.current = setTimeout(() => {
            shownAt = { x: ev.clientX, y: ev.clientY };
            show(el);
          }, 450);
      }
    };
    document.addEventListener("pointermove", move);
    const down = (ev: PointerEvent) => {
      // a click takes a hover hint away (it explained what is now being done)
      if (ev.pointerType === "mouse") return hide();
      lastTouch = ev.timeStamp;
      touchSeen = true;
      mouseMoved = false;
      touchPos = { x: ev.clientX, y: ev.clientY };
      touchAt = { x: ev.clientX, y: ev.clientY };
      const el = target(ev);
      clear();
      setHint(null);
      // 2026-12 (iPad: "Drag or tap to move inside the song" stayed over the title): a hold on a slider is a drag,
      // never a request for its hint — touch never shows a slider's hint, so nothing sticks once the finger lifts
      if (!el || el.matches('[role="slider"], input[type="range"]') || el.querySelector('[role="slider"]'))
        return;
      timer.current = setTimeout(() => {
        swallow.current = true;
        show(el, true);
      }, 500);
    };
    const up = (ev: PointerEvent) => {
      // a touch that ends (a drag of the seek bar can last seconds) counts from its end: the mouse events a touch
      // screen makes of it afterwards never show a hover hint that then stays over the title
      if (ev.pointerType !== "mouse") lastTouch = ev.timeStamp;
      clear();
      if (swallow.current) setTimeout(() => setHint(null), 1800);
    };
    const click = (ev: MouseEvent) => {
      if (!swallow.current) return;
      swallow.current = false;
      ev.preventDefault();
      ev.stopPropagation();
    };
    const focus = (ev: FocusEvent) => {
      const el = target(ev);
      if (el && keyboardFocus(ev.target as Element, ev.timeStamp)) show(el);
      else setHint(null);
    };
    function hide() {
      clear();
      anchor = null;
      if (watch) clearInterval(watch);
      watch = null;
      setHint(null);
    }
    // 2026-12 (design gate: the seek bar's hint stayed over the artist line once the pointer had left): leaving the
    // explained element, or the window, takes its hint (and a pending one) away, whatever the moves in between
    const out = (ev: PointerEvent) => {
      if (ev.pointerType !== "mouse") return;
      const from = target(ev);
      const to =
        ev.relatedTarget instanceof Element ? ev.relatedTarget.closest<HTMLElement>("[data-hint]") : null;
      if (from && from === to) return;
      if (anchor && (!(ev.relatedTarget instanceof Node) || !anchor.contains(ev.relatedTarget))) hide();
      else if (!to) clear();
    };
    const focusOut = (ev: FocusEvent) => {
      if (anchor && ev.target instanceof Node && anchor.contains(ev.target) && !shownAt) hide();
    };
    document.addEventListener("pointerover", over);
    document.addEventListener("pointerout", out);
    document.addEventListener("focusout", focusOut);
    window.addEventListener("blur", hide);
    document.addEventListener("pointerdown", down);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", hide);
    document.addEventListener("click", click, true);
    document.addEventListener("focusin", focus);
    document.addEventListener("scroll", hide, true);
    document.addEventListener("keydown", hide);
    window.addEventListener(HIDE_HINTS_EVENT, hide);
    return () => {
      clear();
      if (watch) clearInterval(watch);
      window.removeEventListener(HIDE_HINTS_EVENT, hide);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("focusout", focusOut);
      window.removeEventListener("blur", hide);
      document.removeEventListener("pointerover", over);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", hide);
      document.removeEventListener("click", click, true);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("scroll", hide, true);
      document.removeEventListener("keydown", hide);
    };
  }, []);
  if (!hint) return null;
  return (
    <div
      ref={tagRef}
      className="booth-hint"
      role="tooltip"
      data-testid="booth-hint"
      style={{
        left: Math.max(
          12,
          Math.min(hint.x - 160, (typeof window !== "undefined" ? window.innerWidth : 1000) - 332),
        ),
        ...(hint.below
          ? { top: hint.y }
          : { bottom: (typeof window !== "undefined" ? window.innerHeight : 800) - hint.y }),
        animation: reduced ? "none" : undefined,
      }}
    >
      {hint.text}
    </div>
  );
}
