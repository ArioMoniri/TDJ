import { bigFourProblems } from "./coherence";
import { type ComposeDeps, swapTanda } from "./compose";
import type { DanceRhythm, Playlist, Tanda } from "./types";

/**
 * 2026-12 — a dancer's request (docs/ROADMAP.md Phase 2 "request queue with insert-at-energy"; ENHANCEMENTS E50,
 * the DJ panel's B38: "type orchestra, next legal slot proposal"). The DJ names an orchestra (and a rhythm, a singer
 * when the dancer said one); the engine answers with the places it can play tonight, each a whole night with one
 * tanda changed, for the DJ to choose from — nothing is applied here.
 *
 * A place is a tanda still ahead that may change: from the playhead on, not frozen, not locked or pinned, never the
 * última (it has its own rules). The request takes the slot of a tanda of the same rhythm, so the rhythm cycle, the
 * night's length and the cortinas stay; the composer's own `swapTanda` builds it, so the orchestra and singer gaps,
 * the year spread and "no title twice" hold as in any swap. Ranked by the energy the arc wants in the slot, sooner
 * before later, and a big-four tanda put too close to another steps back.
 */
export interface RequestAsk {
  orchestraId: string;
  /** only this rhythm ("a D'Arienzo vals"); unset: whichever fits */
  rhythm?: DanceRhythm;
  /** only this singer (the catalogue's name), `null` for instrumental; unset: whichever fits */
  singer?: string | null;
}
export interface RequestPlace {
  /** the night with the request in */
  playlist: Playlist;
  /** 0-based: the tanda it plays as */
  index: number;
  /** 0-based: the tanda of tonight it takes the slot of (the same number) */
  replaces: number;
  tanda: Tanda;
  /** points between the tanda's energy and the energy the arc wants in the slot */
  energyOff: number;
  /** lower ranks first */
  cost: number;
}
export interface RequestAnswer {
  /** best first, at most `n` */
  places: RequestPlace[];
  /** 0-based tandas of the orchestra still ahead tonight (the DJ may simply say "it is coming") */
  ahead: number[];
  /** why there is no place: the DJ took it out of tonight, the catalogue has no sides of it, or no slot fits */
  reason?: "not-tonight" | "no-sides" | "no-place";
}
export interface RequestOptions {
  /** 0-based: the first tanda that may change (the Booth passes the one after the playing tanda); default 0 */
  from?: number;
  /** 0-based tandas that may not change whatever their place */
  frozen?: readonly number[];
  /** how many places to offer (default 3) */
  n?: number;
  seed?: number;
}

/** what a tanda later costs a request, per slot (points of energy): sooner is what the dancer hopes for */
export const REQUEST_LATER_COST = 1.5;
/** how many slots ahead a request looks: it is honoured soon or not at all */
export const REQUEST_LOOK_AHEAD = 10;

export function requestPlaces(
  p: Playlist,
  ask: RequestAsk,
  deps: ComposeDeps,
  opts: RequestOptions = {},
): RequestAnswer {
  const id = ask.orchestraId;
  const from = Math.max(0, Math.floor(opts.from ?? 0));
  const frozen = new Set(opts.frozen ?? []);
  const n = Math.max(1, opts.n ?? 3);
  const seed = opts.seed ?? 1;
  const ahead = p.tandas.map((t, i) => (i >= from && t.orchestraId === id ? i : -1)).filter((i) => i >= 0);
  if ((p.options.excludeOrchestras ?? []).includes(id)) return { places: [], ahead, reason: "not-tonight" };
  if (!deps.catalog.byOrchestra.get(id)?.length) return { places: [], ahead, reason: "no-sides" };
  const big = (q: Playlist) =>
    bigFourProblems(q.tandas, q.options).filter((x) => x.kind === "adjacent" || x.kind === "gap").length;
  const big0 = big(p);
  const places: RequestPlace[] = [];
  let looked = 0;
  // the última keeps its own rules: the last tanda is never a place
  for (let i = from; i < p.tandas.length - 1 && looked < REQUEST_LOOK_AHEAD; i++) {
    const t = p.tandas[i]!;
    if (frozen.has(i) || t.locked || t.pinned || t.orchestraId === id) continue;
    if (ask.rhythm && t.rhythm !== ask.rhythm) continue;
    looked++;
    const q = swapTanda(
      p,
      i,
      deps,
      seed + i * 7919,
      (c) => c.orchestraId === id && (ask.singer === undefined || c.singer === ask.singer),
    );
    const nt = q.tandas[i];
    if (q === p || !nt || nt.orchestraId !== id) continue;
    const energyOff = Math.abs(nt.energy - t.targetEnergy);
    places.push({
      playlist: q,
      index: i,
      replaces: i,
      tanda: nt,
      energyOff,
      cost: energyOff + REQUEST_LATER_COST * (looked - 1) + 20 * Math.max(0, big(q) - big0),
    });
  }
  places.sort((a, b) => a.cost - b.cost || a.index - b.index);
  const best = places.slice(0, n);
  return best.length ? { places: best, ahead } : { places: [], ahead, reason: "no-place" };
}
