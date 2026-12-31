import { applyFeedback, type ComposeDeps, type ComposeExtras, compose, type Feedback } from "./compose";
import { openingCumparsita } from "./cumparsita";
import { applyNightEdits } from "./nightEdit";
import { renight } from "./swap";
import { OPENING_TOLERANCE } from "./tanda";
import type { ComposeOptions, Playlist, Tanda } from "./types";

/**
 * What "Tell the DJ" asks for, already parsed (by keywords or a model). The semantics are the round-8 ones:
 * "more X" prefers X (weight ×3) and never replaces the pool; "no X" excludes X but a locked tanda that contradicts
 * it is called out; "only X" restricts the pool and is subject to the length guard like everything else.
 */
export interface Refinement {
  feedback?: Feedback[];
  /** "more X" → preferOrchestras */
  more?: string[];
  /** "no X" → excludeOrchestras */
  no?: string[];
  /** "only X" → includeOrchestras (guarded) */
  only?: string[];
  /** explicit option changes (hours, pattern, rules …) */
  patch?: Partial<ComposeOptions>;
}
export interface RefineResult {
  options: Partial<ComposeOptions>;
  /** what was applied, in the DJ's words ("more Juan D'Arienzo", "no Francisco Canaro", "more vals") */
  applied: string[];
  /** what was not, with the reason */
  notApplied: string[];
}
export interface GuardedRefine extends RefineResult {
  /** the night composed with the returned options (same seed, so the client reproduces it) */
  playlist: Playlist;
}

const uniq = (xs: Iterable<string>) => [...new Set(xs)];
const without = (xs: string[] | undefined, drop: string[]) => {
  const out = (xs ?? []).filter((x) => !drop.includes(x));
  return out.length ? out : undefined;
};

/** Map a refinement onto compose options (pure; no composition). `locked` are the tandas the DJ pinned. */
export function refineOptions(
  base: Partial<ComposeOptions>,
  r: Refinement,
  locked: Tanda[] = [],
  nameOf: (id: string) => string = (id) => id,
): RefineResult {
  const applied: string[] = [];
  const notApplied: string[] = [];
  const out: Partial<ComposeOptions> = { ...applyFeedback(base, r.feedback ?? []), ...(r.patch ?? {}) };
  if (r.patch?.context)
    out.context = { ...(applyFeedback(base, r.feedback ?? []).context ?? {}), ...r.patch.context };
  if (r.patch?.rules) out.rules = { ...(base.rules ?? {}), ...r.patch.rules };
  for (const f of r.feedback ?? []) applied.push(f.replace(/-/g, " "));
  for (const k of Object.keys(r.patch ?? {})) if (k !== "context" && k !== "rules") applied.push(k);
  for (const k of Object.keys(r.patch?.rules ?? {})) applied.push(`rules.${k}`);
  const more = uniq(r.more ?? []);
  const no = uniq(r.no ?? []).filter((id) => !more.includes(id));
  const only = uniq(r.only ?? []).filter((id) => !no.includes(id));
  if (more.length) {
    out.preferOrchestras = uniq([...(base.preferOrchestras ?? []), ...more]);
    out.excludeOrchestras = without(base.excludeOrchestras, more);
    for (const id of more) applied.push(`more ${nameOf(id)}`);
  }
  if (no.length) {
    out.excludeOrchestras = uniq([...(out.excludeOrchestras ?? base.excludeOrchestras ?? []), ...no]);
    out.preferOrchestras = without(out.preferOrchestras ?? base.preferOrchestras, no);
    out.includeOrchestras = without(base.includeOrchestras, no);
    for (const id of no) {
      const held = locked.filter((t) => t.locked && t.orchestraId === id);
      if (held.length)
        notApplied.push(
          `no ${nameOf(id)}: tanda ${held.map((t) => t.index + 1).join(", ")} is ${nameOf(id)} and locked; unlock it or keep it`,
        );
      else applied.push(`no ${nameOf(id)}`);
    }
  }
  if (only.length) {
    out.includeOrchestras = only;
    for (const id of only) applied.push(`only ${nameOf(id)}`);
  }
  return { options: out, applied: uniq(applied), notApplied };
}

/**
 * Apply a refinement and compose the result; a night shorter than 90 % of the request is never returned as
 * "Applied". The guard relaxes in order (an "only" pool becomes a preference, then the new exclusions are dropped)
 * and, when nothing fills the hours, keeps the previous options and says why.
 */
