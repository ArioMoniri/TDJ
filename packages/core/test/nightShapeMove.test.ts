/**
 * 2026-12 — the orchestra lists that were written out in the engine (repair.ts ULTIMA_CLOSERS and its última pool,
 * compose.ts COLOUR_ORCHESTRAS / NIGHT_ABSENTEES / TANDA_POOL_EXCLUDES, rules.ts NEVER_OPEN and ULTIMA_CLOSERS,
 * vmRepeat.ts BIG, editCheck.ts BIG_FOUR_NAME) moved to data/knowledge/night_shape.json, read through nightShape.ts.
 * A pure move: the 4 h golden nights of the twelve seeds are the same nights, byte for byte. The digests below were
 * taken BEFORE the move (sha256 of the composed night as JSON, without `createdAt`, the one field that is the clock).
 * A rule change that means to change these nights updates the digests in the same commit and says why.
 */
import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import {
  BIG_FOUR,
  BIG_FOUR_FULL,
  BIG_FOUR_SHORT,
  COLOUR_ORCHESTRAS,
  NEVER_OPEN,
  NEW_TANDA_ORCHESTRAS,
  NIGHT_ABSENTEES,
  ULTIMA_CLOSERS,
  ULTIMA_POOL,
  ULTIMA_REPAIR_POOL,
  ULTIMA_VOCAL_CLOSERS,
} from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce, WARM_TIMEOUT, warm } from "./composeOnce";

let deps: ReturnType<typeof loadCatalog>;
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const night = (seed: number) => composeOnce({ hours: 4, eras: ["golden"], seed }, deps);
const digest = (seed: number) => {
  const { createdAt: _clock, ...rest } = night(seed) as unknown as Record<string, unknown>;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex").slice(0, 16);
};

/**
 * seed → digest, taken on e72a968 + the 2026-12 engine commits, before the lists moved.
 * 2026-12-06: seeds 2, 3, 7, 9, 10, 12 re-taken after the D'Arienzo fallback note was reworded (vmRepeat.ts, wording
 * only): with the old wording put back these six give the old digests, so the music is the same.
 */
const BEFORE: Record<number, string> = {
  1: "884f5599b26abe6b",
  2: "d2855cacf311b069",
  3: "67de3baf1f55310d",
  4: "daeb34c7607831ee",
  5: "40b45b0fb05a7396",
  6: "e4031d8b1fda8b2f",
  7: "ef40f0dda459db4d",
  8: "e0acf92cfad5db35",
  9: "b88e208175d6fbed",
  10: "a7699086cf0644d3",
  11: "462c6581537c3ed1",
  12: "fb2a78a3ffdb442b",
};

beforeAll(async () => {
  deps = loadCatalog();
  await warm(SEEDS.map((s) => () => night(s)));
}, WARM_TIMEOUT);

describe("the orchestra lists moved to night_shape.json: a pure move", () => {
  it("composes the twelve 4 h golden nights byte for byte as before", () => {
    const now = Object.fromEntries(SEEDS.map((s) => [s, digest(s)]));
    if (process.env.TDJ_PRINT_DIGESTS) console.log(JSON.stringify(now));
    expect(now).toEqual(BEFORE);
  });

  it("keeps the lists as they were written in the code", () => {
    expect(BIG_FOUR).toEqual(["carlos-di-sarli", "juan-d-arienzo", "anibal-troilo", "osvaldo-pugliese"]);
    expect(Object.keys(BIG_FOUR_FULL)).toEqual(Object.keys(BIG_FOUR_SHORT));
    expect(BIG_FOUR_FULL["anibal-troilo"]).toBe("Aníbal Troilo");
    expect([...ULTIMA_CLOSERS]).toEqual([...ULTIMA_POOL]);
    expect(ULTIMA_VOCAL_CLOSERS).toEqual([
      "angel-d-agostino",
      "carlos-di-sarli",
      "anibal-troilo",
      "ricardo-tanturi",
      "rodolfo-biagi",
      "miguel-calo",
    ]);
    // the repair's última pool is the composer's without Rodríguez (as it was written in repair.ts)
    expect(ULTIMA_REPAIR_POOL).toEqual(ULTIMA_POOL.filter((id) => id !== "enrique-rodriguez"));
    expect(COLOUR_ORCHESTRAS).toEqual([
      "miguel-calo",
      "osvaldo-fresedo",
      "lucio-demare",
      "alfredo-de-angelis",
      "quinteto-pirincho",
      "francisco-canaro",
    ]);
    expect(NIGHT_ABSENTEES).toEqual([
      "miguel-calo",
      "pedro-laurenz",
      "enrique-rodriguez",
      "edgardo-donato",
      "alfredo-de-angelis",
      "osvaldo-fresedo",
      "francisco-lomuto",
      "angel-d-agostino",
    ]);
    expect([...NEVER_OPEN]).toEqual([
      "osvaldo-pugliese",
      "rodolfo-biagi",
      "alfredo-gobbi",
      "astor-piazzolla",
      "color-tango",
    ]);
    expect(NEW_TANDA_ORCHESTRAS.map((x) => x.id)).toEqual([
      "carlos-di-sarli",
      "juan-d-arienzo",
      "anibal-troilo",
      "osvaldo-pugliese",
      "miguel-calo",
      "angel-d-agostino",
      "ricardo-tanturi",
      "rodolfo-biagi",
      "francisco-canaro",
      "edgardo-donato",
    ]);
  });

  it("every id in the lists is an orchestra of the catalogue", () => {
    const known = new Set(deps.catalog.songs.map((s) => s.orchestraId));
    const ids = [
      ...BIG_FOUR,
      ...ULTIMA_POOL,
      ...ULTIMA_VOCAL_CLOSERS,
      ...ULTIMA_REPAIR_POOL,
      ...COLOUR_ORCHESTRAS,
      ...NIGHT_ABSENTEES,
      ...NEW_TANDA_ORCHESTRAS.map((x) => x.id),
    ];
    for (const id of ids) expect(known.has(id), id).toBe(true);
  });
});
