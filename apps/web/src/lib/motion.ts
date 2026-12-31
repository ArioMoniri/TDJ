import type { Transition, Variants } from "motion/react";

/**
 * TDJ motion tokens (docs/design/motion-system.md §2, merged with motion-composer.md §0): the same numbers as the
 * CSS tokens (globals.css --dur-*, motion.css for their roles). Seconds, because motion/react takes seconds.
 * quick 150 ms (a control answering the hand, anything leaving) · pop 250 ms (a menu, a popover, the tab pill) ·
 * nav 350 ms (a sheet, Now playing, a toast) · slow 500 ms (emphasis, once).
 */
export const dur = {
  xs: 0.15,
  s: 0.25,
  m: 0.35,
  l: 0.5,
  loop: 1.2,
  breathe: 3,
  /** composer-only: the result header + score count-up */
  reveal: 0.7,
  /** composer-only: energy curve draw-on */
  draw: 0.9,
} as const;

export const ease = {
  settle: [0.2, 0.8, 0.2, 1],
  out: [0.16, 1, 0.3, 1],
  in: [0.7, 0, 0.84, 0],
  breathe: [0.45, 0, 0.55, 1],
  /** things moving from A to B on screen (composer morphs, nudges) */
  inOut: [0.65, 0, 0.35, 1],
  /** UIKit's sheet curve: the way out of a sheet, a menu or Now playing (motion.css --ease-ios) */
  ios: [0.32, 0.72, 0, 1],
} as const;

export const spring = {
  /** Segmented thumb, tab pill `layoutId`. Settles in ~260 ms, overshoot < 2 px. */
  thumb: { type: "spring", stiffness: 520, damping: 42, mass: 0.8 },
  /** Switch knob. */
  knob: { type: "spring", stiffness: 700, damping: 40 },
  /** Sheets, the mini player and the toast rising: critically damped, settled in ~350 ms, interruptible. */
  sheet: { type: "spring", stiffness: 380, damping: 38, mass: 1 },
  /** A menu or popover growing from its anchor: a touch of life, settled in ~250 ms. */
  pop: { type: "spring", stiffness: 560, damping: 38, mass: 0.8 },
  /** Lock icon dip, energy-curve dots, download check (composer "snappy"). */
  snappy: { type: "spring", stiffness: 520, damping: 34, mass: 0.8 },
  /** Layout moves, card swaps (composer "gentle"). */
  gentle: { type: "spring", stiffness: 300, damping: 32, mass: 1 },
} as const satisfies Record<string, Transition>;

/** Tween presets. Pick by what the element is doing, not by where it is. */
export const t = {
  press: { duration: dur.xs, ease: ease.settle },
  fade: { duration: dur.s, ease: ease.settle },
  enter: { duration: dur.m, ease: ease.out },
  exit: { duration: dur.s, ease: ease.in },
  settle: { duration: dur.l, ease: ease.settle },
} as const satisfies Record<string, Transition>;

/**
 * Press (redesign-motion.css `--tap-*`): everything tappable gives 3 % and dims in 100 ms, and springs back in
 * 220 ms. The numbers live in CSS, where the press is; these are for a script that has to match them.
 */
export const press = { scale: 0.96, inMs: 80, outMs: 250 } as const;

/** Stagger: 28 ms per item, capped at 12. Use as `transition={{ ...t.enter, delay: staggerDelay(i) }}`. */
export const STAGGER_MS = 28;
export const STAGGER_CAP = 12;
export const staggerDelay = (i: number) => (Math.min(i, STAGGER_CAP) * STAGGER_MS) / 1000;

/** Composer stagger steps (seconds). Cards are capped at index 8 (everything past the fold arrives together). */
export const STAGGER = { cards: 0.03, dots: 0.028, bars: 0.03, bands: 0.06 } as const;
export const CARD_STAGGER_CAP = 8;