export function refineWithGuard(
  base: Partial<ComposeOptions>,
  r: Refinement,
  deps: ComposeDeps,
  extras: ComposeExtras = {},
  nameOf: (id: string) => string = (id) => id,
  previous?: Playlist,
): GuardedRefine {
  const seed = base.seed ?? Math.floor(Math.random() * 1e9);
  const locked = extras.locked ?? [];
  const hours = r.patch?.hours ?? base.hours ?? 4;
  const longEnough = (p: Playlist) => p.stats.durationSec >= 0.9 * hours * 3600;
  const attempt = (ref: Refinement, dropped: string[]) => {
    const res = refineOptions(base, ref, locked, nameOf);
    const options = { ...res.options, seed };
    const playlist = compose(options, deps, extras);
    return { ...res, options, playlist, notApplied: [...res.notApplied, ...dropped] };
  };
  const steps: Array<[Refinement, string[]]> = [[r, []]];
  if (r.only?.length)
    steps.push([
      { ...r, only: undefined, more: uniq([...(r.more ?? []), ...r.only]) },
      [
        `only ${r.only.map(nameOf).join(", ")}: could not fill ${hours} h with that pool, kept as a preference instead`,
      ],
    ]);
  if (r.no?.length)
    steps.push([
      { ...r, only: undefined, no: undefined, more: uniq([...(r.more ?? []), ...(r.only ?? [])]) },
      [`no ${r.no.map(nameOf).join(", ")}: could not fill ${hours} h without them`],
    ]);
  for (const [ref, dropped] of steps) {
    const a = attempt(ref, dropped);
    if (longEnough(a.playlist)) return honest(a, previous, nameOf);
  }
  const asked = [
    ...(r.only ?? []).map((id) => `only ${nameOf(id)}`),
    ...(r.no ?? []).map((id) => `no ${nameOf(id)}`),
    ...(r.more ?? []).map((id) => `more ${nameOf(id)}`),
    ...(r.feedback ?? []).map((f) => f.replace(/-/g, " ")),
  ];
  const options = { ...base, seed };
  return {
    options,
    playlist: compose(options, deps, extras),
    applied: [],
    notApplied: [
      `Could not fill ${hours} h with: ${asked.join(", ") || "these constraints"}; the set was left as it was`,
    ],
  };
}

/** 2026-12 (DJ round 2, F1): how many tandas a "more X" may turn into X on top of what the composer gave it */
export const MORE_EXTRA_TANDAS = 2;
/** …and the engine score it may cost: never under 85, never more than this under the composed night */
export const MORE_SCORE_SLACK = 3;

/**
 * "more X" is a preference the composer weighs, but its rules (canon, gaps, the arc, the panel) decide most chairs, so
 * the preference alone often moved nothing. After composing (compose() calls this on a golden night), up to MORE_EXTRA_TANDAS unlocked tanda chairs of the
 * same rhythm are rebuilt as X where a valid X tanda exists (applyNightEdits refuses any edit that adds a fault or
 * breaks the gap), the opening excepted, while the score stays ≥ 85 and within MORE_SCORE_SLACK.
 */
export function leanTowards(p: Playlist, more: string[], deps: ComposeDeps, locked: Tanda[] = []): Playlist {
  if (!more.length || locked.some((t) => t.locked)) return p;
  const floor = Math.max(85, (p.score?.total ?? 0) - MORE_SCORE_SLACK);
  let cur = p;
  for (const id of more) {
    let added = 0;
    const n = cur.tandas.length;
    // chairs far from the orchestra's tandas first (the gap), the middle of the night before its edges
    const order = cur.tandas
      .map((t, i) => ({ t, i }))
      .filter(({ t, i }) => i > 0 && t.orchestraId !== id && !t.locked)
      .sort((a, b) => Math.abs(a.i - n / 2) - Math.abs(b.i - n / 2));
    for (const { i } of order) {
      if (added >= MORE_EXTRA_TANDAS) break;
      if (cur.tandas[i]!.orchestraId === id) continue;
      const out = applyNightEdits(cur, [{ op: "replace_tanda", tanda: i + 1, orchestraId: id }], deps, {
        seed: (cur.options.seed ?? 1) + 31 + i,
      });
      if (!out.applied.length) continue;
      if ((out.playlist.score?.total ?? 0) < floor) continue;
      cur = out.playlist;
      added++;
    }
  }
  return cur;
}

