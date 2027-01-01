"use client";
import { create } from "zustand";
import type { ToastItem } from "@/components/Toast";
import { useSheets } from "@/lib/sheets";

interface ToastState {
  toast: ToastItem | null;
  show: (text: string, undo?: () => void, actionLabel?: string, secondary?: ToastItem["secondary"]) => void;
  dismiss: () => void;
}
let seq = 0;

/**
 * QA 2026-11 ("Undid: crossfade · Redo" sat inside the Stop the music? sheet, "Lo Pasado plays next · Undo" inside
 * Change the end): a toast never shows over a sheet it did not come from. A toast remembers how many sheets were open
 * when it appeared (`sheets`); once more are open than that, it is stale — a sheet opened over it — and goes. A toast
 * raised from inside a sheet (as many sheets are open as when it appeared) stays that sheet's inline status row; when
 * the sheet closes it floats on as before, and the next sheet to open dismisses it.
 */
export function toastStale(item: Pick<ToastItem, "sheets"> | null, openNow: number): boolean {
  return !!item && openNow > (item.sheets ?? 0);
}

/**
 * 2026-11 (the owner could not read a long toast before it went): how long a toast stays with nothing holding it —
 * its own time, or enough to read it (about 15 characters a second after a 2 s glance), at most 12 s. Hover, focus
 * or an open toast hold it anyway (Toast.tsx).
 */
export function readingTtl(text: string, ttl: number): number {
  return Math.max(ttl, Math.min(12_000, 2_000 + Math.round((text.length / 15) * 1000)));
}

/** App-wide toast (mounted once in the layout) for actions that happen inside cards and sheets. */
export const useGlobalToast = create<ToastState>()((set) => ({
  toast: null,
  show: (text, undo, actionLabel, secondary) =>
    set({
      toast: {
        id: ++seq,
        text,
        undo,
        actionLabel,
        secondary,
        ttl: undo ? (actionLabel || secondary ? 10000 : 6000) : 3500,
        sheets: useSheets.getState().open,
      },
    }),
  dismiss: () => set({ toast: null }),
}));

// a sheet opening over the toast dismisses it; one closing under it lets it float on (and a later sheet dismisses it)
useSheets.subscribe((s, prev) => {
  const cur = useGlobalToast.getState().toast;
  if (!cur || s.open === prev.open) return;
  if (toastStale(cur, s.open)) useGlobalToast.setState({ toast: null });
  else if (s.open < (cur.sheets ?? 0)) useGlobalToast.setState({ toast: { ...cur, sheets: s.open } });
});

/** `secondary`: a second action next to Undo (the rule check's "See suggestion") */
export const toast = (
  text: string,
  undo?: () => void,
  actionLabel?: string,
  secondary?: ToastItem["secondary"],
) => useGlobalToast.getState().show(text, undo, actionLabel, secondary);

/** DJ round 3 (N9): an informational note on the page's title row (Toast.tsx `place`), never over a header button,
 * Up next or the set list */
export const toastTitleRow = (text: string) => {
  useGlobalToast.getState().show(text);
  const cur = useGlobalToast.getState().toast;
  const large =
    typeof document !== "undefined" &&
    Number.parseFloat(getComputedStyle(document.documentElement).fontSize) >= 22;
  if (cur) useGlobalToast.setState({ toast: { ...cur, place: "title-row", large } });
};

/* DJ round 5 (CI: "Featured night loaded" came in late, still moving, over the Now playing grip): a page load's note
   shows only before the DJ's first interaction and never over Now playing; the first press or key takes it away. */
let interacted = false;
if (typeof document !== "undefined") {
  const first = () => {
    interacted = true;
    const cur = useGlobalToast.getState().toast;
    if (cur && loadNoteId === cur.id) useGlobalToast.setState({ toast: null });
  };
  document.addEventListener("pointerdown", first, { capture: true, passive: true });
  document.addEventListener("keydown", first, { capture: true });
}
let loadNoteId: unknown = null;
export const loadNoteAllowed = (s: { interacted: boolean; nowOpen: boolean }) => !s.interacted && !s.nowOpen;
/** a note raised by the page's own load (a deep link's night): at once, or not at all */
export const toastLoadNote = (text: string) => {
  const nowOpen = typeof document !== "undefined" && !!document.querySelector('[data-testid="now-view"]');
  if (!loadNoteAllowed({ interacted, nowOpen })) return;
  toast(text);
  loadNoteId = useGlobalToast.getState().toast?.id ?? null;
};