/** Variants shared by pages, rows, toasts. `custom` is the item index for stagger. */
export const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: (i: number = 0) => ({ opacity: 1, y: 0, transition: { ...t.enter, delay: staggerDelay(i) } }),
  exit: { opacity: 0, y: 0, transition: t.exit },
};

export const fade: Variants = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: t.fade },
  exit: { opacity: 0, transition: t.exit },
};

export const sheetUp: Variants = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0, transition: spring.sheet },
  exit: { opacity: 0, y: 16, transition: { duration: dur.xs, ease: ease.ios } },
};

/** A bottom sheet on a phone: up from the edge on the spring, back down on the sheet curve. */
export const sheetSlide = {
  initial: { y: "100%" },
  animate: { y: 0, transition: spring.sheet },
  exit: { y: "100%", transition: { duration: dur.s, ease: ease.ios } },
} as const;
/** A centred panel on a wider window (a sheet on desktop, an alert). */
export const panelPop = {
  initial: { opacity: 0, scale: 0.96, y: 12 },
  animate: { opacity: 1, scale: 1, y: 0, transition: spring.sheet },
  exit: { opacity: 0, scale: 0.98, transition: { duration: dur.xs, ease: ease.ios } },
} as const;
/** The dimmed backdrop behind a sheet. */
export const scrim = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: dur.s, ease: ease.settle } },
  exit: { opacity: 0, transition: { duration: dur.xs, ease: ease.settle } },
} as const;
/**
 * A menu or popover: it grows out of its anchor on a spring and shrinks back into it (the caller sets
 * `transformOrigin` to the point of the trigger it opened from: `menuOrigin`). Transform and opacity only.
 */
export const menuPop = {
  initial: { opacity: 0, scale: 0.72 },
  animate: {
    opacity: 1,
    scale: 1,
    transition: { ...spring.pop, opacity: { duration: dur.xs, ease: ease.settle } },
  },
  exit: {
    opacity: 0,
    scale: 0.72,
    transition: { duration: 0.18, ease: ease.ios, opacity: { duration: dur.xs, ease: ease.in } },
  },
} as const;
/**
 * The point a popover grows from, as a `transform-origin`: the middle of its trigger along the edge the popover
 * hangs from (kept inside the popover, so a trigger wider than the menu still reads as its source).
 */
export function menuOrigin(
  trigger: { left: number; right: number },
  menu: { left: number; width: number },
  up: boolean,
): string {
  const x = Math.min(menu.width, Math.max(0, (trigger.left + trigger.right) / 2 - menu.left));
  return `${Math.round(x)}px ${up ? "100%" : "0%"}`;
}
/** The calm version of any of the above (Reduce Motion, Battery saver): a short cross-fade, nothing travels. */
export const crossFade = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: dur.xs } },
  exit: { opacity: 0, transition: { duration: dur.xs } },
} as const;

/**
 * Imperative code (the Web Animations API, a timer waiting on an exit) asks here whether anything may travel:
 * not under Reduce Motion, not while Battery saver is on (`power-saver` on <html>, components/PowerSaver.tsx).
 */
