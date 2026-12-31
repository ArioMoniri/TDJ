"use client";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useSaving } from "@/lib/power";
import "./fit-text.css";

/** px per second of the loop's scroll (Apple Music's now-playing title moves about this slowly) */
const SPEED = 28;
/** the loop's pause at each end, ms */
const HOLD = 2000;
/** a cut title slides to its end and back once, then rests (a hover or focus plays it again) */
const LOOPS = 1;
/** a revealed label moves a little faster: it is read on purpose (hover / focus), not watched */
const REVEAL_SPEED = 40;
/** the reveal's pause before it moves and at the end, ms */
const REVEAL_START = 250;
const REVEAL_END = 1100;
/** touch screens (no hover): a cut label reveals itself about this often, ms */
const TOUCH_EVERY = 5000;
/** the controls that carry a label: a hover or focus anywhere on them reveals it */
const HOST = "button, a, summary, label, [role='button'], [role='link'], [tabindex]";

function useMedia(q: string): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (typeof matchMedia !== "function") return;
    const mq = matchMedia(q);
    const set = () => setOn(mq.matches);
    set();
    mq.addEventListener?.("change", set);
    return () => mq.removeEventListener?.("change", set);
  }, [q]);
  return on;
}

/**
 * 2026-11 (the owner: "the buttons should slide the text in them if their full text is not seen") — one line of text
 * that never ends in a silent cut. Text that fits stays still. Text that runs past its box:
 * - `mode="reveal"` (buttons, chips, transport labels, set-list titles): shows its start with an ellipsis; a hover or
 *   a keyboard focus on its control (or on itself) slides it smoothly to its end and back, once; on a touch screen it
 *   does so by itself every few seconds;
 * - `mode="loop"` (the mini players' titles, `Marquee`): slides to its end and back for as long as it is cut, a 2 s
 *   pause at each end, like Apple Music's now-playing title.
 * Under Reduce Motion or Battery saver nothing moves: the shortest label that fits (`short`, when given) or the
 * ellipsis. The whole text is always the accessible name (a shown short label is hidden from the accessibility tree
 * and the full text is read instead). `data-overflow` / `data-moving` / `data-sliding` say what it does (the e2e).
 */
