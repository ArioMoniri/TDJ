import { normTitle } from "./energy";
import {
  askFamilyFactor,
  handFamilyFactor,
  handSideFactor,
  skipFamilyFactor,
  skipSideFactor,
} from "./signals";
import { PAIR_LIMITS } from "./succession";
import type {
  AgentMemory,
  LearnedPreferences,
  Playlist,
  RepoLearnedOverrides,
  Song,
  Tanda,
  TandaPraise,
} from "./types";

/**
 * Round 21 — what TDJ learns from the DJ's edits (docs/specs/round21-engine.md §8). Every hand edit of a night (a
 * swapped side, a replaced or pinned tanda, a search-and-swap) is a statement: the sides and families the DJ put in
 * are wanted, the ones they took out a little less. `learnFromEdit` turns the difference between a night before and
 * after an edit into weighted preferences (bounded, so one evening never dominates), and a pinned tanda into a
 * reusable "DJ tanda template". Compose reads them through `ComposeOptions.learned` (the web merges the user's memory)
 * and the repo-level store data/knowledge/dj_preferences.json (the featured night's edits). The weights (see
 * learnedSideFactor / learnedFamilyFactor): an unstamped side ×0.9–1.45, an unstamped family ×0.9–1.12; since 2026-12 a
 * family or side the DJ chose by hand (stamped in `hand`, the DJ's own store only) moves on the stronger, fading hand
 * curve of signals.ts — a family ×0.55–1.6, a side ×0.8–1.8 — and the DJ's notes, repeated skips and chips add their
 * own bounded factors. Explicit settings of the night always win; nothing here breaks a rule.
 */
export const LEARN_LIMITS = { sideMax: 3, sideMin: -1, familyMax: 3, familyMin: -1 } as const;
/** 2026-12: a family the DJ keeps taking out by hand may go further down than a set weight (signals.ts hand curve) */
export const HAND_FAMILY_FLOOR = -3;

export const familyKey = (s: Pick<Song, "orchestraId" | "singer" | "rhythm">) =>
  `${s.orchestraId}|${normTitle(s.singer ?? "")}|${s.rhythm}`;

export const emptyLearned = (): LearnedPreferences => ({ sides: {}, families: {}, templates: [], edits: [] });

/**
 * 2026-11 — the variety cap on the DJ's learned tandas (the function review: the Di Sarli / Rufino milonga the DJ
 * pinned played word for word in 41 of 48 new nights). A learned template — a tanda the DJ pinned, or one they
 * praised — plays as it is in about TEMPLATE_SHARE of the nights (a stable draw of the night's seed and the
 * template); on the other nights its family still plays, with another selection of its sides when it has one. A
 * template heard in the DJ's recent nights (memory: the last sets' side sets) rests tonight, and its family's
 * learned weight keeps only TEMPLATE_RECENT_DECAY of its gain.
 */
