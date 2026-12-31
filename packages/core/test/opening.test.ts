/**
 * 2026-12 (owner: "allow both"): how the night opens — options.openingStyle (opening.ts).
 * Invariants written before the change, on the default 4 h golden set S1–S12:
 *  - Classic (unset, or "classic") is the night it was: every tanda, the opening and closing Cumparsita, the score;
 *    the labels say the arc asks ≈ 52 for the classic first tanda (openingTarget), the soft one keeps 44;
 *  - Soft: tanda 1 is a calm tango tanda within ±4 of 44 (no side above SOFT_MAX_SIDE, mean fame ≥ 3, one
 *    first-tier non-colour orchestra, never Pugliese, ≤ maxYearSpread years, no title of the rest of the night), or
 *    the classic opener plays and stats.settingFallbacks says why ("opening: soft opening not applied — …");
 *  - Soft relaxes the opener chair only: tandas 2… are the classic night's, the strict panel finds no new blocker,
 *    and the night still scores ≥ 85;
 *  - the opening La Cumparsita follows the first tanda in both modes (openingCumparsita of the first tanda).
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyMemory,
  CLASSIC_OPENING_TARGET,
  improveNight,
  normTitle,
  openingAskFromText,
  openingCumparsita,
  openingFromNotes,
  openingTarget,
  type Playlist,
  parseNoteAsks,
  refineOptions,
  refineWithGuard,
  SOFT_MAX_SIDE,
  SOFT_OPENING_TARGET,
  strictChecks,
  tandaKey,
} from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce, WARM_TIMEOUT, warm } from "./composeOnce";

let deps: ReturnType<typeof loadCatalog>;
const SEEDS = Array.from({ length: 12 }, (_, i) => i + 1);
/** seeds a fresh profile's Compose may draw (13, 15, 30, 31, 32, 34 missed before DJ round 3) */
const UI_SEEDS = [13, 15, 30, 31, 32, 34, 101, 777, 4242, 31337, 123456, 987654];
const classic = (seed: number) => composeOnce({ hours: 4, seed }, deps);
const soft = (seed: number) => composeOnce({ hours: 4, seed, openingStyle: "soft" }, deps);
const strip = (p: Playlist) => ({ tandas: p.tandas, opening: p.opening, closing: p.closing, score: p.score });
const notApplied = (p: Playlist) =>
  (p.stats.settingFallbacks ?? []).find((x) => x.startsWith("opening: soft opening not applied — "));

beforeAll(async () => {
  deps = loadCatalog();
  await warm(SEEDS.flatMap((s) => [() => classic(s), () => soft(s)]));
}, WARM_TIMEOUT);

