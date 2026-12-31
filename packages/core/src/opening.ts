/**
 * 2026-12/31 (owner: "allow both"): how the night opens.
 *
 * - "classic" (the default, unset): the canon openers the panel's fame and order rules pick — on the default golden
 *   night the Di Sarli–Rufino family at about energy 52. The night is composed exactly as before; the labels say the
 *   arc asks ≈ CLASSIC_OPENING_TARGET for the first tanda (`openingTarget`).
 * - "soft": a gentle first tanda near SOFT_OPENING_TARGET. Only the opener chair's fame / order / canon-family
 *   constraints relax (a well-known-enough first-tier orchestra, mean fame ≥ SOFT_MIN_FAME, energy ≤ SOFT_MAX_MEAN);
 *   the rhythm, size, year-spread, repeat-gap, title and vocal rules hold, the rest of the night is untouched, and the
 *   opening Cumparsita is matched to the new first tanda. DJ round 3 (N1): when the DJ fixed no years, the opener
 *   may come from any sub-era the night already plays (a golden night opens on golden-early Fresedo–Ray as well as on
 *   golden-peak), so Soft applies on the app's default settings. When no such tanda exists the classic opener plays and
 *   `stats.settingFallbacks` says why ("opening: …").
 */
import type { Catalog } from "./catalog";
import { openingCumparsita } from "./cumparsita";
import { isDanceableSong, normTitle } from "./energy";
import { isColour } from "./knowledge";
import { NEVER_OPEN, OPENERS } from "./rules";
import { strictChecks } from "./strict";
import { renight, retimeTanda } from "./swap";
import { isTandaEligible } from "./tanda";
import type { ComposeOptions, Playlist, Song, Tanda } from "./types";

export type OpeningStyle = "classic" | "soft";
export const CLASSIC_OPENING_TARGET = 52;
export const SOFT_OPENING_TARGET = 44;
/** a soft opener's mean energy ceiling and floor (danceable, never a lullaby) */
export const SOFT_MAX_MEAN = 48;
export const SOFT_MIN_MEAN = 38;
/** a side above this never plays in a soft opener (no "En un Beso la Vida" e69 inside a gentle start) */
export const SOFT_MAX_SIDE = 54;
export const SOFT_MIN_FAME = 3;

export const openingStyleOf = (o: Pick<ComposeOptions, "openingStyle"> | undefined): OpeningStyle =>
  o?.openingStyle === "soft" ? "soft" : "classic";

/**
 * What the arc asks of tanda `t` as the labels show it: the first tanda of a classic night is planned by the canon
 * openers at ≈ 52, not the arc's 44 — the label says so (a soft night, a named opener or a locked tanda keep theirs).
 */
export function openingTarget(
  t: Pick<Tanda, "index" | "targetEnergy" | "locked" | "softOpening">,
  o: Pick<ComposeOptions, "openingStyle" | "rules"> | undefined,
  position = t.index,
): number {
  if (
    position !== 0 ||
    t.locked ||
    t.softOpening ||
    openingStyleOf(o) === "soft" ||
    o?.rules?.openerOrchestra
  )
    return t.targetEnergy;
  return Math.max(t.targetEnergy, CLASSIC_OPENING_TARGET);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);

interface SoftPick {
  songs: Song[];
  score: number;
}

