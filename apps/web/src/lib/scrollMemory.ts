/**
 * 2026-12 — where each page was scrolled to, so Back returns to it. The browser's own restoration runs once, when the
 * history entry is popped; a page here is drawn from data that arrives a moment later (a night from the device, a
 * list from the index), so the document is still short at that moment and the place is lost. This keeps the place per
 * address and says when the document has grown enough to go there (components/PageTransition.tsx does the going).
 * Pure: the map and the two decisions; nothing here touches the DOM.
 */

/** the addresses remembered at most (the oldest goes first) */
export const MEMORY_CAP = 40;
/** a Back is followed for this long (ms); after it the page stays where the user has it */
export const RESTORE_WINDOW_MS = 2500;

export type ScrollMemory = { remember: (key: string, y: number) => void; recall: (key: string) => number };

export function scrollMemory(cap = MEMORY_CAP): ScrollMemory {
  const at = new Map<string, number>();
  return {
    remember(key, y) {
      if (!key || !Number.isFinite(y)) return;
      // (re-inserted, so the map's order is the order of use)
      at.delete(key);
      at.set(key, Math.max(0, Math.round(y)));
      while (at.size > cap) {
        const oldest = at.keys().next().value;
        if (oldest === undefined) break;
        at.delete(oldest);
      }
    },
    recall: (key) => at.get(key) ?? 0,
  };
}

/** can a document `height` tall, in a window `viewport` tall, be scrolled to `target` yet? */
export function reachable(target: number, height: number, viewport: number): boolean {
  return height - viewport >= target - 1;
}

/** a route change `sinceMs` after the last Back / Forward is that Back's (the pop comes first, then the page) */
export function fromHistory(sinceMs: number): boolean {
  return sinceMs >= 0 && sinceMs < 1500;
}