describe("the opening (options.openingStyle)", () => {
  it("Classic is the night it was (explicit 'classic' composes the same night as unset)", () => {
    for (const seed of [1, 5, 9]) {
      const c = composeOnce({ hours: 4, seed, openingStyle: "classic" }, deps);
      expect(JSON.stringify(strip(c))).toBe(JSON.stringify(strip(classic(seed))));
      expect(c.tandas[0]!.softOpening).toBeUndefined();
    }
  });

  it("the labels: the classic first tanda's arc asks ≈ 52, the soft one 44", () => {
    for (const seed of SEEDS) {
      const c = classic(seed);
      expect(openingTarget(c.tandas[0]!, c.options)).toBe(
        Math.max(c.tandas[0]!.targetEnergy, CLASSIC_OPENING_TARGET),
      );
      expect(openingTarget(c.tandas[1]!, c.options)).toBe(c.tandas[1]!.targetEnergy);
      const s = soft(seed);
      if (s.tandas[0]!.softOpening) expect(openingTarget(s.tandas[0]!, s.options)).toBe(SOFT_OPENING_TARGET);
    }
  });

  it("Soft: tanda 1 within ±4 of 44 where feasible, else the classic opener with the reason", () => {
    let applied = 0;
    for (const seed of SEEDS) {
      const s = soft(seed);
      const c = classic(seed);
      const t = s.tandas[0]!;
      if (t.softOpening) {
        applied++;
        expect(Math.abs(t.energy - SOFT_OPENING_TARGET), `S${seed} e${t.energy}`).toBeLessThanOrEqual(4);
        expect(t.rhythm).toBe("tango");
        expect(new Set(t.songs.map((x) => x.orchestraId)).size).toBe(1);
        expect(t.orchestraId).not.toBe("osvaldo-pugliese");
        expect(Math.max(...t.energyCurve)).toBeLessThanOrEqual(SOFT_MAX_SIDE);
        expect(t.songs.reduce((a, x) => a + (x.fame ?? 0), 0) / t.songs.length).toBeGreaterThanOrEqual(3);
        const ys = t.songs.map((x) => x.year!);
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(s.options.maxYearSpread);
        const later = new Set(s.tandas.slice(1).flatMap((x) => x.songs.map((y) => normTitle(y.title))));
        for (const x of t.songs) expect(later.has(normTitle(x.title))).toBe(false);
        expect(t.reason).toMatch(/^soft opening, as you chose/);
        expect(notApplied(s)).toBeUndefined();
      } else {
        expect(notApplied(s), `S${seed}`).toBeTruthy();
        expect(tandaKey(t)).toBe(tandaKey(c.tandas[0]!));
      }
    }
    // DJ round 3 (N1): feasible on the golden set (a miss falls back visibly)
    expect(applied).toBeGreaterThanOrEqual(11);
  });

  it("DJ round 3 (N1): Soft works on the app's default settings (a fresh profile, any seed)", () => {
    // apps/web DEFAULT_OPTS: what an untouched Compose sends
    const ui = {
      hours: 4,
      eras: ["golden"],
      pattern: "classic",
      tandaShape: "rise-settle",
      arc: "classic-two-peaks",
      cortinaStyle: "family",
      cortinaCultures: ["global"],
      cortinaTrend: "mixed",
      cortinaLengthSec: 45,
      closeWithCumparsita: true,
      floorMood: "balanced",
      tangoTandaSize: 4,
      valsTandaSize: 3,
      milongaTandaSize: 3,
      orchestraRepeatGap: 6,
      maxYearSpread: 4,
    } as const;
    let applied = 0;
    const misses: string[] = [];
    for (const seed of UI_SEEDS) {
      const s = composeOnce({ ...ui, seed, openingStyle: "soft" } as never, deps);
      const t = s.tandas[0]!;
      if (t.softOpening) {
        applied++;
        expect(Math.abs(t.energy - SOFT_OPENING_TARGET), `seed ${seed} e${t.energy}`).toBeLessThanOrEqual(4);
        expect(s.score.total, `seed ${seed}`).toBeGreaterThanOrEqual(85);
      } else misses.push(`${seed}: ${notApplied(s)}`);
    }
    expect(applied, misses.join("; ")).toBeGreaterThanOrEqual(UI_SEEDS.length - 1);
  });

  it("Soft relaxes the opener chair only: the rest of the night, the panel and the score hold", () => {
    for (const seed of SEEDS) {
      const s = soft(seed);
      const c = classic(seed);
      expect(s.tandas.slice(1).map(tandaKey)).toEqual(c.tandas.slice(1).map(tandaKey));
      expect(s.closing?.id).toBe(c.closing?.id);
      expect(strictChecks(s).blockers).toBeLessThanOrEqual(strictChecks(c).blockers);
      expect(s.score.total, `S${seed}`).toBeGreaterThanOrEqual(85);
    }
  });

  it("Improve (and Auto-improve) keeps the soft first tanda's sides", () => {
    for (const seed of [1, 2]) {
      const s = soft(seed);
      if (!s.tandas[0]!.softOpening) continue;
      const r = improveNight(s, deps);
      expect(r.playlist.tandas[0]!.songs.map((x) => x.id)).toEqual(s.tandas[0]!.songs.map((x) => x.id));
    }
  });

  it("the opening La Cumparsita follows the first tanda in both modes", () => {
    for (const seed of SEEDS)
      for (const p of [classic(seed), soft(seed)]) {
        expect(p.opening, `S${seed}`).toBeTruthy();
        const want = openingCumparsita(deps.catalog, p.options, p.tandas[0]!, p.closing ?? null).song;
        expect(p.opening!.id).toBe(want!.id);
      }
  });
});

describe("asking for the opening in words (Refine and notes, en + tr)", () => {
  it("'start softer' / 'daha yumuşak başla' ask for Soft; 'classic opening' / 'klasik açılış' for Classic", () => {
    for (const t of [
      "start softer",
      "Start a bit softer",
      "a soft opening please",
      "daha yumuşak başla",
      "yumuşak açılış",
    ])
      expect(openingAskFromText(t)?.style, t).toBe("soft");
    for (const t of ["classic opening", "klasik açılış"])
      expect(openingAskFromText(t)?.style, t).toBe("classic");
    for (const t of ["softer night", "more vals", "calmer", "no Canaro"])
      expect(openingAskFromText(t), t).toBeNull();
  });

  it("a note's 'start softer' is the soft opening, never a calmer night", () => {
    const asks = parseNoteAsks("start softer", "2026-12-31T00:00:00Z");
    expect(asks.filter((a) => a.kind === "energy")).toEqual([]);
    const notes = [{ at: "2026-12-31T00:00:00Z", text: "daha yumuşak başla", source: "dj" as const }];
    expect(openingFromNotes(notes)).toBe("soft");
    const mem = { notes, feedbackHistory: [], sets: [], preferences: {} };
    expect(applyMemory({ hours: 4 }, mem).openingStyle).toBe("soft");
    expect(applyMemory({ hours: 4, openingStyle: "classic" }, mem).openingStyle).toBe("classic");
    expect(applyMemory({ hours: 4 }, { ...mem, notes: [] }).openingStyle).toBeUndefined();
  });

  it("Refine: the soft opening is applied in the DJ's words", () => {
    const r = refineOptions({ hours: 4 }, { patch: { openingStyle: "soft" } });
    expect(r.options.openingStyle).toBe("soft");
    expect(r.applied).toEqual(["soft opening"]);
  });

  it("Refine: a soft opening the night cannot give is 'Not applied' with the reason", () => {
    const miss = SEEDS.find((s) => !soft(s).tandas[0]!.softOpening);
    if (miss === undefined) return;
    const g = refineWithGuard(
      { hours: 4, seed: miss },
      { patch: { openingStyle: "soft" } },
      deps,
      {},
      (x) => x,
      classic(miss),
    );
    expect(g.applied).not.toContain("soft opening");
    expect(g.notApplied.join(" ")).toMatch(/soft opening: .*the classic opener plays/);
  });
});