export function FitText({
  children,
  text,
  short,
  mode = "reveal",
  className = "",
  testId,
  touchCycle = true,
  preferShort = false,
}: {
  /** the text as drawn (defaults to `text`) */
  children?: ReactNode;
  /** the whole text: the accessible name, the hover tag of a loop */
  text: string;
  /** a shorter label for when nothing may move (Reduce Motion, Battery saver) and the whole one does not fit */
  short?: string;
  mode?: "reveal" | "loop";
  className?: string;
  testId?: string;
  /** 2026-12 (DJ test, iPad: queue rows caught mid-slide read "arlos Di Sarli · 1940"): false keeps a dense list's
   * cut labels on their ellipsis on a touch screen (a tap or focus still reveals them) */
  touchCycle?: boolean;
  /** DJ round 2 (F17, the iPad transport: "Skip n…"): draw `short` whenever the whole text is cut, not only still */
  preferShort?: boolean;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const inner = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  const overPx = useRef(0);
  const reduced = useMedia("(prefers-reduced-motion: reduce)");
  const touch = useMedia("(hover: none)");
  // how far the text runs past the box, measured again on any resize of either
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the text changes
  useEffect(() => {
    const b = box.current;
    const i = inner.current;
    if (!b || !i) return;
    // 2026-12-06 (e2e/sidebar-perf: frames of 50 ms while the sidebar slid): the exact overrun lives in a ref, read
    // when a reveal starts; the state only says whether the text is cut (the loop alone needs the pixels), so a
    // label re-renders when it starts or stops fitting — never on every change of its width
    const measure = () => {
      let o = Math.max(0, Math.ceil(i.scrollWidth - b.clientWidth));
      // (preferShort: the scroll widths round — a word 0.4 px wider than its cell read as fitting while the browser
      // drew its ellipsis, "Skip n…": the text's own width, unrounded, decides)
      if (preferShort && o === 0) {
        const r = document.createRange();
        r.selectNodeContents(i);
        if (r.getBoundingClientRect().width > b.getBoundingClientRect().width + 0.01) o = 1;
      }
      overPx.current = o;
      // (preferShort: any overrun at all draws the short word — a 1 px overrun ellipsized "Skip next" to "Skip n…"
      // while it still counted as fitting, gate split 2)
      setOver(mode === "loop" ? o : o > (preferShort ? 0 : 2) ? 3 : 0);
    };
    // the first measure comes with the observer's first report, after the browser has laid the page out: measured
    // here, in the effect, every label on a page that just mounted (a tanda's type on each card of the night) made
    // the browser lay the whole page out inside that one task (e2e/wave2-compose: "no frame over 200 ms")
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : null;
    ro?.observe(b);
    ro?.observe(i);
    if (!ro) measure();
    // (fonts still on their way change the words' width without changing either box: measured again when they land)
    if (document.fonts && document.fonts.status !== "loaded") void document.fonts.ready.then(measure);
    return () => ro?.disconnect();
  }, [text, short, mode, preferShort]);
  // Battery saver: still, like Reduce Motion (lib/power.ts)
  const saving = useSaving();
  const still = reduced || saving;
  const cut = over > 2;
  const canMove = cut && !still && !(preferShort && !!short && short !== text);
  const moving = mode === "loop" && canMove;

  // the loop: for as long as the text is cut
  useEffect(() => {
    const i = inner.current;
    if (!i || !moving || typeof i.animate !== "function") return;
    const scroll = (over / SPEED) * 1000;
    const total = HOLD + scroll + HOLD + scroll;
    const a = i.animate(
      [
        { transform: "translateX(0)", offset: 0 },
        { transform: "translateX(0)", offset: HOLD / total },
        { transform: `translateX(${-over}px)`, offset: (HOLD + scroll) / total },
        { transform: `translateX(${-over}px)`, offset: (HOLD + scroll + HOLD) / total },
        { transform: "translateX(0)", offset: 1 },
      ],
      // (2026-12, design gate split 3: nothing animates on an idle screen — a cut title slides once, then rests
      // at its start; a hover or focus plays it again)
      { duration: total, iterations: LOOPS, easing: "linear" },
    );
    const b = box.current;
    const again = () => {
      if (a.playState === "finished") {
        a.currentTime = 0;
        a.play();
      }
    };
    b?.addEventListener("pointerenter", again);
    b?.addEventListener("focusin", again);
    return () => {
      b?.removeEventListener("pointerenter", again);
      b?.removeEventListener("focusin", again);
      a.cancel();
    };
  }, [moving, over]);

  // the reveal: once per hover / focus (and every few seconds on a touch screen)
  useEffect(() => {
    const b = box.current;
    const i = inner.current;
    if (!b || !i || mode !== "reveal" || !canMove || typeof i.animate !== "function") return;
    const host = b.parentElement?.closest<HTMLElement>(HOST) ?? b;
    let anim: Animation | null = null;
    const end = () => {
      anim?.cancel();
      anim = null;
      b.removeAttribute("data-sliding");
    };
    const play = () => {
      if (anim) return;
      const over = overPx.current;
      if (over <= 2) return;
      const scroll = Math.max(350, (over / REVEAL_SPEED) * 1000);
      const total = REVEAL_START + scroll + REVEAL_END + scroll;
      b.setAttribute("data-sliding", "1");
      anim = i.animate(
        [
          { transform: "translateX(0)", offset: 0 },
          { transform: "translateX(0)", offset: REVEAL_START / total, easing: "ease-in-out" },
          { transform: `translateX(${-over}px)`, offset: (REVEAL_START + scroll) / total },
          {
            transform: `translateX(${-over}px)`,
            offset: (REVEAL_START + scroll + REVEAL_END) / total,
            easing: "ease-in-out",
          },
          { transform: "translateX(0)", offset: 1 },
        ],
        { duration: total, easing: "linear" },
      );
      anim.onfinish = end;
    };
    host.addEventListener("pointerenter", play);
    host.addEventListener("focusin", play);
    host.addEventListener("pointerleave", end);
    host.addEventListener("focusout", end);
    // a touch screen has no hover: a cut label shows its end now and then, while it is on screen
    let timer: ReturnType<typeof setInterval> | null = null;
    if (touch && touchCycle)
      timer = setInterval(
        () => {
          if (document.visibilityState === "visible" && b.getClientRects().length > 0) play();
        },
        TOUCH_EVERY + Math.round(Math.random() * 800),
      );
    return () => {
      host.removeEventListener("pointerenter", play);
      host.removeEventListener("focusin", play);
      host.removeEventListener("pointerleave", end);
      host.removeEventListener("focusout", end);
      if (timer) clearInterval(timer);
      end();
    };
  }, [mode, canMove, touch, touchCycle]);

  // still and cut: the short label, when there is one (the whole text stays the accessible name)
  const useShort = !!short && cut && (still || preferShort) && short !== text;
  return (
    <span
      ref={box}
      className={`marquee fit ${className}`}
      title={mode === "loop" && cut ? text : undefined}
      data-fit={mode}
      data-overflow={cut ? "1" : "0"}
      data-moving={moving ? "1" : "0"}
      data-short={useShort ? "1" : undefined}
      data-testid={testId}
    >
      {useShort && <span className="sr-only">{text}</span>}
      <span ref={inner} className="marquee-inner" aria-hidden={useShort || undefined}>
        {children ?? text}
      </span>
      {useShort && (
        <span className="fit-short" aria-hidden>
          {short}
        </span>
      )}
    </span>
  );
}