export const TEMPLATE_SHARE = 1 / 3;
export const TEMPLATE_RECENT_DECAY = 0.25;
/** a family that could only play the template as it is, on a night that is not the template's: its weight at the draw */
export const TEMPLATE_REST = 0.05;
/** a tanda's side set as one key: its song ids sorted, comma-joined */
export const sideSetKey = (ids: readonly string[]) => [...ids].sort().join(",");
/** the learned templates' side sets (templates and praised tandas): side-set key → template id */
export function learnedSideSets(L: LearnedPreferences | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of L?.templates ?? [])
    if (t.songIds?.length) out.set(sideSetKey(t.songIds), `template:${t.id}`);
  for (const p of L?.praise ?? [])
    if (Array.isArray(p.songIds) && p.songIds.length && !out.has(sideSetKey(p.songIds)))
      out.set(sideSetKey(p.songIds), `praise:${p.id}`);
  return out;
}
/** tonight (seed) is one of the nights template `id` plays as it is: a stable hash of both, under `share` */
export function templateNight(seed: number | undefined, id: string, share = TEMPLATE_SHARE): boolean {
  let h = 0x811c9dc5;
  for (const c of `${seed ?? 0}|${id}`) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h / 0x100000000 < share;
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const sidesOf = (t?: Pick<Tanda, "songs"> | null) =>
  (t?.songs ?? []).filter((s) => normTitle(s.title) !== "la cumparsita");

/** one edit's difference: the sides the DJ added and removed, tanda by tanda (and the opening / closing side) */
export function editDiff(
  before: Pick<Playlist, "tandas" | "opening" | "closing">,
  after: Pick<Playlist, "tandas" | "opening" | "closing">,
): { added: Song[]; removed: Song[]; pinned: Tanda[] } {
  const added: Song[] = [];
  const removed: Song[] = [];
  const n = Math.max(before.tandas.length, after.tandas.length);
  for (let i = 0; i < n; i++) {
    const a = new Set(sidesOf(before.tandas[i]).map((s) => s.id));
    const b = new Set(sidesOf(after.tandas[i]).map((s) => s.id));
    for (const s of sidesOf(after.tandas[i])) if (!a.has(s.id)) added.push(s);
    for (const s of sidesOf(before.tandas[i])) if (!b.has(s.id)) removed.push(s);
  }
  for (const k of ["opening", "closing"] as const) {
    const x = before[k],
      y = after[k];
    if (y && x?.id !== y.id) added.push(y);
    if (x && x.id !== y?.id) removed.push(x);
  }
  // a side that only moved between tandas is neither added nor removed
  const addIds = new Set(added.map((s) => s.id));
  const remIds = new Set(removed.map((s) => s.id));
  const pinned = after.tandas.filter((t, i) => t.pinned && !before.tandas[i]?.pinned);
  return {
    added: added.filter((s) => !remIds.has(s.id)),
    removed: removed.filter((s) => !addIds.has(s.id)),
    pinned,
  };
}

/**
 * 2026-11 — the orchestra pairs an edit made and broke: where tanda i changed orchestra, the pairs into it and out of it
 * after the edit +1, the ones before it −0.5 (a pair both made and broken nets out; the same orchestra twice is no pair)
 */
export function pairEdits(
  before: Pick<Playlist, "tandas">,
  after: Pick<Playlist, "tandas">,
): Array<[string, number]> {
  const m = new Map<string, number>();
  const add = (x?: Pick<Tanda, "orchestraId">, y?: Pick<Tanda, "orchestraId">, d = 0) => {
    if (!x || !y || x.orchestraId === y.orchestraId) return;
    const k = `${x.orchestraId}>${y.orchestraId}`;
    m.set(k, (m.get(k) ?? 0) + d);
  };
  const n = Math.min(before.tandas.length, after.tandas.length);
  for (let i = 0; i < n; i++) {
    const b = before.tandas[i]!;
    const a = after.tandas[i]!;
    if (a.orchestraId === b.orchestraId) continue;
    add(after.tandas[i - 1], a, 1);
    add(a, after.tandas[i + 1], 1);
    add(before.tandas[i - 1], b, -0.5);
    add(b, before.tandas[i + 1], -0.5);
  }
  return [...m.entries()].filter(([, d]) => d !== 0).sort(([x], [y]) => x.localeCompare(y));
}

/** fold one edit into the learned preferences (chosen +1, replaced −0.5; bounded) */
export function learnFromEdit(
  learned: LearnedPreferences | undefined,
  before: Pick<Playlist, "tandas" | "opening" | "closing">,
  after: Pick<Playlist, "id" | "tandas" | "opening" | "closing">,
  at = new Date().toISOString(),
  note?: string,
): LearnedPreferences {
  const L: LearnedPreferences = structuredClone(learned ?? emptyLearned());
  L.sides ??= {};
  L.families ??= {};
  L.templates ??= [];
  L.edits ??= [];
  const { added, removed, pinned } = editDiff(before, after);
  if (!added.length && !removed.length && !pinned.length) return L;
  const bump = (m: Record<string, number>, k: string, d: number, lo: number, hi: number) => {
    m[k] = Math.round(clamp((m[k] ?? 0) + d, lo, hi) * 100) / 100;
  };
  for (const s of added) bump(L.sides, s.id, 1, LEARN_LIMITS.sideMin, LEARN_LIMITS.sideMax);
  for (const s of removed) bump(L.sides, s.id, -0.5, LEARN_LIMITS.sideMin, LEARN_LIMITS.sideMax);
  const famA = new Set(added.map(familyKey));
  const famR = new Set(removed.map(familyKey));
  // 2026-12 (signals.ts): a hand choice is stamped, so it weighs on the stronger hand curve, fading from today
  L.hand = { ...(L.hand ?? {}) };
  for (const s of [...added, ...removed]) L.hand[`s:${s.id}`] = at;
  for (const k of [...famA, ...famR]) L.hand[`f:${k}`] = at;
  for (const k of famA) bump(L.families, k, 1, LEARN_LIMITS.familyMin, LEARN_LIMITS.familyMax);
  // (a family the DJ took out steps back a full point: ×0.6 in its slot — one evening is a clear statement)
  for (const k of famR) if (!famA.has(k)) bump(L.families, k, -1, HAND_FAMILY_FLOOR, LEARN_LIMITS.familyMax);
  // 2026-11 (succession.ts): a tanda the DJ replaced teaches its pairs — the new tanda after its neighbour and before
  // the next +1, the pairs it broke −0.5 (inside PAIR_LIMITS; a nudge of the succession score, never a rule)
  const pairs = pairEdits(before, after);
  if (pairs.length) {
    L.pairs ??= {};
    for (const [k, d] of pairs) bump(L.pairs, k, d, PAIR_LIMITS.min, PAIR_LIMITS.max);
  }
  for (const t of pinned) {
    // a tanda the DJ approved for one night against a rule ("Do it as I said") is never a template
    if (t.pinned?.exception) continue;
    const id = `${t.rhythm}:${t.songs.map((s) => s.id).join(",")}`;
    if (L.templates.some((x) => x.id === id)) continue;
    L.templates.push({
      id,
      rhythm: t.rhythm,
      name: `${[...new Set(t.songs.map((s) => s.orchestra))].join(" + ")} · ${t.songs.map((s) => s.title).join(", ")}`,
      songIds: t.songs.map((s) => s.id),
      at,
    });
  }
  L.edits.unshift({
    at,
    playlistId: after.id,
    added: added.map((s) => s.id),
    removed: removed.map((s) => s.id),
    ...(note ? { note } : {}),
  });
  L.edits = L.edits.slice(0, 100);
  L.updatedAt = at;
  return L;
}

/** merge two learned stores (the repo-level one under the DJ's own: the DJ's values win per key) */
export function mergeLearned(
  base?: LearnedPreferences | null,
  mine?: LearnedPreferences | null,
): LearnedPreferences {
  // the DJ's overrides of the repo-level store (Database → Memory: off, reweighted, deleted)
  base = applyRepoOverrides(base, mine?.repo);
  return {
    sides: { ...(base?.sides ?? {}), ...(mine?.sides ?? {}) },
    families: { ...(base?.families ?? {}), ...(mine?.families ?? {}) },
    templates: [
      ...(mine?.templates ?? []),
      ...(base?.templates ?? []).filter((t) => !mine?.templates?.some((m) => m.id === t.id)),
    ],
    edits: [...(mine?.edits ?? []), ...(base?.edits ?? [])].slice(0, 100),
    // 2026-12 (signals.ts): hand stamps, the notes' asks and the skips are the DJ's own, never the repo-level store's
    ...(mine?.hand ? { hand: mine.hand } : {}),
    ...(mine?.asks?.length ? { asks: mine.asks } : {}),
    ...(mine?.skips && Object.keys(mine.skips).length ? { skips: mine.skips } : {}),
    ...(base?.pairs || mine?.pairs ? { pairs: { ...(base?.pairs ?? {}), ...(mine?.pairs ?? {}) } } : {}),
    // (the floor's lessons are the DJ's own: theirs, whole)
    ...(mine?.floor ? { floor: mine.floor } : base?.floor ? { floor: base.floor } : {}),
    ...(base?.likes || mine?.likes ? { likes: { ...(base?.likes ?? {}), ...(mine?.likes ?? {}) } } : {}),
    ...(base?.praise?.length || mine?.praise?.length
      ? {
          praise: [
            ...(mine?.praise ?? []),
            ...(base?.praise ?? []).filter((p) => !mine?.praise?.some((m) => m.id === p.id)),
          ],
        }
      : {}),
  };
}

/**
 * The repo-level store (the featured night's edits) as the DJ left it: none when switched off, a deleted rule gone,
 * a reweighted family or side at the DJ's weight (inside LEARN_LIMITS). Rule ids are learnedRules' (`family:<key>`,
 * `side:<id>`, `template:<id>`). The store object itself is never changed.
 */
export function applyRepoOverrides(
  base: LearnedPreferences | null | undefined,
  repo: RepoLearnedOverrides | undefined,
): LearnedPreferences | undefined {
  if (!base) return undefined;
  if (!repo) return base;
  if (repo.off) return undefined;
  const del = new Set(repo.deleted ?? []);
  const keep = (kind: string, m?: Record<string, number>, lo = -1, hi = 3) => {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(m ?? {})) {
      const id = `${kind}:${k}`;
      if (del.has(id)) continue;
      const w = repo.weights?.[id];
      out[k] = w === undefined || !Number.isFinite(w) ? v : Math.round(clamp(w, lo, hi) * 100) / 100;
    }
    return out;
  };
  return {
    ...base,
    sides: keep("side", base.sides, LEARN_LIMITS.sideMin, LEARN_LIMITS.sideMax),
    families: keep("family", base.families, LEARN_LIMITS.familyMin, LEARN_LIMITS.familyMax),
    ...(base.pairs ? { pairs: keep("pair", base.pairs, PAIR_LIMITS.min, PAIR_LIMITS.max) } : {}),
    templates: (base.templates ?? []).filter((t) => !del.has(`template:${t.id}`)),
    ...(base.praise ? { praise: base.praise.filter((p) => !del.has(`praise:${p.id}`)) } : {}),
  };
}

