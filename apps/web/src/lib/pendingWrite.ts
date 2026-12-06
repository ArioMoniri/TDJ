/**
 * 2026-12 — a debounced write whose last value survives leaving the page (the DJ's database and what the agents
 * remember: lib/overrides.ts, lib/memory.ts).
 *
 * The defect: a switch flipped in Settings was written 250 ms later, and a reload inside that window started the
 * write in `pagehide`, where an IndexedDB transaction or a request over 64 KB is not guaranteed to finish. The page
 * came back with the old value, so the switch showed the wrong state.
 *
 * Leaving the page (pagehide, or the tab going to the background, which is all iOS promises) now also writes the
 * pending value to localStorage, synchronously: the journal. The asynchronous write still runs and removes the
 * journal when it lands. The next load reads the journal first (`newest`), writes it through and removes it.
 */
export interface Journal<T> {
  /** when the page left (ISO) */
  at: string;
  value: T;
}

const storage = (): Storage | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function readJournal<T>(key: string): Journal<T> | null {
  try {
    const j = JSON.parse(storage()?.getItem(key) ?? "null") as Journal<T> | null;
    return j && typeof j === "object" && typeof j.at === "string" && "value" in j ? j : null;
  } catch {
    return null;
  }
}

/** removes the journal; with `at`, only the one written then (a newer one stays) */
export function clearJournal(key: string, at?: string): void {
  try {
    if (at && readJournal(key)?.at !== at) return;
    storage()?.removeItem(key);
  } catch {}
}

function writeJournal<T>(key: string, j: Journal<T>): boolean {
  try {
    const s = storage();
    if (!s) return false;
    s.setItem(key, JSON.stringify(j));
    return true;
  } catch {
    // over the quota: the asynchronous write is all there is
    return false;
  }
}

/**
 * The copy to use on load: the journal when the page left with a write pending, unless the stored copy is newer
 * (another device wrote to the server row since).
 */
export function newest<T>(
  loaded: T,
  loadedAt: string | undefined,
  journal: Journal<T> | null,
): { value: T; recovered: boolean } {
  if (!journal || (loadedAt && loadedAt >= journal.at)) return { value: loaded, recovered: false };
  return { value: journal.value, recovered: true };
}

export interface PendingWriter<T> {
  /** write `value` after the debounce (a later save replaces it) */
  save(value: T): void;
  /** write what is pending now; `leaving` also journals it first */
  flush(leaving?: boolean): Promise<void>;
  /** drop what is pending, and the journal (the store was cleared) */
  cancel(): void;
}

export function pendingWriter<T>(o: {
  journalKey: string;
  write: (value: T) => Promise<void>;
  delayMs?: number;
}): PendingWriter<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: { value: T } | null = null;
  const flush = (leaving = false): Promise<void> => {
    if (!pending) return Promise.resolve();
    if (timer) clearTimeout(timer);
    const { value } = pending;
    pending = null;
    timer = null;
    const at = new Date().toISOString();
    const journaled = leaving && writeJournal(o.journalKey, { at, value });
    return o
      .write(value)
      .then(() => {
        if (journaled) clearJournal(o.journalKey, at);
      })
      .catch(() => {});
  };
  if (typeof window !== "undefined") {
    const leave = () => void flush(true);
    window.addEventListener("pagehide", leave);
    // a reload or a closed tab on a desktop fires this before pagehide; harmless twice (nothing is pending then)
    window.addEventListener("beforeunload", leave);
    // iOS: a tab sent to the background may never get pagehide
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "hidden") leave();
      });
  }
  return {
    save(value) {
      if (timer) clearTimeout(timer);
      pending = { value };
      timer = setTimeout(() => void flush(), o.delayMs ?? 250);
    },
    flush,
    cancel() {
      if (timer) clearTimeout(timer);
      timer = null;
      pending = null;
      clearJournal(o.journalKey);
    },
  };
}
