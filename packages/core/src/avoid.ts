import { type ComposeDeps, swapTanda } from "./compose";
import type { Playlist } from "./types";

/**
 * 2026-12 — "No more of this orchestra tonight" (docs/ROADMAP.md Phase 2; the DJ panel's B03: the floor has had
 * enough of an orchestra, or the DJ before played it). One tap instead of a swap per tanda:
 *  - the orchestra goes into the night's own `excludeOrchestras`, the list every later swap, insert, change of the
 *    end and re-compose already reads, so nothing brings it back tonight;
 *  - every tanda of it that may still change is re-rolled by the composer's own `swapTanda` (the same pool rules,
 *    the orchestra and singer gaps, no title twice), its slot, size and cortina kept.
 * Never changed: the tandas before `from` (what the room heard, and the one playing), a `frozen` tanda, a locked or
 * pinned one — they are returned in `kept` for the caller to say so. A night's choice, never a rule: nothing here
 * is learned or stored outside the night.
 */
export interface AvoidOptions {
  /** 0-based: the first tanda that may change (the Booth passes the one after the playing tanda); default 0 */
  from?: number;
  /** 0-based tandas that may not change whatever their place (played out of order, playing) */
  frozen?: readonly number[];
  /** the draws; the same seed gives the same night */
  seed?: number;
}
export interface AvoidResult {
  playlist: Playlist;
  /** 0-based tandas that were replaced */
  replaced: number[];
  /** 0-based tandas of the orchestra that stayed (played, frozen, locked, pinned, or no other family fitted) */
  kept: number[];
}

export function avoidOrchestraTonight(
  p: Playlist,
  orchestraId: string,
  deps: ComposeDeps,
  opts: AvoidOptions = {},
): AvoidResult {
  const from = Math.max(0, Math.floor(opts.from ?? 0));
  const frozen = new Set(opts.frozen ?? []);
  const seed = opts.seed ?? 1;
  const listed = p.options.excludeOrchestras ?? [];
  let q: Playlist = listed.includes(orchestraId)
    ? p
    : { ...p, options: { ...p.options, excludeOrchestras: [...listed, orchestraId] } };
  const replaced: number[] = [];
  const kept: number[] = [];
  p.tandas.forEach((t, i) => {
    if (t.orchestraId !== orchestraId) return;
    if (i < from || frozen.has(i) || t.locked || t.pinned) {
      kept.push(i);
      return;
    }
    const next = swapTanda(q, i, deps, seed + i * 7919);
    if (next === q || next.tandas[i]?.orchestraId === orchestraId) kept.push(i);
    else {
      q = next;
      replaced.push(i);
    }
  });
  return { playlist: q, replaced, kept };
}

/** "Play it again tonight": the orchestra comes off the night's list; no tanda changes. */
export function allowOrchestraTonight(p: Playlist, orchestraId: string): Playlist {
  const listed = p.options.excludeOrchestras ?? [];
  if (!listed.includes(orchestraId)) return p;
  const rest = listed.filter((x) => x !== orchestraId);
  const { excludeOrchestras: _gone, ...options } = p.options;
  return { ...p, options: rest.length ? { ...options, excludeOrchestras: rest } : options };
}