/**
 * The compose weights (round 21b, capped so a fresh night stays inside the benchmark band): a chosen side ×1.15 per
 * point up to ×1.45, only when it has a checked Spotify id and is not a suspect stream (a learned side never pulls in
 * one the stream rule would refuse); a replaced side steps back to ×0.9 at most (never enough to push a famous side
 * out for an unknown one); a family ×1.04 per point up to ×1.12, a replaced family down to ×0.9 (a family weight moves the night's
 * orchestras, and so the round 9–17 placement rules — rhythmic runs, the last side — it stays a nudge). The weights carry no
 * era: the DJ's out-of-era tandas teach their families and sides, never "these years are fine" — the night's era
 * settings and the year rules still decide.
 */
export const learnedSideFactor = (
  L: LearnedPreferences | undefined,
  id: string,
  s?: Pick<Song, "spotify" | "streamSuspect">,
  ctx: { now?: number } = {},
) => {
  const skip = L?.skips ? skipSideFactor(L, id, ctx.now) : 1;
  return Math.round(editSideFactor(L, id, s, ctx.now) * skip * 100) / 100;
};
/** the side's weight from the DJ's edits alone (hand curve when stamped) */
export function editSideFactor(
  L: LearnedPreferences | undefined,
  id: string,
  s?: Pick<Song, "spotify" | "streamSuspect">,
  now = Date.now(),
) {
  const v = L?.sides?.[id];
  if (v === undefined) return 1;
  if (v >= 0 && s && (!s.spotify?.uri || s.streamSuspect)) return 1;
  const h = L?.hand ? handSideFactor(L, id, v, now) : undefined;
  if (h !== undefined) return h;
  if (v < 0) return Math.max(0.9, 1 + 0.1 * v);
  return Math.min(1.45, 1 + 0.15 * v);
}
/** the family's weight from the DJ's edits and rated nights alone (hand curve when stamped) */
export function editFamilyFactor(
  L: LearnedPreferences | undefined,
  key: string,
  years?: readonly [number, number] | null,
  now = Date.now(),
) {
  const v = learnedFamilyWeight(L, key, years);
  if (v === undefined) return 1;
  const h = L?.hand ? handFamilyFactor(L, key, v, now) : undefined;
  if (h !== undefined) return h;
  return v >= 0 ? Math.min(1.12, 1 + 0.04 * v) : Math.max(0.9, 1 + 0.1 * v);
}
/**
 * A family's whole learned factor in a slot: the edits (and rated nights), the DJ's notes' asks (in the part of the
 * night `position` is in) and the DJ's skips — each bounded (signals.ts), the product never over ×2 or under ×0.25.
 */
