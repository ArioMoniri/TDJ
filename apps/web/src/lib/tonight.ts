"use client";
import { create } from "zustand";
import { recordSnapshot, undoEdit } from "./editHistory";
import { makeSnapshot } from "./history";
import { t } from "./i18n";
import { askRename, boothNow, canRename } from "./nightActions";
import { fullOptions, useStore } from "./store";
import { toast } from "./toast";
import type { HistorySnapshot, Playlist } from "./types";

/**
 * 2026-12 (the owner: "that tonight should also be crud able from list"). The sidebar's Tonight row takes the same
 * actions as a Recent night (components/Sidebar.tsx): Open, Rename…, Duplicate, Save to History, Export…, Clear…
 * (asked once, components/TonightClear.tsx). The night the Booth is playing is never cleared from here: Clear is
 * off with the reason. Clearing only leaves Compose; its History entry stays, and Undo brings it back.
 */

/** Tonight's History entry, when it has one */
export function tonightEntry(): HistorySnapshot | null {
  const st = useStore.getState();
  const p = st.playlist;
  if (!p || !st.currentEntry) return null;
  const e = st.history.find((h) => h.id === st.currentEntry);
  return e && e.playlist.id === p.id ? e : null;
}

/** why Tonight cannot be cleared now (the Booth is playing it), or null */
export function tonightLocked(p: Pick<Playlist, "id"> | null = useStore.getState().playlist): string | null {
  const b = boothNow();
  return p && b?.live && b.playlist.id === p.id ? t("tonight.playing_in_booth") : null;
}

/** Tonight into History (once: an entry that exists already keeps every change) */
export function saveTonight(o: { quiet?: boolean } = {}): HistorySnapshot | null {
  const st = useStore.getState();
  const p = st.playlist;
  if (!p) return null;
  const had = tonightEntry();
  if (had) {
    if (!o.quiet) toast(t("tonight.already_saved"));
    return had;
  }
  const snap = makeSnapshot(p, fullOptions(st.options), "compose");
  st.addSnapshot(snap);
  if (!o.quiet) toast(t("tonight.saved", { title: snap.title }));
  return useStore.getState().history.find((h) => h.id === useStore.getState().currentEntry) ?? snap;
}

export function renameTonight(): void {
  const e = saveTonight({ quiet: true });
  if (e && canRename(e.id)) askRename(e.id);
}

/** a copy of Tonight, as a History entry of its own; Tonight stays as it is */
export function duplicateTonight(): HistorySnapshot | null {
  const st = useStore.getState();
  const p = st.playlist;
  if (!p) return null;
  const name = t("tonight.copy_name", { name: p.name || t("booth.load.untitled") });
  const copy: Playlist = { ...p, id: `${p.id}-c${Date.now().toString(36)}`, name };
  const keep = st.currentEntry;
  const snap = { ...makeSnapshot(copy, fullOptions(st.options), "compose"), title: name };
  st.addSnapshot(snap);
  // the copy is History's; Tonight keeps its own entry
  useStore.getState().setCurrentEntry(keep);
  toast(t("tonight.duplicated", { title: name }));
  return snap;
}

export const useTonightClear = create<{ open: boolean }>(() => ({ open: false }));
export function askClearTonight(): void {
  const why = tonightLocked();
  if (why) return void toast(why);
  if (useStore.getState().playlist) useTonightClear.setState({ open: true });
}
export const closeClearTonight = () => useTonightClear.setState({ open: false });

/** Tonight leaves Compose (its History entry stays); Undo brings it back */
export function clearTonight(): boolean {
  const st = useStore.getState();
  const prev = st.playlist;
  closeClearTonight();
  if (!prev || tonightLocked(prev)) return false;
  const entry = st.currentEntry;
  const apply = (p: Playlist | null) => {
    useStore.getState().setPlaylist(p);
    useStore.getState().setCurrentEntry(p ? entry : null);
  };
  apply(null);
  recordSnapshot(t("tonight.cleared"), prev as Playlist | null, null, apply);
  toast(t("tonight.cleared"), () => void undoEdit());
  return true;
}

/** Export… opens the one Export sheet for Tonight (components/NightActions.tsx) */
export const useTonightExport = create<{ open: boolean }>(() => ({ open: false }));