/** the soft first tanda's candidates, best first (pure; exported for the tests) */
export function softOpenerCandidates(p: Playlist, cat: Catalog): SoftPick[] {
  const o = p.options;
  const t0 = p.tandas[0]!;
  const rest = p.tandas.slice(1);
  const usedIds = new Set(rest.flatMap((t) => t.songs.map((s) => s.id)));
  const usedTitles = new Set(rest.flatMap((t) => t.songs.map((s) => normTitle(s.title))));
  if (p.closing) usedTitles.add(normTitle(p.closing.title));
  const gap = o.orchestraRepeatGap ?? 6;
  const sgap = o.singerRepeatGap ?? 4;
  const nearOrch = new Set(rest.slice(0, Math.max(0, gap - 1)).map((t) => t.orchestraId));
  const nearSinger = new Set(
    rest
      .slice(0, Math.max(0, sgap - 1))
      .map((t) => t.singer)
      .filter(Boolean),
  );
  const spread = o.maxYearSpread ?? 4;
  const need = t0.songs.length;
  // the night's era window: when the DJ fixed no years, the opener's sub-era may be any the night already plays
  // (a golden night opens on golden-early Fresedo as well as golden-peak), not only the classic opener's own
  const eras = new Set([t0.era, ...(o.yearRange ? [] : p.tandas.map((t) => t.era))]);
  const groups = new Map<string, Song[]>();
  for (const s of cat.songs) {
    if (s.rhythm !== "tango" || !s.year || s.yearApprox || !eras.has(s.era)) continue;
    if (o.yearRange && (s.year < o.yearRange[0] || s.year > o.yearRange[1])) continue;
    if (!OPENERS[s.orchestraId] || NEVER_OPEN.has(s.orchestraId) || s.orchestraId === "osvaldo-pugliese")
      continue;
    if (isColour(cat.profile(s.orchestraId)) || nearOrch.has(s.orchestraId)) continue;
    if (s.vocal && (!s.singer || nearSinger.has(s.singer))) continue;
    if (usedIds.has(s.id) || usedTitles.has(normTitle(s.title)) || normTitle(s.title) === "la cumparsita")
      continue;
    const e = s.energy ?? 50;
    if (e > SOFT_MAX_SIDE || e < SOFT_MIN_MEAN - 6 || (s.fame ?? 0) < 2) continue;
    if (
      !isDanceableSong(s, cat.blacklist) ||
      cat.nonDance(s.orchestraId, s.title, s.year) ||
      !isTandaEligible(s)
    )
      continue;
    const k = `${s.orchestraId}|${s.vocal ? (s.singerId ?? s.singer) : ""}`;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(s);
  }
  const out: SoftPick[] = [];
  for (const songs of groups.values()) {
    const years = [...new Set(songs.map((s) => s.year!))].sort();
    for (const y of years) {
      const win = songs
        .filter((s) => s.year! >= y && s.year! <= y + spread)
        .sort(
          (a, b) =>
            (b.fame ?? 0) - (a.fame ?? 0) || (a.energy ?? 50) - (b.energy ?? 50) || (a.id < b.id ? -1 : 1),
        );
      const pick: Song[] = [];
      const titles = new Set<string>();
      for (const s of win) {
        if (titles.has(normTitle(s.title))) continue;
        titles.add(normTitle(s.title));
        pick.push(s);
        if (pick.length === need) break;
      }
      if (pick.length < need) continue;
      const e = mean(pick.map((s) => s.energy ?? 50));
      const f = mean(pick.map((s) => s.fame ?? 0));
      if (e > SOFT_MAX_MEAN || e < SOFT_MIN_MEAN || f < SOFT_MIN_FAME) continue;
      out.push({
        songs: pick,
        // (the composed tanda's vocal kind first: the night's vocal share stays as composed when it can; the strict
        // panel judges the share either way)
        score:
          f * 2 +
          (OPENERS[pick[0]!.orchestraId] ?? 1) -
          Math.abs(e - SOFT_OPENING_TARGET) * 0.5 +
          (!!pick[0]!.vocal === t0.vocal ? 10 : 0),
      });
    }
  }
  const key = (x: SoftPick) => x.songs.map((s) => s.id).join(",");
  const seen = new Set<string>();
  return out
    .sort((a, b) => b.score - a.score || (key(a) < key(b) ? -1 : 1))
    .filter((x) => !seen.has(key(x)) && !!seen.add(key(x)));
}

/** the in-tanda orders tried for a soft opener: the most loved side first, then the calmest sides around it */
function orders(songs: Song[]): Song[][] {
  const byFame = [...songs];
  const calmFirst = [...songs].sort((a, b) => (a.energy ?? 50) - (b.energy ?? 50));
  const loved = byFame[0]!;
  const lovedLast = [...byFame.slice(1), loved];
  const chrono = [...songs].sort((a, b) => a.year! - b.year! || (b.fame ?? 0) - (a.fame ?? 0));
  return [byFame, calmFirst, lovedLast, chrono];
}

