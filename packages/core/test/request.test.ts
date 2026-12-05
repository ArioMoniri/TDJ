/**
 * 2026-12 (docs/ROADMAP.md Phase 2: "request queue with insert-at-energy"; ENHANCEMENTS E50: "type orchestra, next
 * legal slot proposal"). A dancer asks for an orchestra; the engine answers with the places it can play tonight.
 * Invariants written before the change, on 4 h golden nights at several playheads:
 *  - a place is a tanda still ahead (from the playhead on) that may change: never a played, frozen, locked or pinned
 *    tanda, never the última;
 *  - the night of a place differs from tonight's in that one tanda only: the orchestra asked, the same rhythm, the
 *    same number of songs, the slot's cortina and plan kept; the orchestra gap holds; no title twice;
 *  - the places are ranked: the energy the arc wants there first, sooner before later;
 *  - a rhythm asked for is the rhythm played; an orchestra the DJ took out of tonight is not offered (and it says
 *    so); the tandas of the orchestra still ahead are named;
 *  - the same seed gives the same answer; the night given is not changed.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { avoidOrchestraTonight, type Playlist, requestPlaces, tandaKey } from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce, WARM_TIMEOUT, warm } from "./composeOnce";

let deps: ReturnType<typeof loadCatalog>;
const SEEDS = [3, 11];
const night = (seed: number) => composeOnce({ hours: 4, eras: ["golden"], seed }, deps);
/**
 * orchestras a dancer asks for: three the night already plays two or three times (the gaps leave them few places or
 * none — the answer then names the tandas still ahead) and five it plays once or not at all
 */
const ASKED = [
  "carlos-di-sarli",
  "juan-d-arienzo",
  "anibal-troilo",
  "osvaldo-fresedo",
  "lucio-demare",
  "alfredo-de-angelis",
  "enrique-rodriguez",
  "angel-d-agostino",
];

beforeAll(async () => {
  deps = loadCatalog();
  await warm(SEEDS.map((s) => () => night(s)));
}, WARM_TIMEOUT);

function holds(p: Playlist, id: string, from: number, frozen: number[] = []) {
  const r = requestPlaces(p, { orchestraId: id }, deps, { from, frozen, seed: 5 });
  const gap = p.options.orchestraRepeatGap;
  let prev = -Infinity;
  for (const x of r.places) {
    const i = x.index;
    const was = p.tandas[i]!;
    expect(i).toBeGreaterThanOrEqual(from);
    expect(i).toBeLessThan(p.tandas.length - 1);
    expect(frozen).not.toContain(i);
    expect(was.locked || was.pinned).toBeFalsy();
    expect(x.replaces).toBe(i);
    expect(x.tanda.orchestraId).toBe(id);
    expect(x.tanda.rhythm).toBe(was.rhythm);
    expect(x.tanda.songs.length).toBe(was.songs.length);
    expect(x.tanda.cortina?.id).toBe(was.cortina?.id);
    expect(x.tanda.targetEnergy).toBe(was.targetEnergy);
    x.playlist.tandas.forEach((t, k) => {
      if (k !== i) expect(tandaKey(t)).toBe(tandaKey(p.tandas[k]!));
      else expect(tandaKey(t)).toBe(tandaKey(x.tanda));
      if (k !== i && Math.abs(k - i) < gap)
        expect(t.orchestraId, `tanda ${k + 1} beside ${i + 1}`).not.toBe(id);
    });
    const titles = x.playlist.tandas.flatMap((t) => t.songs.map((s) => s.title.toLowerCase()));
    expect(new Set(titles).size).toBe(titles.length);
    expect(x.energyOff).toBe(Math.abs(x.tanda.energy - was.targetEnergy));
    expect(x.cost).toBeGreaterThanOrEqual(prev);
    prev = x.cost;
  }
  expect(new Set(r.places.map((x) => x.index)).size).toBe(r.places.length);
  expect(r.places.length).toBeLessThanOrEqual(3);
  expect(r.ahead).toEqual(
    p.tandas.map((t, i) => (i >= from && t.orchestraId === id ? i : -1)).filter((i) => i >= 0),
  );
  return r;
}

describe("a request: the places an orchestra can play tonight", () => {
  it("offers only tandas that may change, one tanda changed per place, ranked", () => {
    let offered = 0;
    for (const seed of SEEDS) {
      const p = night(seed);
      for (const id of ASKED) for (const from of [0, 10]) offered += holds(p, id, from).places.length;
    }
    // (five of the eight have places at either playhead; the big four mostly answer "it is coming")
    expect(offered).toBeGreaterThan(SEEDS.length * 12);
  });

  it("never a frozen, locked or pinned tanda; never the última", () => {
    const p = night(SEEDS[0]!);
    const id = "osvaldo-fresedo";
    const open = holds(p, id, 0).places.map((x) => x.index);
    expect(open.length).toBeGreaterThan(0);
    const frozen = [open[0]!];
    const q = structuredClone(p);
    if (open[1] !== undefined) q.tandas[open[1]]!.locked = true;
    const r = holds(q, id, 0, frozen);
    expect(r.places.map((x) => x.index)).not.toContain(open[0]);
    if (open[1] !== undefined) expect(r.places.map((x) => x.index)).not.toContain(open[1]);
    // a playhead on the última: nothing to offer, and it says why
    const late = requestPlaces(p, { orchestraId: id }, deps, { from: p.tandas.length - 1 });
    expect(late.places).toEqual([]);
    expect(late.reason).toBe("no-place");
  });

  it("plays the rhythm asked for", () => {
    const p = night(SEEDS[1]!);
    for (const rhythm of ["vals", "milonga", "tango"] as const) {
      const r = requestPlaces(p, { orchestraId: "juan-d-arienzo", rhythm }, deps, { seed: 5 });
      for (const x of r.places) expect(x.tanda.rhythm).toBe(rhythm);
    }
  });

  it("an orchestra taken out of tonight is not offered, and an unknown one has no sides", () => {
    const p = night(SEEDS[0]!);
    const id = "carlos-di-sarli";
    const out = avoidOrchestraTonight(p, id, deps, { seed: 3 }).playlist;
    const r = requestPlaces(out, { orchestraId: id }, deps);
    expect(r.places).toEqual([]);
    expect(r.reason).toBe("not-tonight");
    const none = requestPlaces(p, { orchestraId: "no-such-orchestra" }, deps);
    expect(none.places).toEqual([]);
    expect(none.reason).toBe("no-sides");
  });

  it("is the same answer for the same seed and leaves the night alone", () => {
    const p = night(SEEDS[1]!);
    const before = JSON.stringify(p);
    const a = requestPlaces(p, { orchestraId: "anibal-troilo" }, deps, { from: 4, seed: 9 });
    const b = requestPlaces(p, { orchestraId: "anibal-troilo" }, deps, { from: 4, seed: 9 });
    expect(a.places.map((x) => [x.index, tandaKey(x.tanda)])).toEqual(
      b.places.map((x) => [x.index, tandaKey(x.tanda)]),
    );
    expect(JSON.stringify(p)).toBe(before);
  });
});
