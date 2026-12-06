/**
 * DJ walkthrough 2026-12-05, item 4 (docs/reviews/2026-12-05-dj-walkthrough.md): Build by hand with "Opening: La
 * Cumparsita" and "Closing: La Cumparsita" on and two tandas, "Use this night" → a night in Compose with no opening,
 * no closing and no cortina. Invariants, before the engine:
 *
 *  - a hand-built night carries the opening and the closing La Cumparsita its options ask for (`rules.cumparsita`:
 *    both, open, close, none), and a cortina in every gap between its tandas (none with the "none" style);
 *  - the DJ's tandas are untouched (the same sides in the same order, pinned as theirs);
 *  - the same draft and options give the same Cumparsitas and cortinas (the builder's preview is the night).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { buildManualNight, type ComposeOptions, isCumparsita, type Playlist } from "../src/index";
import { loadCatalog } from "../src/load";

let deps: ReturnType<typeof loadCatalog>;
let two: string[][];
let six: string[][];
beforeAll(() => {
  deps = loadCatalog();
  const pick = (orchestra: string, rhythm: string, n: number, from = 1940, to = 1942) =>
    deps.catalog.songs
      .filter(
        (s) =>
          s.orchestra === orchestra &&
          s.rhythm === rhythm &&
          !s.vocal &&
          !!s.year &&
          s.year >= from &&
          s.year <= to &&
          !isCumparsita(s),
      )
      .slice(0, n)
      .map((s) => s.id);
  two = [pick("Carlos Di Sarli", "tango", 4), pick("Juan D'Arienzo", "tango", 4)];
  six = [
    ...two,
    pick("Juan D'Arienzo", "vals", 3, 1936, 1940),
    pick("Aníbal Troilo", "tango", 4, 1941, 1944),
    pick("Osvaldo Pugliese", "tango", 4, 1944, 1948),
    pick("Juan D'Arienzo", "milonga", 3, 1936, 1941),
  ];
  for (const t of six) expect(t.length).toBeGreaterThanOrEqual(3);
}, 600_000);

const opts = (cumparsita: "both" | "open" | "close" | "none", more: Partial<ComposeOptions> = {}) =>
  ({
    hours: 4,
    seed: 7,
    closeWithCumparsita: cumparsita === "both" || cumparsita === "close",
    rules: { cumparsita },
    ...more,
  }) as Partial<ComposeOptions>;
const frame = (p: Playlist) => ({
  opening: p.opening?.id ?? null,
  closing: p.closing?.id ?? null,
  cortinas: p.tandas.map((t) => t.cortina?.id ?? null),
});

describe("item 4 — a hand-built night is the whole night", () => {
  it("two tandas with both switches on: an opening and a closing La Cumparsita, and the cortina between them", () => {
    const p = buildManualNight(two, deps, opts("both"));
    expect(isCumparsita(p.opening)).toBe(true);
    expect(isCumparsita(p.closing)).toBe(true);
    expect(p.opening!.id).not.toBe(p.closing!.id);
    expect(p.tandas[0]!.cortina).toBeTruthy();
    expect(p.tandas.map((t) => t.songs.map((s) => s.id))).toEqual(two);
    expect(p.tandas.every((t) => t.pinned?.by === "dj" && t.locked)).toBe(true);
  });

  it("each switch alone, and neither", () => {
    const open = buildManualNight(two, deps, opts("open"));
    expect([!!open.opening, !!open.closing]).toEqual([true, false]);
    const close = buildManualNight(two, deps, opts("close"));
    expect([!!close.opening, !!close.closing]).toEqual([false, true]);
    const none = buildManualNight(two, deps, opts("none"));
    expect([!!none.opening, !!none.closing]).toEqual([false, false]);
  });

  it("six tandas: a cortina in every gap, never the same one twice in a row; none with the “none” style", () => {
    const p = buildManualNight(six, deps, opts("both"));
    const gaps = p.tandas.slice(0, -1).map((t) => t.cortina?.id ?? null);
    expect(gaps.every(Boolean)).toBe(true);
    for (let i = 1; i < gaps.length; i++) expect(gaps[i]).not.toBe(gaps[i - 1]);
    const bare = buildManualNight(six, deps, opts("both", { cortinaStyle: "none" }));
    expect(bare.tandas.every((t) => !t.cortina)).toBe(true);
    expect(isCumparsita(bare.closing)).toBe(true);
  });

  it("one tanda is a night too: its Cumparsitas, no cortina to place", () => {
    const p = buildManualNight([two[0]!], deps, opts("both"));
    expect(isCumparsita(p.opening)).toBe(true);
    expect(isCumparsita(p.closing)).toBe(true);
  });

  it("the same draft and options give the same night (the builder's preview is what “Use this night” makes)", () => {
    expect(frame(buildManualNight(six, deps, opts("both")))).toEqual(
      frame(buildManualNight(six, deps, opts("both"))),
    );
    expect(frame(buildManualNight(two, deps, opts("both")))).toEqual(
      frame(buildManualNight(two, deps, opts("both"))),
    );
  });

  it("the night's stated length counts what it now plays: the Cumparsitas and the cortinas", () => {
    const none = buildManualNight(two, deps, opts("none", { cortinaStyle: "none" }));
    const both = buildManualNight(two, deps, opts("both"));
    expect(both.stats.durationSec).toBeGreaterThan(none.stats.durationSec);
  });
});
