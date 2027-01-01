"use client";
import { CircleCheck, Info, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@/lib/hooks";
import { t } from "@/lib/i18n";
import { dur, type ToastWay, toastIn } from "@/lib/motion";
import { useSaving } from "@/lib/power";
import { toastFlick } from "@/lib/sheetDrag";
import { useSheetOpen, useSheets } from "@/lib/sheets";
import { readingTtl, toastStale } from "@/lib/toast";

export interface ToastItem {
  id: number;
  text: string;
  undo?: () => void;
  /** the action button's label (default "Undo") */
  actionLabel?: string;
  /** ms before auto-dismiss: 6 s with Undo, 3 s informational */
  ttl?: number;
  /** a second action before the first (the rule check's "See suggestion") */
  secondary?: { label: string; run: () => void };
  /** how many sheets were open when it appeared: a sheet opened over it since makes it stale (lib/toast.ts) */
  sheets?: number;
  /** DJ round 3 (N9): "title-row" — a short note that comes in on the page's title row, clear of its buttons and of
   * the content (the Booth's opening note right after Start) */
  place?: "title-row";
  /** DJ round 5: the page reads at a large text size (root ≥ 22 px): the title-row note keeps three lines */
  large?: boolean;
}

/** One toast at a time; the newest replaces the older with a cross-fade. Hover/focus pauses dismissal. */
export function useToast() {
  const [toast, setToast] = useState<ToastItem | null>(null);
  const seq = useRef(0);
  const show = useCallback((text: string, undo?: () => void) => {
    seq.current += 1;
    setToast({ id: seq.current, text, undo, ttl: undo ? 6000 : 3000, sheets: useSheets.getState().open });
  }, []);
  const dismiss = useCallback(() => setToast(null), []);
  return { toast, show, dismiss };
}

/**
 * The topmost open sheet's status slot (Sheet.tsx), or null with no sheet open. Read after the sheet has mounted
 * (one frame later), and again whenever the sheet count changes or a new toast arrives.
 */
function useSheetSlot(toastId: number | undefined): HTMLElement | null {
  const open = useSheetOpen();
  // the sheet mounts its slot in the commit that opens it; a toast arrives later, so a lookup when the toast renders
  // finds it (the topmost slot is the last one in the document: sheets portal to the end of <body>)
  const [, rerun] = useState(0);
  useEffect(() => {
    // a sheet opened or closed under a toast that is already up: look again next frame
    if (!open || toastId === undefined) return;
    const raf = requestAnimationFrame(() => rerun((n) => n + 1));
    return () => cancelAnimationFrame(raf);
  }, [open, toastId]);
  if (!open || toastId === undefined || typeof document === "undefined") return null;
  const all = document.querySelectorAll<HTMLElement>("[data-sheet-status]");
  return all[all.length - 1] ?? null;
}

export function Toast({ toast: item, onDismiss }: { toast: ToastItem | null; onDismiss: () => void }) {
  // 2026-11 (the owner: "the text in the banner won't slide to see what is written"): hover, focus or an open (a
  // tap on the words) each hold the toast; it goes on its own only once none of them does
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [open, setOpen] = useState(false);
  const paused = hovered || focused || open;
  // QA 2026-11: a toast never shows over a sheet opened after it (its Undo / Redo live under a modal) — it goes
  const openNow = useSheets((s) => s.open);
  const stale = toastStale(item, openNow);
  const toast = stale ? null : item;
  useEffect(() => {
    if (stale) onDismiss();
  }, [stale, onDismiss]);
  const slot = useSheetSlot(toast?.id);
  // 2026-12: it drops in from the chrome it hangs under (from below where it sits at the foot of a wide window,
  // globals.css .app-toast) and leaves the way it was flicked. Nothing follows the finger in the calm modes.
  // (a phone's toast also sits low, above the tab capsule: globals.css; the Booth and Now playing keep it on top)
  const wide = useMediaQuery("(min-width: 900px)");
  const phone = useMediaQuery("(max-width: 639.98px)");
  const low =
    wide ||
    (phone &&
      typeof document !== "undefined" &&
      !document.documentElement.hasAttribute("data-booth") &&
      !document.querySelector('[data-testid="now-view"]'));
  const reduced = useReducedMotion();
  const still = useSaving() || !!reduced;
  const [flung, setFlung] = useState<-1 | 0 | 1>(0);
  const way: ToastWay = { from: low ? 1 : -1, to: flung, still };
  // 2026-11 (the owner: "these notifications should also have a close icon on hover"): Esc dismisses the toast when no
  // sheet is up (a sheet's Esc is its own)
  useEffect(() => {
    if (!toast) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      onDismiss();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toast, onDismiss]);
  // a new toast starts closed (and unhovered: the pointer may have left with the old one)
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset per toast
  useEffect(() => {
    setOpen(false);
    setFlung(0);
  }, [toast?.id]);
  useEffect(() => {
    if (!toast || paused) return;
    // a long text stays long enough to be read (lib/toast.ts readingTtl)
    const id = setTimeout(onDismiss, readingTtl(toast.text, toast.ttl ?? 3000));
    return () => clearTimeout(id);
  }, [toast, paused, onDismiss]);
  // the words: up to three lines, all of them on hover, focus or a tap (the screen reader always reads them whole)
  const words = toast && <ToastText text={toast.text} open={open} onToggle={() => setOpen((v) => !v)} />;
  const action = (toast?.undo || toast?.secondary) && (
    <>
      {toast.secondary && (
        <button
          type="button"
          className="btn-plain min-h-11 shrink-0"
          data-testid="toast-secondary"
          onClick={() => {
            toast.secondary?.run();
            onDismiss();
          }}
        >
          {toast.secondary.label}
        </button>
      )}
      {toast.undo && (
        <button
          type="button"
          className="btn-plain shrink-0 font-semibold"
          onClick={() => {
            toast.undo?.();
            onDismiss();
          }}
        >
          {toast.actionLabel ?? t("toast.undo")}
        </button>
      )}
    </>
  );
  const close = (
    <button
      type="button"
      className="toast-close"
      aria-label={t("toast.dismiss")}
      onClick={onDismiss}
      data-testid="toast-close"
    >
      <X size={16} strokeWidth={2.25} aria-hidden />
    </button>
  );
  // wave 4: while a sheet is open the toast is an inline status row under the sheet's title (it floated over the
  // grabber and the title, cut to one line); the text wraps there instead of truncating
  if (slot)
    return createPortal(
      <AnimatePresence mode="wait">
        {toast && (
          <motion.div
            key={toast.id}
            role="status"
            aria-live="polite"
            // (opacity only: the row takes its place at once, the sheet is never laid out per frame)
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: dur.xs }}
            className="overflow-hidden"
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onMouseEnter={() => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
          >
            <div className="sheet-status" data-testid="toast" data-inline="sheet">
              {words}
              {action}
              {close}
            </div>
          </motion.div>
        )}
      </AnimatePresence>,
      slot,
    );
  return (
    <AnimatePresence mode="wait" custom={way}>
      {toast && (
        <motion.div
          key={toast.id}
          role="status"
          aria-live="polite"
          variants={toastIn}
          custom={way}
          initial="hidden"
          animate="show"
          exit="exit"
          aria-atomic="true"
          data-open={open || undefined}
          onHoverStart={() => setHovered(true)}
          onHoverEnd={() => setHovered(false)}
          // it follows the finger 1:1; flicked or dragged far enough it leaves that way, else it springs back
          // (lib/sheetDrag.ts toastFlick: 28 px or 400 px/s, as before)
          drag={still ? false : "y"}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={1}
          dragMomentum={false}
          dragSnapToOrigin
          onDragEnd={(_e, info) => {
            const dir = toastFlick(info.offset.y, info.velocity.y);
            if (!dir) return;
            setFlung(dir);
            onDismiss();
          }}
          // (calm: it does not follow, the same swipe still sends it away)
          onPanEnd={(_e, info) => {
            if (still && toastFlick(info.offset.y, info.velocity.y)) onDismiss();
          }}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // top centre, under the top chrome (wave 2): at the bottom it squeezed between the tab bar and the floating
          // Compose / Export bar on iPhone, and covered the Rooms row buttons and the Compose dock on iPad
          className="app-toast glass glass-pill text-subhead fixed inset-x-4 top-[calc(var(--chrome-top)+0.75rem)] z-50 mx-auto flex min-h-11 max-w-md items-center gap-2.5 py-1 pl-3 pr-1 sm:top-[calc(var(--chrome-top)+5.25rem)] sm:w-max sm:min-w-[16rem]"
          data-testid="toast"
          data-place={toast.place}
          data-large={toast.large || undefined}
        >
          {/* 2026-12 (Apple's capsule toast): a glyph, one line, an optional action */}
          {toast.undo ? (
            <CircleCheck size={18} strokeWidth={2.25} className="shrink-0 text-[var(--tint)]" aria-hidden />
          ) : (
            <Info size={18} strokeWidth={2.25} className="shrink-0 text-[var(--label-2)]" aria-hidden />
          )}
          {words}
          {action}
          {close}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * 2026-11: a toast's words — never cut to one line. Up to three lines; a longer text shows whole while the pointer
 * is over the toast, while it holds the focus, or once tapped (a second tap folds it again). The span is a button
 * only when there is more to show (a focus stop and a tap target); the whole text is always in the DOM for the
 * screen reader (the live region reads it, never the clamp).
 */
function ToastText({ text, open, onToggle }: { text: string; open: boolean; onToggle: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  // (once cut, it stays a toggle for this text: hovering or focusing it shows it whole, which would read as "fits")
  const [more, setMore] = useState(false);
  const [forText, setForText] = useState(text);
  if (forText !== text) {
    setForText(text);
    setMore(false);
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again for each new text
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      if (el.scrollHeight - el.clientHeight > 1) setMore(true);
    };
    read();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text]);
  const common = {
    className: "toast-text min-w-0 flex-1",
    "data-testid": "toast-text",
    "data-open": open || undefined,
    "data-more": more || undefined,
  };
  if (!more)
    return (
      <span ref={ref} {...common}>
        {text}
      </span>
    );
  return (
    <button
      ref={ref as unknown as React.RefObject<HTMLButtonElement>}
      type="button"
      {...common}
      aria-expanded={open}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
    >
      {text}
    </button>
  );
}
