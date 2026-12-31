/**
 * DJ round 3 (N3, N4): "Tell the DJ" judged on the night that plays, in one compose.
 *  - refineOnRequest composes the client's own request: when it fills the hours, the night is compose(request)'s,
 *    exactly (the result the app showed before, one compose fewer);
 *  - a "more X" the night could not give says how many tandas X plays in that very night (orchestraTandaCount, the
 *    sidebar's count), never "N times" against another night.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { compose, orchestraTandaCount, type Playlist, refineOnRequest, refineOptions } from "../src/index";
import { loadCatalog } from "../src/load";

let deps: ReturnType<typeof loadCatalog>;
beforeAll(() => {
  deps = loadCatalog();
});
const DA = "juan-d-arienzo";
const nameOf = (id: string) => (id === DA ? "Juan D'Arienzo" : id);
const strip = (p: Playlist) => JSON.stringify({ ...p, id: undefined, createdAt: undefined });

describe("refineOnRequest", () => {
  it("one compose, the request's own night, and counts that match it", () => {
    for (const seed of [13, 16]) {
      const base = { hours: 4, seed };
      const previous = compose(base, deps);
      const r = { feedback: ["fewer-vals" as const], more: [DA] };
      const request = { ...refineOptions(base, r).options, seed };
      const g = refineOnRequest(request, r, deps, {}, nameOf, previous);
      expect(strip(g.playlist)).toBe(strip(compose(request, deps)));
      const n = orchestraTandaCount(g.playlist, DA);
      expect(n).toBe(g.playlist.tandas.filter((t) => t.orchestraId === DA).length);
      const miss = g.notApplied.find((x) => x.startsWith("more Juan D'Arienzo"));
      if (miss) expect(miss).toContain(`plays Juan D'Arienzo in ${n} tanda`);
      else expect(n).toBeGreaterThan(orchestraTandaCount(previous, DA));
      for (const x of g.notApplied) expect(x).not.toMatch(/\d times\b|twice/);
    }
  }, 300_000);
});