/**
 * The soft opening applied to a composed night: tanda 1 rebuilt from the calmest well-known sides when the strict
 * panel holds (no new blocker), the opening Cumparsita matched to it; else the night unchanged with the reason.
 */
export function applySoftOpening(p: Playlist, cat: Catalog): Playlist {
  if (openingStyleOf(p.options) !== "soft" || !p.tandas.length) return p;
  const t0 = p.tandas[0]!;
  const notApplied = (why: string): Playlist => ({
    ...p,
    stats: {
      ...p.stats,
      settingFallbacks: [
        ...new Set([...(p.stats.settingFallbacks ?? []), `opening: soft opening not applied — ${why}`]),
      ],
    },
  });
  if (t0.locked) return notApplied("the first tanda is locked");
  if (p.options.rules?.openerOrchestra) return notApplied("you named the opening orchestra");
  if (t0.rhythm !== "tango") return notApplied("the night does not open on a tango");
  if (t0.energy <= SOFT_MAX_MEAN)
    return {
      ...p,
      tandas: [{ ...t0, softOpening: true, targetEnergy: SOFT_OPENING_TARGET }, ...p.tandas.slice(1)],
    };
  const base = strictChecks(p);
  const target = Math.min(t0.targetEnergy, SOFT_OPENING_TARGET);
  const cands = softOpenerCandidates(p, cat).slice(0, 16);
  for (const strictPair of [true, false])
    for (const c of cands) {
      for (const songs of orders(c.songs)) {
        const s0 = songs[0]!;
        const nt0 = retimeTanda(
          {
            ...t0,
            orchestra: s0.orchestra,
            orchestraId: s0.orchestraId,
            singer: s0.vocal ? (s0.singer ?? null) : null,
            vocal: !!s0.vocal,
            era: s0.era,
            style: cat.profile(s0.orchestraId)?.style ?? t0.style,
            taste: undefined,
            heat: undefined,
            band: undefined,
            golden: undefined,
            cohesion: undefined,
            familySplit: undefined,
          },
          songs,
        );
        const energy = Math.round(mean(songs.map((s) => s.energy ?? 50)));
        const yr = nt0.yearRange;
        const nt: Tanda = {
          ...nt0,
          energy,
          targetEnergy: target,
          softOpening: true,
          reason: `soft opening, as you chose: ${s0.orchestra}${nt0.singer ? ` with ${nt0.singer}` : " instrumental"}${yr ? ` ${yr[0] === yr[1] ? yr[0] : `${yr[0]}–${yr[1]}`}` : ""}, energy ${energy} for target ${target}`,
        };
        for (const k of Object.keys(nt) as Array<keyof Tanda>) if (nt[k] === undefined) delete nt[k];
        const tandas = [nt, ...p.tandas.slice(1)];
        let opening = p.opening ?? null;
        const fb = (p.stats.settingFallbacks ?? []).filter((x) => !/^opening: .*La Cumparsita/.test(x));
        if (p.opening) {
          const op = openingCumparsita(cat, p.options, nt, p.closing ?? null);
          if (!op.song || (strictPair && op.fallback)) continue; // the opening Cumparsita pairing holds in both modes
          opening = op.song;
          if (op.fallback) fb.push(op.fallback);
        }
        const q0: Playlist = {
          ...p,
          opening,
          tandas,
          stats: { ...p.stats, settingFallbacks: fb.length ? fb : undefined },
        };
        if (!q0.stats.settingFallbacks) delete q0.stats.settingFallbacks;
        const q = renight(q0, tandas);
        const r = strictChecks(q);
        if (r.blockers > base.blockers) continue;
        return q;
      }
    }
  return notApplied(`no calm, well-known tanda (energy ≤ ${SOFT_MAX_MEAN}) fits the night's rules`);
}

export { openingAskFromText } from "./openingAsk";