/**
 * 2026-12 (DJ round 2, F1): an ask the night did not follow is never reported as applied. Against the night the DJ
 * saw: "more X" with no more X tandas, "fewer vals" / "more vals" (and milongas) with the count unchanged or moved the
 * other way go to notApplied with the reason.
 */
function honest(
  r: GuardedRefine,
  previous: Playlist | undefined,
  nameOf: (id: string) => string,
): GuardedRefine {
  if (!previous?.tandas?.length) return r;
  const by = (p: Playlist, f: (t: Tanda) => boolean) => p.tandas.filter(f).length;
  const applied: string[] = [];
  const notApplied = [...r.notApplied];
  const gap = r.options.orchestraRepeatGap ?? previous.options?.orchestraRepeatGap ?? 6;
  for (const a of r.applied) {
    const more = /^more (.+)$/.exec(a);
    const id = more ? (r.options.preferOrchestras ?? []).find((x) => nameOf(x) === more[1]) : undefined;
    if (id) {
      const was = by(previous, (t) => t.orchestraId === id);
      const now = by(r.playlist, (t) => t.orchestraId === id);
      if (now <= was) {
        notApplied.push(
          `${a}: the night already plays ${nameOf(id)} ${was} time${was === 1 ? "" : "s"}, as many as the repeat gap (${gap} tandas) and the night's rules allow`,
        );
        continue;
      }
    }
    const rh = /^(more|fewer) (vals|milongas)$/.exec(a);
    if (rh) {
      const rhythm = rh[2] === "vals" ? "vals" : "milonga";
      const was = by(previous, (t) => t.rhythm === rhythm);
      const now = by(r.playlist, (t) => t.rhythm === rhythm);
      if (rh[1] === "more" ? now <= was : now >= was) {
        notApplied.push(
          `${a}: the night's pattern already holds ${was} ${rh[2]} tanda${was === 1 ? "" : "s"}`,
        );
        continue;
      }
    }
    applied.push(a);
  }
  return { ...r, applied, notApplied };
}

/**
 * 2026-12 (DJ round 2, F10) — a soft start. The opener family is chosen for who opens a night (a known first-tier
 * family) and the panel's fame and order rules then pull its hot hit in (Di Sarli–Rufino ending on En un beso la vida
 * at e69 in a 44 slot), so tanda 1 sat 8–15 points over the arc. After composing, while tanda 1 is more than
 * OPENING_TOLERANCE over its target it is retuned calmer, else rebuilt calmer in the same mode (a new orchestra
 * brings its own opening Cumparsita as the composer pairs them, its fallback recorded; applyNightEdits: the tanda rules hold
 * and the night gains no fault); a change is kept only when the score stays ≥ 85 and no more than a point under the
 * composed night. A post-pass, so the rest of the night is the draw it was.
 */
export function softOpening(p: Playlist, deps: ComposeDeps): Playlist {
  const t = p.tandas[0];
  if (!t || t.locked || t.energy - t.targetEnergy <= OPENING_TOLERANCE) return p;
  const floor = Math.max(85, (p.score?.total ?? 0) - 1);
  let best = p;
  for (const op of [
    { op: "retune", tanda: 1, direction: "calmer" },
    { op: "replace_tanda", tanda: 1, direction: "calmer" },
  ] as const) {
    const out = applyNightEdits(best, [op], deps, { seed: (p.options.seed ?? 1) + 41 });
    const nt = out.playlist.tandas[0];
    if (!out.applied.length || !nt || (out.playlist.score?.total ?? 0) < floor) continue;
    // (the same mode, so the night's vocal mix stays; another orchestra brings its own opening Cumparsita, as the
    // composer pairs them — a night whose new opener has none keeps its tanda 1)
    if (!!nt.vocal !== !!t.vocal) continue;
    let np = out.playlist;
    if (p.opening && nt.orchestraId !== t.orchestraId) {
      const op = openingCumparsita(deps.catalog, p.options, nt, p.closing ?? null);
      if (!op.song) continue;
      const fbs = (np.stats.settingFallbacks ?? []).filter((f) => !f.startsWith("opening:"));
      if (op.fallback) fbs.push(op.fallback);
      np = renight(
        { ...np, opening: op.song, stats: { ...np.stats, settingFallbacks: fbs.length ? fbs : undefined } },
        np.tandas,
      );
      if ((np.score?.total ?? 0) < floor) continue;
    }
    if (nt.energy < best.tandas[0]!.energy) best = np;
    if (nt.energy - nt.targetEnergy <= OPENING_TOLERANCE) break;
  }
  return best;
}