export const learnedFamilyFactor = (
  L: LearnedPreferences | undefined,
  key: string,
  years?: readonly [number, number] | null,
  ctx: { now?: number; position?: number } = {},
) => {
  const e = editFamilyFactor(L, key, years, ctx.now);
  if (!L?.asks && !L?.skips) return e;
  const a = askFamilyFactor(L, key, years, ctx.position, ctx.now);
  const k = skipFamilyFactor(L, key, ctx.now);
  return Math.round(clamp(e * a * k, 0.25, 2) * 100) / 100;
};

/**
 * Thumbs up / down on a night (likes.ts). A like gives each of the night's tanda families (orchestra + singer + rhythm
 * + year band) +0.3, a pinned DJ tanda +0.45 — both under a lock (+0.5) and a swap (+1), so one like never outweighs
 * an explicit edit; a dislike −0.1 (scaled down: a dislike nudges, never bans). Summed over the rated nights and
 * capped at +0.9 / −0.3 per family (×1.036 / ×0.97 in its slot), then added to the edits' weight inside LEARN_LIMITS.
 */
export const LIKE_WEIGHTS = { like: 0.3, pinned: 0.45, dislike: -0.1, max: 0.9, min: -0.3 } as const;

/** a year band of five years ("1940" = 1940–44) from a tanda's or a family window's years; "" when undated */
export const yearBand = (years?: readonly [number, number] | null) =>
  years ? String(Math.floor((years[0] + years[1]) / 2 / 5) * 5) : "";

