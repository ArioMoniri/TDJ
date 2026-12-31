/**
 * 2026-12 (DJ round 2, F1/F10) — written before the code.
 *  - "more X" in Tell the DJ changes the night: over a set of seeds the preferred orchestra plays more tandas than
 *    without the ask (never fewer on any seed), inside its gap and cap; the result says honestly when it could not;
 *  - "less vals" (fewer-vals) plays fewer vals tandas than the default pattern on every seed;
 *  - the opening tanda sits within OPENING_TOLERANCE energy points of the arc's first slot.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { applyFeedback, compose, OPENING_TOLERANCE, type Playlist, refineWithGuard } from "../src/index";
import { loadCatalog } from "../src/load";
import { WARM_TIMEOUT, warm } from "./composeOnce";

const L = loadCatalog();
const deps = { catalog: L.catalog, cortinas: L.cortinas, contextModel: L.contextModel } as never;
const SEEDS = [1, 2, 3, 4, 5, 6];
const da = (p: Playlist) => p.tandas.filter((t) => t.orchestraId === "juan-d-arienzo").length;
const vals = (p: Playlist) => p.tandas.filter((t) => t.rhythm === "vals").length;
const base = new Map<number, Playlist>();
const more = new Map<number, Playlist>();
const fewer = new Map<number, Playlist>();

beforeAll(async () => {
  await warm(
    SEEDS.flatMap((seed) => [
      () => base.set(seed, compose({ hours: 4, seed }, deps)),
      () => more.set(seed, refineWithGuard({ hours: 4, seed }, { more: ["juan-d-arienzo"] }, deps).playlist),
      () => fewer.set(seed, compose(applyFeedback({ hours: 4, seed }, ["fewer-vals"]), deps)),
    ]),
  );
}, WARM_TIMEOUT);

describe("Tell the DJ changes the night", () => {
  it("more D'Arienzo: more D'Arienzo tandas over the seeds, never fewer on one", () => {
    let a = 0;
    let b = 0;
    for (const s of SEEDS) {
      a += da(base.get(s)!);
      b += da(more.get(s)!);
      expect(da(more.get(s)!)).toBeGreaterThanOrEqual(da(base.get(s)!));
    }
    expect(b).toBeGreaterThan(a);
  });
  it("less vals: fewer vals tandas on every seed", () => {
    for (const s of SEEDS) expect(vals(fewer.get(s)!)).toBeLessThan(vals(base.get(s)!));
  });
  it("the opening tanda sits near the arc's first slot", () => {
    for (const s of SEEDS) {
      const t = base.get(s)!.tandas[0]!;
      expect(Math.abs(t.energy - t.targetEnergy)).toBeLessThanOrEqual(OPENING_TOLERANCE);
    }
  });
});

describe("the refine result is honest", () => {
  it("an ask the night could not follow is reported as not applied, with the reason", () => {
    const prev = base.get(2)!;
    const r = refineWithGuard(
      { hours: 4, seed: 2 },
      { feedback: ["more-vals", "more-vals"] },
      deps,
      {},
      (x) => x,
      {
        ...prev,
        tandas: prev.tandas.concat(prev.tandas),
      },
    );
    expect(r.applied).not.toContain("more vals");
    expect(r.notApplied.join(" ")).toMatch(/more vals: the night's pattern already holds/);
  });
});

describe("compose reports its real stages (F7)", () => {
  it("each stage once in the engine's order, first entries", () => {
    const seen: string[] = [];
    compose({ hours: 4, seed: 3 }, deps, { onPhase: (p) => (seen.includes(p) ? undefined : seen.push(p)) });
    expect(seen).toEqual(["choosing", "ordering", "cortinas", "checking"]);
  });
});
