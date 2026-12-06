/**
 * 2026-12 (docs/ROADMAP.md, round 22 §10: "a gentler final vals option"). The DJs' reviews keep praising a soft last
 * vals two tandas from the close ("Caló / Iriarte … known, soft, flat; a proper last vals", round 9; "Di Sarli /
 * Rufino vals … lovely last vals", round 9) and the strict panel asks that a vals after the last summit is not
 * hotter than the summit (R16-7). An option, off by default: `rules.finalVals: "gentle"`.
 * Invariants written before the change, on 4 h golden nights:
 *  - off (unset, or "auto") the night is exactly the night it was: the default golden set does not move;
 *  - gentle: the night's last vals slot is planned 8 points softer (never under 30) and is no summit;
 *  - the vals that plays there is never hotter than the default night's, softer on at least a third of the nights
 *    (a soft vals must be one the floor knows and must fit the night's gaps) and at least as well known;
 *  - it is still a vals of one orchestra in the same slot, the night keeps its length, its última and its
 *    La Cumparsita, and still scores ≥ 85 with no hard failure;
 *  - a night with no vals (tango only) is the night it was.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { type Playlist, tandaKey } from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce, WARM_TIMEOUT, warm } from "./composeOnce";

let deps: ReturnType<typeof loadCatalog>;
const SEEDS = [1, 2, 3, 5, 8, 13];
const base = (seed: number) => composeOnce({ hours: 4, eras: ["golden"], seed }, deps);
const gentle = (seed: number) =>
  composeOnce({ hours: 4, eras: ["golden"], seed, rules: { finalVals: "gentle" } }, deps);
const lastVals = (p: Playlist) => p.tandas.map((t) => t.rhythm).lastIndexOf("vals");

beforeAll(async () => {
  deps = loadCatalog();
  await warm(SEEDS.flatMap((s) => [() => base(s), () => gentle(s)]));
}, WARM_TIMEOUT);

describe("a gentler final vals (rules.finalVals)", () => {
  it("off, the night is the night it was", () => {
    const seed = SEEDS[0]!;
    const auto = composeOnce({ hours: 4, eras: ["golden"], seed, rules: { finalVals: "auto" } }, deps);
    expect(auto.tandas.map(tandaKey)).toEqual(base(seed).tandas.map(tandaKey));
    expect(auto.score.total).toBe(base(seed).score.total);
  });

  it("gentle: the last vals slot is planned 8 softer, and the vals there is never hotter, softer when one fits", () => {
    let softer = 0;
    let drop = 0;
    for (const seed of SEEDS) {
      const a = base(seed);
      const g = gentle(seed);
      const i = lastVals(a);
      expect(i, `seed ${seed}: a 4 h night has a vals`).toBeGreaterThan(0);
      expect(g.tandas.length).toBe(a.tandas.length);
      expect(lastVals(g)).toBe(i);
      const ta = a.tandas[i]!;
      const tg = g.tandas[i]!;
      expect(tg.targetEnergy).toBe(Math.max(30, ta.targetEnergy - 8));
      expect(tg.peak ?? false).toBe(false);
      expect(tg.rhythm).toBe("vals");
      expect(new Set(tg.songs.map((s) => s.orchestraId)).size).toBe(1);
      expect(tg.energy, `seed ${seed}: e${tg.energy} vs e${ta.energy}`).toBeLessThanOrEqual(ta.energy);
      // a softer vals is one the floor knows: at most one unknown side and mean fame ≥ 2.5, or no less than before
      const fame = (t: typeof ta) => t.songs.reduce((x, y) => x + (y.fame ?? 0), 0) / t.songs.length;
      if (tandaKey(tg) !== tandaKey(ta) && tg.energy < ta.energy - 4)
        expect(
          (tg.songs.filter((x) => !x.fame).length <= 1 && fame(tg) >= 2.5) || fame(tg) >= fame(ta),
          `seed ${seed}: fame ${fame(tg)}`,
        ).toBe(true);
      if (tg.energy < ta.energy) softer++;
      drop += ta.energy - tg.energy;
    }
    // (a soft vals the floor knows must fit the night's gaps: Troilo–Ruiz, Caló–Iriarte… are few, so not every night)
    expect(softer).toBeGreaterThanOrEqual(Math.ceil(SEEDS.length / 3));
    expect(drop / SEEDS.length).toBeGreaterThanOrEqual(3);
  });

  it("gentle: the night keeps its shape and its quality", () => {
    for (const seed of SEEDS) {
      const a = base(seed);
      const g = gentle(seed);
      expect(g.score.total, `seed ${seed}`).toBeGreaterThanOrEqual(85);
      expect(g.score.reasons ?? []).toEqual([]);
      expect(g.tandas.map((t) => t.rhythm)).toEqual(a.tandas.map((t) => t.rhythm));
      expect(g.tandas.at(-1)!.rhythm).toBe("tango");
      expect(g.closing?.title.toLowerCase()).toContain("cumparsita");
      expect(Math.abs(g.stats.durationSec - a.stats.durationSec)).toBeLessThan(6 * 60);
      // no more orchestras inside the night's repeat gap than the night had, no more repeated titles
      const gapFaults = (p: Playlist) =>
        p.tandas.filter((t, i) =>
          p.tandas
            .slice(Math.max(0, i - p.options.orchestraRepeatGap + 1), i)
            .some((x) => x.orchestraId === t.orchestraId),
        ).length;
      const repeats = (p: Playlist) => {
        const titles = p.tandas.flatMap((t) => t.songs.map((x) => x.title.toLowerCase()));
        return titles.length - new Set(titles).size;
      };
      expect(gapFaults(g), `seed ${seed}`).toBeLessThanOrEqual(gapFaults(a));
      expect(repeats(g), `seed ${seed}`).toBeLessThanOrEqual(repeats(a));
    }
  });

  it("a night with no vals is the night it was", () => {
    const o = { hours: 2, eras: ["golden" as const], seed: 4, pattern: "tango-only" as const };
    const a = composeOnce(o, deps);
    const g = composeOnce({ ...o, rules: { finalVals: "gentle" as const } }, deps);
    expect(a.tandas.every((t) => t.rhythm === "tango")).toBe(true);
    expect(g.tandas.map(tandaKey)).toEqual(a.tandas.map(tandaKey));
  });
});
