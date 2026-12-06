import { del, get, set } from "idb-keyval";
import { type Edit, restoreEdits, useEditHistory } from "./editHistory";
import { t } from "./i18n";
import { useStore } from "./store";
import type { Playlist } from "./types";

/**
 * 2026-12 (the DJ walkthrough: "swap a song, reorder, reload the page, press Undo → Nothing to undo"): Compose's undo
 * history survives a reload. An edit of the night is a pair of nights (before, after — `Edit.snap`); the newest ones
 * are kept in IndexedDB (the nights share their songs, so the structured clone stores each once) and come back on the
 * next load as ordinary entries of the one history, provided the night on screen is still the one the newest edit
 * left. Only Compose's night ("/"): the Booth's edits change what a room hears and the builder's are a draft.
 */
export const UNDO_KEY = "tdj-undo-v1";
export const UNDO_SCOPE = "/";
/** the newest edits kept across a reload */
export const UNDO_KEEP = 20;

export interface StoredEdit {
  label: string;
  before: Playlist | null;
  after: Playlist | null;
}

/** what makes a night the same night for an undo: its tandas' sides, cortinas, locks and skips, its two Cumparsitas */
export function nightSig(p: Playlist | null | undefined): string {
  if (!p) return "∅";
  return [
    p.id,
    p.opening?.id ?? "",
    ...p.tandas.map(
      (x) =>
        `${x.songs.map((s) => s.id).join(",")}/${x.cortina?.id ?? ""}/${x.locked ? "L" : ""}${x.bypass ? "S" : ""}${x.pinned ? "P" : ""}`,
    ),
    p.closing?.id ?? "",
  ].join("|");
}

/**
 * The edits to keep: the newest run of Compose's night edits. An entry that is not a pair of nights (a deleted night,
 * a History version put back) ends the run — what lies before it could not be undone in order.
 */
export function editsToStore(past: readonly Edit[]): StoredEdit[] {
  const out: StoredEdit[] = [];
  for (let i = past.length - 1; i >= 0 && out.length < UNDO_KEEP; i--) {
    const e = past[i]!;
    if (e.scope !== UNDO_SCOPE) continue;
    if (!e.snap) break;
    out.unshift({
      label: e.label,
      before: e.snap.before as Playlist | null,
      after: e.snap.after as Playlist | null,
    });
  }
  return out;
}

/** the stored edits that still apply: all of them when the newest one left the night on screen, else none */
export function editsToRestore(stored: unknown, current: Playlist | null | undefined): StoredEdit[] {
  if (!Array.isArray(stored) || !stored.length) return [];
  const list = stored.filter(
    (x): x is StoredEdit => !!x && typeof x === "object" && typeof (x as StoredEdit).label === "string",
  );
  const last = list.at(-1);
  if (!last || list.length !== stored.length) return [];
  return nightSig(last.after) === nightSig(current) ? list : [];
}

/** put a night back as an undo or a redo does (the night, and a version in tonight's History entry) */
function put(p: Playlist | null, label: string) {
  const st = useStore.getState();
  st.setPlaylist(p);
  if (p) st.recordNightEdit(p, label, "swap");
}

let installed = false;
/** once per page: bring the stored edits back, then keep the store in step with the history */
export function installUndoPersist() {
  if (installed || typeof indexedDB === "undefined") return;
  installed = true;
  let ready = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let lastSaved = "";
  const save = () => {
    timer = null;
    const list = editsToStore(useEditHistory.getState().past);
    const key = list.map((e) => `${e.label}:${nightSig(e.after)}`).join("\n");
    if (key === lastSaved) return;
    lastSaved = key;
    void (list.length ? set(UNDO_KEY, list) : del(UNDO_KEY)).catch(() => {});
  };
  const load = async () => {
    try {
      const stored = await get(UNDO_KEY);
      const list = editsToRestore(stored, useStore.getState().playlist);
      // edits made while this was loading are newer: the stored ones go before them
      if (list.length)
        restoreEdits(
          list.map((e) => ({
            label: e.label,
            snap: { before: e.before, after: e.after },
            undo: () => put(e.before, t("ruleCheck.undone")),
            redo: () => put(e.after, e.label),
          })),
          UNDO_SCOPE,
        );
    } catch {
      // (a private window without IndexedDB: the history lives for the page, as before)
    } finally {
      ready = true;
    }
  };
  const boot = () => void load();
  // the night on screen comes from the persisted store: wait for it before judging the stored edits
  const persist = (
    useStore as unknown as {
      persist?: { hasHydrated: () => boolean; onFinishHydration: (f: () => void) => void };
    }
  ).persist;
  if (!persist || persist.hasHydrated()) boot();
  else persist.onFinishHydration(boot);
  useEditHistory.subscribe((s, prev) => {
    if (!ready || s.past === prev.past) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(save, 120);
  });
}
