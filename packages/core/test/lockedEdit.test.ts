/**
 * 2026-12 (the DJ walkthrough, item 3): "Swap the last song of tanda 2" changed a tanda the DJ had locked, with no
 * warning. A lock holds against every AI edit of the tanda's music: the edit is refused, the night comes back
 * unchanged, and the refusal names the locked tanda so the bar can offer to unlock it. Written before the fix.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { applyNightEdits, compose, type NightEditOp, type Playlist, parseEditCommand } from "../src/index";
import { loadCatalog } from "../src/load";

let deps: ReturnType<typeof loadCatalog>;
let night: Playlist;
let locked: Playlist;
beforeAll(() => {
  deps = loadCatalog();
  night = compose({ hours: 2, seed: 5 }, deps);
  locked = applyNightEdits(night, [{ op: "lock", tanda: 2, locked: true }], deps).playlist;
}, 600000);

const sides = (p: Playlist, n: number) => p.tandas[n - 1]!.songs.map((s) => s.id).join(",");

describe("an AI edit never changes a locked tanda", () => {
  it("the walkthrough's request, read by words, is refused and says the tanda is locked", () => {
    expect(locked.tandas[1]!.locked).toBe(true);
    const { ops } = parseEditCommand("Swap the last song of tanda 2", locked, deps);
    expect(ops.length).toBeGreaterThan(0);
    const r = applyNightEdits(locked, ops, deps);
    expect(r.applied).toEqual([]);
    expect(r.playlist).toBe(locked);
    expect(r.rejected).toHaveLength(ops.length);
    expect(r.rejected[0]!.locked).toBe(2);
    expect(r.rejected[0]!.reason).toMatch(/tanda 2 is locked/);
  });
  it("a swap, a retune and a replacement of the locked tanda are all refused; its sides stay", () => {
    const before = sides(locked, 2);
    const other = night.tandas[1]!.songs.at(-1)!;
    const ops: NightEditOp[] = [
      { op: "swap", tanda: 2, position: 1 },
      { op: "swap", tanda: 2, position: 2, songId: other.id },
      { op: "retune", tanda: 2, direction: "calmer" },
      { op: "retune", tanda: 2, direction: "livelier" },
      { op: "replace_tanda", tanda: 2, direction: "calmer" },
    ];
    for (const op of ops) {
      const r = applyNightEdits(locked, [op], deps);
      expect(r.applied, JSON.stringify(op)).toEqual([]);
      expect(r.rejected[0]!.locked, JSON.stringify(op)).toBe(2);
      expect(sides(r.playlist, 2)).toBe(before);
    }
  });
  it("the same edits apply once the tanda is unlocked, and another tanda was never held back", () => {
    const open = applyNightEdits(locked, [{ op: "lock", tanda: 2, locked: false }], deps).playlist;
    expect(open.tandas[1]!.locked).toBeFalsy();
    const r = applyNightEdits(open, [{ op: "swap", tanda: 2, position: 1 }], deps);
    expect(r.rejected.some((x) => x.locked)).toBe(false);
    const elsewhere = applyNightEdits(locked, [{ op: "swap", tanda: 3, position: 1 }], deps);
    expect(elsewhere.rejected.some((x) => x.locked)).toBe(false);
    expect(sides(elsewhere.playlist, 2)).toBe(sides(locked, 2));
  });
});