export const calm = (): boolean =>
  typeof window === "undefined" ||
  document.documentElement.classList.contains("power-saver") ||
  (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

/**
 * A toast drops in from the chrome it hangs under (`custom.from`: -1 from above, 1 from below, where it sits at the
 * foot of a wide window) on a spring with a little life, and leaves the way it was flicked (`custom.to`: -1 up,
 * 1 down, 0 where it came from).
 */
export type ToastWay = { from: -1 | 1; to: -1 | 0 | 1; still?: boolean };
export const toastIn: Variants = {
  hidden: (w: ToastWay = { from: -1, to: 0 }) =>
    // (the calm modes: it is there, then it is not; only its opacity changes)
    w.still ? { opacity: 0 } : { opacity: 0, y: 16 * w.from, scale: 0.96 },
  show: (w: ToastWay = { from: -1, to: 0 }) =>
    w.still
      ? { opacity: 1, transition: { duration: dur.xs } }
      : {
          opacity: 1,
          y: 0,
          scale: 1,
          transition: {
            type: "spring",
            stiffness: 460,
            damping: 32,
            mass: 0.8,
            opacity: { duration: dur.xs, ease: ease.settle },
          },
        },
  exit: (w: ToastWay = { from: -1, to: 0 }) =>
    w.still
      ? { opacity: 0, transition: { duration: dur.xs } }
      : {
          opacity: 0,
          y: w.to ? 72 * w.to : 8 * w.from,
          scale: w.to ? 1 : 0.98,
          transition: { duration: w.to ? 0.2 : dur.xs, ease: w.to ? ease.ios : ease.in },
        },
};

/** Composer row/line swap: old text leaves up, new text arrives from below. */
export const lineSwap: Variants = {
  hidden: { opacity: 0, y: 6 },
  show: { opacity: 1, y: 0, transition: { duration: dur.s, ease: ease.settle } },
  exit: { opacity: 0, y: -6, transition: { duration: dur.xs, ease: ease.in } },
};

/** Reduced-motion variants: every entry/exit becomes a 125 ms opacity change. */
export const reduced = {
  rise: {
    hidden: { opacity: 0 },
    show: { opacity: 1, transition: t.press },
    exit: { opacity: 0, transition: t.press },
  },
} as const satisfies Record<string, Variants>;

/* ---- Composer aliases (docs/design/motion-composer.md §0 names) ---- */
export const DUR = {
  instant: 0.08,
  fast: dur.xs,
  base: dur.s,
  slow: dur.l,
  reveal: dur.reveal,
  draw: dur.draw,
} as const;
export const EASE = { out: ease.settle, in: ease.in, inOut: ease.inOut, linear: [0, 0, 1, 1] } as const;
export const SPRING = { snappy: spring.snappy, gentle: spring.gentle, sheet: spring.sheet } as const;

/**
 * A row deleted with an Undo folds away before it leaves its list: its height and its opacity go to nothing, once
 * (~240 ms, the sheet curve), then `done` runs (the delete itself, which brings the Undo toast). Reduce Motion: a fade
 * only; Battery saver: nothing, `done` at once. Rows are found by `data-night` (the sidebar's Recent nights); a list
 * with an exit of its own (History's) is left to it.
 */
export function collapseOut(ids: readonly string[], done: () => void): void {
  if (typeof document === "undefined" || document.documentElement.classList.contains("power-saver"))
    return void done();
  const rows = ids.flatMap((id) => [
    ...document.querySelectorAll<HTMLElement>(`[data-night="${CSS.escape(id)}"]`),
  ]);
  if (rows.length === 0) return void done();
  const fadeOnly = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const runs = rows.map((el) => {
    el.classList.add("row-collapsing");
    const h = el.getBoundingClientRect().height;
    const frames = fadeOnly
      ? [{ opacity: 1 }, { opacity: 0 }]
      : [
          { height: `${h}px`, opacity: 1, scale: "1" },
          { height: "0px", opacity: 0, scale: "0.98" },
        ];
    return el.animate(frames, {
      duration: fadeOnly ? 150 : 240,
      easing: "cubic-bezier(0.32, 0.72, 0, 1)",
      fill: "forwards",
    }).finished;
  });
  let called = false;
  const finish = () => {
    if (called) return;
    called = true;
    done();
    // (the row is gone from the list; one kept by the delete — never here — gets its height back). rg3: not in this
    // task — the list re-renders after it, and a History row leaves through its own exit (AnimatePresence, ~200 ms):
    // a fold let go at once sprang the row back to its full height, transparent, and folded it a second time
    setTimeout(() => {
      for (const el of rows) {
        el.classList.remove("row-collapsing");
        for (const a of el.getAnimations()) a.cancel();
      }
    }, 600);
  };
  Promise.all(runs).then(finish, finish);
  setTimeout(finish, 400);
}