const likeIndex = new WeakMap<LearnedPreferences, Map<string, Array<[number | null, number]>>>();
/** the rated nights summed per family key: [band start (null = any year), weight] */
function likesByFamily(L: LearnedPreferences) {
  let m = likeIndex.get(L);
  if (m) return m;
  m = new Map();
  for (const n of Object.values(L.likes ?? {}))
    for (const [k4, w] of Object.entries(n.families ?? {})) {
      const i = k4.lastIndexOf("|");
      const key = k4.slice(0, i);
      const band = k4.slice(i + 1) ? Number(k4.slice(i + 1)) : null;
      const arr = m.get(key) ?? [];
      const at = arr.find((x) => x[0] === band);
      if (at) at[1] += w;
      else arr.push([band, w]);
      m.set(key, arr);
    }
  likeIndex.set(L, m);
  return m;
}

/** what the rated nights add to a family in these years (capped); undefined when no rated night carries it */
export function likedFamilyWeight(
  L: LearnedPreferences | undefined,
  key: string,
  years?: readonly [number, number] | null,
): number | undefined {
  if (!L?.likes) return undefined;
  const rows = likesByFamily(L).get(key);
  if (!rows) return undefined;
  let sum = 0;
  let hit = false;
  for (const [band, w] of rows)
    if (band === null || !years || (years[0] <= band + 4 && years[1] >= band)) {
      sum += w;
      hit = true;
    }
  if (!hit) return undefined;
  return Math.round(clamp(sum, LIKE_WEIGHTS.min, LIKE_WEIGHTS.max) * 100) / 100;
}

/** a family's learned weight: the DJ's edits plus the rated nights (inside LEARN_LIMITS); undefined = never learned */
export function learnedFamilyWeight(
  L: LearnedPreferences | undefined,
  key: string,
  years?: readonly [number, number] | null,
): number | undefined {
  const edit = L?.families?.[key];
  const like = likedFamilyWeight(L, key, years);
  if (like === undefined) return edit;
  return Math.round(clamp((edit ?? 0) + like, LEARN_LIMITS.familyMin, LEARN_LIMITS.familyMax) * 100) / 100;
}

/**
 * The tandas the DJ praised (praise.ts), the well-formed entries, at most 100: a record of the DJ's feedback (Database
 * → Memory lists it); compose reads each only as one "Floor full ♥" on the tanda (favourites.ts withPraise).
 */
export function praiseList(L: LearnedPreferences | null | undefined): TandaPraise[] {
  const ps = L?.praise;
  if (!Array.isArray(ps) || !ps.length) return [];
  return ps
    .filter(
      (p) =>
        !!p &&
        typeof p.family === "string" &&
        typeof p.role === "string" &&
        Array.isArray(p.songIds) &&
        p.songIds.every((x) => typeof x === "string"),
    )
    .slice(0, 100);
}

