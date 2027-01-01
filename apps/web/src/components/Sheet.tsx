"use client";
import { X } from "lucide-react";
import { AnimatePresence, usePresence } from "motion/react";
import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GlassRefraction } from "@/components/GlassRefraction";
import { useMediaQuery } from "@/lib/hooks";
import { lower, t as tx } from "@/lib/i18n";
import { lockScroll } from "@/lib/scrollLock";
import type { Detent } from "@/lib/sheetDrag";
import { useSheets } from "@/lib/sheets";
import { useSheetDrag } from "./useSheetDrag";

/** the open sheets, oldest first: Escape and the focus trap belong to the top one only (2026-11: stacked sheets) */
const stack: symbol[] = [];
/**
 * r5b (phone sheets jumped 528 → 784 px at 154 ms into their rise): true while the sheet itself moves the focus to its
 * first control on open — that focus is not the DJ reaching for a field, and must not raise the sheet to large
 */
let openingFocus = false;

/**
 * Native sheet. Phone: bottom sheet with a grabber, medium/large detents, drag to dismiss, thick material.
 * Desktop: centred 540 px panel with Cancel on the left and the title centred. Focus trap, Escape, scroll lock.
 *
 * 2026-12: on a phone it follows the finger (useSheetDrag.ts, lib/sheetDrag.ts): 1:1 from the grabber, the title bar
 * and the top of its content, a rubber band above the top detent, a spring to the detent the release asks for, the
 * backdrop's dim in step with it. The detents, the thresholds, the focus trap, Escape and the roles are what they
 * were.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  trailing,
  onTrailing,
  detents = ["medium", "large"],
  describedBy,
  width = 540,
  testId,
  footer,
  hideCancel = false,
  closeX = false,
  initialFocus = "control",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  /** a bar button label (e.g. "Done", "Save") or a node; a string closes the sheet unless `onTrailing` is given */
  trailing?: ReactNode;
  onTrailing?: () => void;
  detents?: Array<"medium" | "large">;
  describedBy?: string;
  width?: number;
  testId?: string;
  /** pinned below the scrolling body (a primary button, Health-style) */
  footer?: ReactNode;
  /** an alert with one answer: no Cancel on desktop */
  hideCancel?: boolean;
  /** 1.1.7: one Close (×) glass button top-trailing on every size, no Cancel/Done pair (error and setup sheets) */
  closeX?: boolean;
  /**
   * 2026-11: where the focus goes when the sheet opens with no field to type in: the first control (default), or
   * the title (a sheet of actions: no button looks pressed on open, the screen reader starts at the title)
   */
  initialFocus?: "control" | "title";
}) {
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const isPhone = useMediaQuery("(max-width: 599.98px)");
  const [detent, setDetent] = useState<Detent>(detents[0] ?? "large");
  // a sheet opened again starts at its first detent from its first frame (not a frame after it mounted)
  const [wasOpen, setWasOpen] = useState(open);
  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setDetent(detents[0] ?? "large");
  }
  const titleId = useId();
  // Portaled to <body>: a sheet opened from inside a tanda card (the ••• sheet, Find on services, Audio details)
  // was `fixed` relative to the card, because `container-type` (the card's energy-bar query) makes the card the
  // containing block for fixed descendants: the scrim and the sheet were confined to, and clipped by, the card.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // 2026-11: the body has more below its fold (the fade at the foot shows only then)
  const [more, setMore] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again once the portal has mounted the body
  useEffect(() => {
    if (!open) return;
    let el: HTMLDivElement | null = null;
    const read = () => {
      if (el) setMore(el.scrollHeight - el.clientHeight - el.scrollTop > 8);
    };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(read) : null;
    // (the body mounts with the sheet's first frame)
    const id = requestAnimationFrame(() => {
      el = body.current;
      if (!el) return;
      read();
      el.addEventListener("scroll", read, { passive: true });
      ro?.observe(el);
      for (const c of el.children) ro?.observe(c);
    });
    return () => {
      cancelAnimationFrame(id);
      el?.removeEventListener("scroll", read);
      ro?.disconnect();
    };
  }, [open, mounted]);

  // the open count lets the phone primary bar hide under any sheet (round5-design.md §1)
  useEffect(() => {
    if (!open) return;
    const { _inc, _dec } = useSheets.getState();
    _inc();
    return _dec;
  }, [open]);

  // keyed by value: callers pass a fresh array literal on every render, and an effect keyed by that identity re-ran
  // on each parent render — re-focusing the sheet's first control after every keystroke in one of its fields
  const detentKey = detents.join(",");
  useEffect(() => {
    if (!open) return;
    setDetent((detentKey.split(",")[0] as "medium" | "large" | "") || "large");
    const active = document.activeElement as HTMLElement | null;
    const prev = active && panel.current?.contains(active) ? null : active;
    const t = setTimeout(() => {
      const root = panel.current;
      // a field that already took the focus (autoFocus, inside the tap that opened the sheet, so iOS raises the
      // keyboard) keeps it; else `[data-autofocus]` first, then the first control. One selector list matched in
      // document order, so the desktop bar's Cancel won over a search field marked to take the focus, and a
      // hardware keyboard's typing went nowhere (the Booth's "Find in tonight's night", 2026-11)
      if (!root || root.contains(document.activeElement)) return;
      const target =
        root.querySelector<HTMLElement>("[data-autofocus]") ??
        (initialFocus === "title"
          ? (root.querySelector<HTMLElement>("input:not([type=hidden])") ??
            root.querySelector<HTMLElement>(`[id="${titleId}"]`))
          : root.querySelector<HTMLElement>("input:not([type=hidden]), button:not([disabled]), a[href]"));
      // (a field still raises the sheet: the keyboard comes up for it)
      openingFocus = !!target && !target.matches("input, textarea, select");
      try {
        target?.focus({ preventScroll: true });
      } finally {
        openingFocus = false;
      }
    }, 30);
    const me = Symbol("sheet");
    stack.push(me);
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== me) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close.current();
      }
      if (e.key === "Tab" && panel.current) {
        const f = [
          ...panel.current.querySelectorAll<HTMLElement>(
            "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea, [tabindex='0']",
          ),
        ].filter((el) => el.offsetParent !== null || el.getClientRects().length > 0);
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey, true);
    const unlock = lockScroll();
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey, true);
      const at = stack.indexOf(me);
      if (at >= 0) stack.splice(at, 1);
      unlock();
      prev?.focus?.({ preventScroll: true });
    };
  }, [open, detentKey, initialFocus, titleId]);

  const canMedium = detents.includes("medium") && detents.includes("large");
  const trailingNode =
    typeof trailing === "string" ? (
      <button
        type="button"
        className="btn-plain font-semibold"
        onClick={() => (onTrailing ? onTrailing() : onClose())}
      >
        {trailing}
      </button>
    ) : (
      trailing
    );

  const tree = (
    <AnimatePresence>
      {open && (
        <SheetShell
          key="sheet"
          panel={panel}
          body={body}
          onClose={onClose}
          title={title}
          titleId={titleId}
          describedBy={describedBy}
          testId={testId}
          isPhone={isPhone}
          detent={detent}
          setDetent={setDetent}
          canMedium={canMedium}
          width={width}
          hideCancel={hideCancel || closeX}
          closeX={closeX}
          trailingNode={trailingNode}
          footer={footer}
          more={more}
        >
          {children}
        </SheetShell>
      )}
    </AnimatePresence>
  );
  return mounted ? createPortal(tree, document.body) : null;
}

