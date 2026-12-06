/**
 * 2026-12 (docs/ROADMAP.md, Phase 2: "avoid this orchestra tonight"). Invariants written before the change, on
 * 4 h golden nights of several seeds and at several playheads:
 *  - the orchestra goes into the night's `excludeOrchestras`, so no later swap, insert or re-plan brings it back;
 *  - every tanda of it that may still change (from the playhead on, not locked, not pinned, not frozen) is replaced
 *    by another family of the same rhythm, with the same number of songs, its cortina and its slot kept;
 *  - what the room heard, and a tanda the DJ locked or pinned, stays and is reported;
 *  - every other tanda is the same tanda; the orchestra gap holds for the tandas that came in; no title twice;
 *  - the same seed gives the same night; "play it again" takes the orchestra off the list and changes nothing else.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  allowOrchestraTonight,
  avoidOrchestraTonight,
  type Playlist,
  swapTanda,
  tandaKey,
} from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce, WARM_TIMEOUT, warm } from "./composeOnce";

let deps: ReturnType<typeof loadCatalog>;
const SEEDS = [3, 11, 42];
const night = (seed: number) => composeOnce({ hours: 4, eras: ["golden"], seed }, deps);

beforeAll(async () => {
  deps = loadCatalog();
  await warm(SEEDS.map((s) => () => night(s)));
}, WARM_TIMEOUT);

/** the orchestra with the most tandas from `from` on (the one a DJ would say "enough of" about) */
function busiest(p: Playlist, from = 0): string {
  const n = new Map<string, number>();
  for (const t of p.tandas.slice(from)) n.set(t.orchestraId, (n.get(t.orchestraId) ?? 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]![0];
}

describe("no more of this orchestra tonight", () => {
  it("replaces every tanda of it that may change, keeps the rest, and bans it for later edits", () => {
    for (const seed of SEEDS) {
      const p = night(seed);
      const id = busiest(p);
      const mine = p.tandas.map((t, i) => (t.orchestraId === id ? i : -1)).filter((i) => i >= 0);
      const r = avoidOrchestraTonight(p, id, deps, { seed: 7 });
      const q = r.playlist;
      expect(q.options.excludeOrchestras).toContain(id);
      expect(r.replaced.sort((a, b) => a - b)).toEqual(mine.filter((i) => !r.kept.includes(i)));
      expect(r.replaced.length, `seed ${seed}: something was replaced`).toBeGreaterThan(0);
      expect(q.tandas.length).toBe(p.tandas.length);
      q.tandas.forEach((t, i) => {
        const was = p.tandas[i]!;
        expect(t.index).toBe(i);
        if (r.replaced.includes(i)) {
          expect(t.orchestraId).not.toBe(id);
          expect(t.rhythm).toBe(was.rhythm);
          expect(t.songs.length).toBe(was.songs.length);
          expect(t.cortina?.id).toBe(was.cortina?.id);
          // the orchestra gap of the night holds around the tanda that came in
          const gap = q.options.orchestraRepeatGap;
          for (let k = Math.max(0, i - gap + 1); k < Math.min(q.tandas.length, i + gap); k++)
            if (k !== i)
              expect(q.tandas[k]!.orchestraId, `seed ${seed} tanda ${i + 1}`).not.toBe(t.orchestraId);
        } else expect(tandaKey(t)).toBe(tandaKey(was));
      });
      // no title twice in the night
      const titles = q.tandas.flatMap((t) => t.songs.map((s) => s.title.toLowerCase()));
      expect(new Set(titles).size).toBe(titles.length);
      // a later swap never brings it back
      for (const i of [1, 5, 9]) expect(swapTanda(q, i, deps, 99).tandas[i]!.orchestraId).not.toBe(id);
      // the stats follow the night
      const name = p.tandas.find((t) => t.orchestraId === id)!.orchestra;
      expect(q.stats.orchestras[name] ?? 0).toBe(r.kept.length);
    }
  });

  it("never touches what the room heard, a frozen tanda, or one the DJ locked or pinned; it says which stayed", () => {
    const p = night(SEEDS[0]!);
    const id = busiest(p);
    const mine = p.tandas.map((t, i) => (t.orchestraId === id ? i : -1)).filter((i) => i >= 0);
    expect(mine.length).toBeGreaterThan(1);
    // the playhead after its first tanda: that one was played
    const from = mine[0]! + 1;
    const played = avoidOrchestraTonight(p, id, deps, { from, seed: 7 });
    expect(played.kept).toEqual([mine[0]]);
    expect(played.replaced).toEqual(mine.slice(1));
    for (let i = 0; i < from; i++) expect(tandaKey(played.playlist.tandas[i]!)).toBe(tandaKey(p.tandas[i]!));
    // a locked one, a frozen one
    const locked = structuredClone(p);
    locked.tandas[mine[0]!]!.locked = true;
    const l = avoidOrchestraTonight(locked, id, deps, { seed: 7, frozen: [mine[1]!] });
    expect(l.kept).toEqual([mine[0], mine[1]]);
    expect(tandaKey(l.playlist.tandas[mine[0]!]!)).toBe(tandaKey(p.tandas[mine[0]!]!));
    expect(tandaKey(l.playlist.tandas[mine[1]!]!)).toBe(tandaKey(p.tandas[mine[1]!]!));
    expect(l.playlist.options.excludeOrchestras).toContain(id);
  });

  it("is the same night for the same seed, and leaves the night it was given alone", () => {
    const p = night(SEEDS[1]!);
    const before = JSON.stringify(p);
    const id = busiest(p);
    const a = avoidOrchestraTonight(p, id, deps, { seed: 5 });
    const b = avoidOrchestraTonight(p, id, deps, { seed: 5 });
    expect(a.playlist.tandas.map(tandaKey)).toEqual(b.playlist.tandas.map(tandaKey));
    expect(JSON.stringify(p)).toBe(before);
  });

  it("an orchestra that is not in the night is only put on the list; asking twice lists it once", () => {
    const p = night(SEEDS[2]!);
    const absent = "no-such-orchestra";
    const r = avoidOrchestraTonight(p, absent, deps);
    expect(r.replaced).toEqual([]);
    expect(r.kept).toEqual([]);
    expect(r.playlist.tandas.map(tandaKey)).toEqual(p.tandas.map(tandaKey));
    const twice = avoidOrchestraTonight(r.playlist, absent, deps);
    expect(twice.playlist.options.excludeOrchestras!.filter((x) => x === absent).length).toBe(1);
  });

  it("“play it again tonight” takes it off the list and changes no tanda", () => {
    const p = night(SEEDS[0]!);
    const id = busiest(p);
    const q = avoidOrchestraTonight(p, id, deps, { seed: 7 }).playlist;
    const back = allowOrchestraTonight(q, id);
    expect(back.options.excludeOrchestras ?? []).not.toContain(id);
    expect(back.tandas.map(tandaKey)).toEqual(q.tandas.map(tandaKey));
    // a night that never avoided it is returned as it is
    expect(allowOrchestraTonight(p, id)).toBe(p);
  });
});