/** the learned store kept in the DJ's memory (AgentMemory.learned) */
export function rememberEdit(
  memory: AgentMemory,
  before: Pick<Playlist, "tandas" | "opening" | "closing">,
  after: Pick<Playlist, "id" | "tandas" | "opening" | "closing">,
  note?: string,
): AgentMemory {
  const at = new Date().toISOString();
  return { ...memory, learned: learnFromEdit(memory.learned, before, after, at, note), updatedAt: at };
}

/** one line per learned preference, for Settings ("What TDJ learned from your edits") and the AI prompts */
export function describeLearned(
  L: LearnedPreferences | undefined,
  nameOf: (id: string) => string = (x) => x,
): string[] {
  if (!L) return [];
  const out: string[] = [];
  const fams = Object.entries(L.families ?? {}).sort((a, b) => b[1] - a[1]);
  for (const [k, v] of fams) {
    const [orch, singer, rhythm] = k.split("|");
    out.push(
      `${v > 0 ? "more" : "less"} ${nameOf(orch ?? "")}${singer ? ` / ${singer}` : " instrumental"} ${rhythm} (${v > 0 ? "+" : ""}${v})`,
    );
  }
  const sides = Object.entries(L.sides ?? {});
  const up = sides.filter(([, v]) => v > 0).length;
  const down = sides.filter(([, v]) => v < 0).length;
  if (sides.length) out.push(`${up} sides you chose, ${down} you replaced`);
  if (L.templates?.length) out.push(`${L.templates.length} tandas kept as your templates`);
  const pairs = Object.entries(L.pairs ?? {}).filter(([, v]) => v > 0);
  if (pairs.length)
    out.push(`${pairs.length} tanda pairs you made by hand (they follow each other a little more often)`);
  for (const p of praiseList(L).slice(0, 5))
    out.push(
      `feedback, a tanda was great (a ♥ for its songs): ${p.name ?? p.family} (${p.role}): "${p.reason}"${p.note ? ` (${p.note})` : ""}`,
    );
  const rated = Object.values(L.likes ?? {});
  if (rated.length)
    out.push(
      `${rated.filter((n) => n.liked).length} nights you liked, ${rated.filter((n) => !n.liked).length} you disliked (their families weigh a little more / less)`,
    );
  return out;
}

/**
 * 2026-12 — the DJ's taste per orchestra, from the DJ's own learned store (hand edits and praised tandas; thumbs on
 * whole nights stay the family nudge of likes.ts): net positive = "liked", net negative = "avoided", absent otherwise. Compose keeps the seed-drawn night mood
 * of a liked orchestra from burying it, and of an avoided one from raising it (`tastedBias`); the repo-level store
 * (the featured night) is not read here, so a night without the DJ's memory is the night it always was.
 */
export function tasteOrchestras(L: LearnedPreferences | null | undefined): Map<string, "liked" | "avoided"> {
  const net = new Map<string, number>();
  const add = (key: string, w: number) => {
    const id = key.split("|")[0];
    if (id) net.set(id, (net.get(id) ?? 0) + w);
  };
  for (const [k, w] of Object.entries(L?.families ?? {})) add(k, w);
  // (thumbs on whole nights are left out: a like stays the family nudge likes.ts gives it, never an orchestra's mood)
  for (const p of praiseList(L)) add(p.family, 1);
  // 2026-12 (signals.ts): an orchestra the DJ's notes ask for (or against) for the whole night
  for (const a of L?.asks ?? []) if (a.kind === "orchestra" && !a.when) add(`${a.target}|`, a.polarity);
  const out = new Map<string, "liked" | "avoided">();
  for (const [id, w] of net)
    if (w > 0.05) out.set(id, "liked");
    else if (w < -0.05) out.set(id, "avoided");
  return out;
}

/** the bounds of the taste on the night mood (compose.ts nightBias, drawn 0.5–1.6) */
export const TASTE_BIAS = { likedMin: 1, avoidedMax: 0.85 } as const;
/** a night mood under the DJ's taste: a liked orchestra's never under likedMin, an avoided one's never over avoidedMax */
export const tastedBias = (raw: number, taste: "liked" | "avoided" | undefined) =>
  taste === "liked"
    ? Math.max(raw, TASTE_BIAS.likedMin)
    : taste === "avoided"
      ? Math.min(raw, TASTE_BIAS.avoidedMax)
      : raw;
