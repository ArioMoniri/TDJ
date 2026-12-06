/**
 * 2026-12 (the DJ walkthrough, item 11): "swap a song, reorder, reload the page, press Undo → Nothing to undo". The
 * night was kept, its undo history was not. Compose's night edits are pairs of nights; the newest are stored and come
 * back after a reload when the night on screen is still the one the newest edit left.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  clearEdits,
  recordEdit,
  recordSnapshot,
  restoreEdits,
  undoEdit,
  useEditHistory,
} from "./editHistory";
import { editsToRestore, editsToStore, nightSig, UNDO_KEEP } from "./editHistoryPersist";
import type { Playlist } from "./types";

const night = (ids: string[][], o: { locked?: number } = {}) =>
  ({
    id: "n1",
    tandas: ids.map((songs, i) => ({
      songs: songs.map((id) => ({ id })),
      cortina: { id: `c${i}` },
      ...(o.locked === i ? { locked: true } : {}),
    })),
  }) as unknown as Playlist;

afterEach(() => clearEdits());

describe("Compose's undo history survives a reload", () => {
  const a = night([
    ["a", "b"],
    ["c", "d"],
  ]);
  const b = night([
    ["a", "x"],
    ["c", "d"],
  ]);
  const c = night([
    ["c", "d"],
    ["a", "x"],
  ]);

  it("a swap and a reorder are stored as pairs of nights, oldest first", () => {
    let shown: Playlist | null = a;
    const apply = (p: Playlist | null) => {
      shown = p;
    };
    recordSnapshot("Swapped in x", a, b, apply, "/");
    recordSnapshot("Tanda 2 moved to 1", b, c, apply, "/");
    const stored = editsToStore(useEditHistory.getState().past);
    expect(stored.map((e) => e.label)).toEqual(["Swapped in x", "Tanda 2 moved to 1"]);
    expect(stored[1]!.before).toBe(b);
    expect(stored[1]!.after).toBe(c);
    expect(shown).toBe(a);
  });

  it("after the reload the edits can still be undone, newest first, back to the night before them", async () => {
    // the page reloaded: the history is empty, the night on screen is the one the last edit left (a fresh copy)
    const stored = JSON.parse(
      JSON.stringify([
        { label: "Swapped in x", before: a, after: b },
        { label: "Tanda 2 moved to 1", before: b, after: c },
      ]),
    );
    const onScreen = JSON.parse(JSON.stringify(c)) as Playlist;
    expect(useEditHistory.getState().past).toEqual([]);
    const list = editsToRestore(stored, onScreen);
    expect(list).toHaveLength(2);
    let shown: Playlist | null = onScreen;
    restoreEdits(
      list.map((e) => ({
        label: e.label,
        undo: () => {
          shown = e.before;
        },
        redo: () => {
          shown = e.after;
        },
      })),
      "/",
    );
    expect((await undoEdit({ scope: "/" }))?.label).toBe("Tanda 2 moved to 1");
    expect(nightSig(shown)).toBe(nightSig(b));
    expect((await undoEdit({ scope: "/" }))?.label).toBe("Swapped in x");
    expect(nightSig(shown)).toBe(nightSig(a));
    expect(await undoEdit({ scope: "/" })).toBeNull();
  });

  it("stored edits of another night (a recompose since, another device's night) are not brought back", () => {
    const stored = [{ label: "Swapped in x", before: a, after: b }];
    expect(editsToRestore(stored, c)).toEqual([]);
    expect(editsToRestore(stored, null)).toEqual([]);
    expect(editsToRestore("nonsense", b)).toEqual([]);
    expect(editsToRestore([{ nope: 1 }], b)).toEqual([]);
    // a lock is part of the night: locking is an edit like any other
    expect(nightSig(night([["a"]], { locked: 0 }))).not.toBe(nightSig(night([["a"]])));
  });

  it("only Compose's night edits are kept, the newest run of them, at most the newest twenty", () => {
    recordSnapshot("old", a, b, () => {}, "/");
    // an edit that is not a pair of nights ends the run: what lies before it could not be undone in order
    recordEdit({ label: "Night deleted", scope: "/", undo: () => {}, redo: () => {} });
    recordSnapshot("Booth swap", a, b, () => {}, "/booth");
    recordSnapshot("Draft", { d: 1 }, { d: 2 }, () => {}, "/build");
    for (let i = 0; i < UNDO_KEEP + 5; i++) recordSnapshot(`e${i}`, a, b, () => {}, "/");
    const stored = editsToStore(useEditHistory.getState().past);
    expect(stored).toHaveLength(UNDO_KEEP);
    expect(stored.at(-1)!.label).toBe(`e${UNDO_KEEP + 4}`);
    clearEdits();
    recordSnapshot("old", a, b, () => {}, "/");
    recordEdit({ label: "Night deleted", scope: "/", undo: () => {}, redo: () => {} });
    recordSnapshot("new", b, c, () => {}, "/");
    expect(editsToStore(useEditHistory.getState().past).map((e) => e.label)).toEqual(["new"]);
  });
});