/**
 * The sheet while it is on screen, and for its way out (AnimatePresence keeps it, with the content it had, until
 * `usePresence` lets it go): the backdrop, the panel and the drag.
 */
function SheetShell({
  panel,
  body,
  onClose,
  title,
  titleId,
  describedBy,
  testId,
  isPhone,
  detent,
  setDetent,
  canMedium,
  width,
  hideCancel,
  closeX,
  trailingNode,
  footer,
  more,
  children,
}: {
  panel: RefObject<HTMLDivElement | null>;
  body: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  title: string;
  titleId: string;
  describedBy?: string;
  testId?: string;
  isPhone: boolean;
  detent: Detent;
  setDetent: (d: Detent) => void;
  canMedium: boolean;
  width: number;
  hideCancel: boolean;
  closeX: boolean;
  trailingNode: ReactNode;
  footer?: ReactNode;
  more: boolean;
  children: ReactNode;
}) {
  const [present, safeToRemove] = usePresence();
  const scrim = useRef<HTMLButtonElement>(null);
  const press = useRef({ down: false, raise: false, upAt: -1e9 });
  /**
   * the raise a focus asked for, once the tap that gave the focus has become its click: the taller layout moves the
   * list, and the row under the finger must still be the row that gets the click. (A touch gives the focus after
   * its pointerup, with the mouse events the browser makes of it; a mouse gives it before.)
   */
  const raiseAfterClick = () => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.removeEventListener("click", go, true);
      setTimeout(() => {
        const el = panel.current;
        if (el?.isConnected && !el.inert) setDetent("large");
      }, 0);
    };
    window.addEventListener("click", go, true);
    setTimeout(go, 400);
  };
  const pressed = () => {
    const p = press.current;
    if (p.down) return;
    p.down = true;
    const up = () => {
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      p.down = false;
      p.upAt = performance.now();
      if (!p.raise) return;
      p.raise = false;
      raiseAfterClick();
    };
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  };
  const drag = useSheetDrag({
    panel,
    scrim,
    phone: isPhone,
    detent,
    setDetent,
    canMedium,
    present,
    onClose,
    onGone: () => safeToRemove?.(),
  });
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center pt-[calc(var(--chrome-top)+0.5rem)] sm:items-center sm:p-6 sm:pt-[calc(var(--chrome-top)+1.5rem)]">
      <button
        ref={scrim}
        type="button"
        className="sheet-scrim absolute inset-0 cursor-default bg-black/40"
        // (on its way out the backdrop still takes the press, so it never lands on the page under it)
        onClick={present ? onClose : undefined}
        aria-label={tx("sheet.close_2", { title: lower(title) })}
        tabIndex={-1}
      />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        data-testid={testId}
        data-detent={isPhone ? detent : undefined}
        inert={!present}
        className="sheet-panel sheet-material rounded-continuous relative flex w-full flex-col rounded-t-[var(--radius-l)] pb-[env(safe-area-inset-bottom)] sm:rounded-[var(--radius-l)] sm:shadow-[0_24px_80px_rgb(0_0_0/.3)]"
        style={{
          overscrollBehavior: "contain",
          maxWidth: isPhone ? undefined : width,
          // never taller than the room under the status bar / title bar (the container's top padding). The detent
          // is the layout: it changes once per move (useSheetDrag.ts), never on a transition of the height
          maxHeight: `min(${isPhone ? (detent === "medium" ? "62dvh" : "92dvh") : "80vh"}, 100%)`,
        }}
        {...drag}
      >
        <GlassRefraction mode="rim" />
        {/* the handle: the grabber and the title bar drag the sheet both ways (useSheetDrag.ts) */}
        <div className="sheet-handle shrink-0" data-sheet-handle>
          {isPhone && (
            <span className="mx-auto mt-2 block h-[5px] w-9 rounded-full bg-[var(--label-3)]" aria-hidden />
          )}
          {/* r5b: a three-column bar. The sides keep their own width (a ×, Cancel, Done), the title gets every pixel
              between them: a fixed px-16 left a 200 % title 73 px and broke words mid-word ("Dro/pbo/x"). The title
              wraps between words only (never inside one) */}
          <div
            className="grid min-h-11 shrink-0 items-center gap-2 px-2"
            style={{ gridTemplateColumns: "minmax(max-content,1fr) minmax(0,auto) minmax(max-content,1fr)" }}
            data-testid="sheet-bar"
          >
            <div className="flex min-w-11 items-center justify-start">
              {!isPhone && !hideCancel && (
                <button type="button" className="btn-plain" onClick={onClose}>
                  {tx("sheet.cancel")}
                </button>
              )}
            </div>
            <h2
              id={titleId}
              className="text-headline min-w-0 py-1 text-center focus-ring [hyphens:none] [overflow-wrap:normal] [text-wrap:balance] [word-break:normal]"
              data-testid="sheet-title"
              tabIndex={-1}
            >
              {title}
            </h2>
            <div className="flex min-w-11 items-center justify-end gap-1">
              {trailingNode}
              {(isPhone || closeX) && !trailingNode && (
                <button
                  type="button"
                  className="icon-btn icon-btn-glass"
                  onClick={onClose}
                  aria-label={tx("sheet.close")}
                >
                  <X size={18} strokeWidth={2.25} className="text-[var(--label)]" />
                </button>
              )}
            </div>
          </div>
        </div>
        <div
          ref={body}
          className="sheet-body hide-scrollbar min-h-0 flex-1 overflow-y-auto scroll-pb-6 px-4 pb-6 [&>section:first-child>.section-head]:mt-2 [&>section:first-child>.group-inset]:mt-2"
          onPointerDownCapture={pressed}
          onFocusCapture={() => {
            if (!isPhone || !canMedium || openingFocus) return;
            // a field or a control taking the focus raises the sheet (as it did): at once from the keyboard or a
            // script, after the click when a press gave it
            const p = press.current;
            if (p.down) p.raise = true;
            else if (performance.now() - p.upAt < 500) raiseAfterClick();
            else setDetent("large");
          }}
        >
          {children}
          {/* a cut row at the medium detent reads as scrollable (round4-ux.md P2-7). 2026-11: only while there is
              more below — at the end it lay as a lighter band over the last footnote (the Invite sheet's) */}
          <div
            className={`pointer-events-none sticky bottom-0 -mb-4 h-6 bg-gradient-to-t from-[var(--material-thick)] to-transparent transition-opacity ${more ? "opacity-100" : "opacity-0"}`}
            aria-hidden
            data-testid="sheet-more-fade"
            data-more={more ? "1" : "0"}
          />
        </div>
        {/* a toast raised while this sheet is open is its status line under the content, outside the scroll, so it
            never covers what the DJ scrolled to (Toast.tsx portals into the topmost slot) */}
        <div className="sheet-status-slot shrink-0" data-sheet-status data-testid="sheet-status-slot" />
        {footer && (
          <div className="sheet-footer shrink-0" data-testid="sheet-footer">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
