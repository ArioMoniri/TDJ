import { type ComposeDeps, type Feedback, swapTanda } from "./compose";
import { applyNightEdits, nightFaults } from "./nightEdit";
import type { Refinement } from "./refine";
import { renight } from "./swap";
import type { DanceRhythm, Playlist, Tanda } from "./types";

/**
 * 2026-12 (DJ round 4, R4a §1–2): a note ("more D'Arienzo, less vals") or a chip ("Stronger finish") is a targeted
 * edit of the night on screen, never a recompose: the tandas that need no change stay as they are (locked and
 * hand-edited ones always), only the chairs the ask needs are rebuilt, the night's length moves by at most
 * NOTE_LENGTH_SLACK_SEC, the engine score never falls under 85, and an edit that gains nothing is not made.
 */

/** the night's length may move by this much (±) for a note or a chip */
export const NOTE_LENGTH_SLACK_SEC = 120;
/** how many chairs a rhythm ask ("fewer vals", "more milongas") turns at most */
export const NOTE_RHYTHM_TANDAS = 3;
/** how many tandas "more X" adds at most (and never past the repeat gap: orchestraLimit) */
export const NOTE_MORE_TANDAS = 3;
/** how many tandas of the last third "Stronger finish" rebuilds at most */
export const NOTE_FINISH_TANDAS = 3;

/** what a note can do as an edit; anything else (hours, arc, "only X", moods…) still recomposes */
const TARGETED: ReadonlySet<Feedback> = new Set<Feedback>([
  "fewer-vals",
  "more-vals",
  "fewer-milongas",
  "more-milongas",
  "stronger-finish",
]);

export interface NoteEditResult {
  playlist: Playlist;
  applied: string[];
  notApplied: string[];
  /** 1-based numbers of the tandas that changed */
  changed: number[];
}

/**
 * The most tandas orchestra `id` can play in a night of `n` tandas with the repeat gap `gap` (one tanda, then the
 * next one `gap` tandas later). The one limit the note, the chips and their messages use.
 */
export function orchestraLimit(n: number, gap: number): number {
  if (n <= 0) return 0;
  return Math.floor((n - 1) / Math.max(1, gap)) + 1;
}

/** whether this refinement can be done as a targeted edit of the night (else: recompose) */
export function isTargetedNote(r: Refinement): boolean {
  if (r.only?.length || (r.patch && Object.keys(r.patch).length)) return false;
  const fb = r.feedback ?? [];
  if (fb.some((f) => !TARGETED.has(f))) return false;
  return fb.length > 0 || !!r.more?.length || !!r.no?.length;
}

const touchable = (t: Tanda) => !t.locked && !t.pinned;
const count = (p: Pick<Playlist, "tandas">, f: (t: Tanda) => boolean) => p.tandas.filter(f).length;
const keyOf = (t: Tanda) => t.songs.map((s) => s.id).join(",");

interface EditCtx {
  deps: ComposeDeps;
  start: Playlist;
  /** score floor: the night never goes under it */
  floor: number;
  /** orchestras whose count no edit may raise (what the note said is their limit) */
  hold: Set<string>;
}

function accept(ctx: EditCtx, cur: Playlist, next: Playlist, needGain = false): boolean {
  if (next === cur) return false;
  if (Math.abs(next.stats.durationSec - ctx.start.stats.durationSec) > NOTE_LENGTH_SLACK_SEC) return false;
  const s = next.score?.total ?? 0;
  if (s < ctx.floor) return false;
  if (needGain && s < (cur.score?.total ?? 0)) return false;
  const before = nightFaults(cur.tandas, cur.options, cur.score?.reasons ?? []);
  if (nightFaults(next.tandas, next.options, next.score?.reasons ?? []).some((f) => !before.includes(f)))
    return false;
  for (const id of ctx.hold)
    if (count(next, (t) => t.orchestraId === id) > count(cur, (t) => t.orchestraId === id)) return false;
  return true;
}

/** tanda `i` rebuilt as a `rhythm` tanda by the composer's own builder (swapTanda), or null */
function asRhythm(
  p: Playlist,
  i: number,
  rhythm: DanceRhythm,
  deps: ComposeDeps,
  seed: number,
): Playlist | null {
  const t = p.tandas[i]!;
  const shell: Playlist = {
    ...p,
    tandas: p.tandas.map((x, j) => (j === i ? { ...x, rhythm, orchestraId: "__slot__" } : x)),
  };
  // the best of a few draws of the composer's builder (by the engine score)
  let best: Playlist | null = null;
  for (let k = 0; k < 4; k++) {
    const q = swapTanda(shell, i, deps, seed + k * 7919);
    if (q === shell) continue;
    const nt = q.tandas[i]!;
    if (nt.rhythm !== rhythm || keyOf(nt) === keyOf(t)) continue;
    // the night's cycle is now the DJ's own: its pattern says so (the strict panel reads the cycle against it)
    const seq = q.tandas.map((x) => (x.rhythm === "tango" ? "T" : x.rhythm === "vals" ? "V" : "M")).join("");
    const r = renight({ ...q, options: { ...q.options, pattern: "custom", customPattern: seq } }, q.tandas);
    if (!best || (r.score?.total ?? 0) > (best.score?.total ?? 0)) best = r;
  }
  return best;
}

/** chairs ordered from the middle of the night out (the opening chair and the last tanda are kept) */
const middleFirst = (p: Playlist, f: (t: Tanda, i: number) => boolean) => {
  const n = p.tandas.length;
  return p.tandas
    .map((t, i) => ({ t, i }))
    .filter(({ t, i }) => i > 0 && i < n - 1 && touchable(t) && f(t, i))
    .sort((a, b) => Math.abs(a.i - n / 2) - Math.abs(b.i - n / 2))
    .map(({ i }) => i);
};

function rhythmAsk(ctx: EditCtx, cur: Playlist, f: Feedback, seed: number) {
  const m = /^(more|fewer)-(vals|milongas)$/.exec(f)!;
  const rh: DanceRhythm = m[2] === "vals" ? "vals" : "milonga";
  const label = `${m[1]} ${m[2]}`;
  const was = count(cur, (t) => t.rhythm === rh);
  let p = cur;
  let turned = 0;
  const want = m[1] === "fewer" ? Math.min(NOTE_RHYTHM_TANDAS, Math.max(1, Math.round(was / 3))) : 2;
  // "more vals": a milonga chair becomes a vals (the TTVTTMTTV cycle), or a tango between two tangos does
  const other: DanceRhythm = rh === "vals" ? "milonga" : "vals";
  const chairsOf = (q: Playlist) =>
    m[1] === "fewer"
      ? middleFirst(q, (t) => t.rhythm === rh)
      : middleFirst(
          q,
          (t, i) =>
            t.rhythm === other ||
            (t.rhythm === "tango" &&
              q.tandas[i - 1]?.rhythm === "tango" &&
              (q.tandas[i + 1]?.rhythm ?? "tango") === "tango"),
        );
  // "fewer vals": a chair becomes the other non-tango rhythm (the T T x cycle stays, as the "fewer vals" cycle
  // TTMTTVTTM does) or a tango; each turn takes the chair and rhythm that keep the best score
  const into: DanceRhythm[] = m[1] === "fewer" ? [rh === "vals" ? "milonga" : "vals", "tango"] : [rh];
  while (turned < want) {
    let best: Playlist | null = null;
    for (const i of chairsOf(p))
      for (const to of into) {
        const q = asRhythm(p, i, to, ctx.deps, seed + i);
        if (q && accept(ctx, p, q) && (!best || (q.score?.total ?? 0) > (best.score?.total ?? 0))) best = q;
      }
    if (!best) break;
    p = best;
    turned++;
  }
  const now = count(p, (t) => t.rhythm === rh);
  return {
    p,
    ok: turned > 0,
    line: turned
      ? `${label} (${was} → ${now} ${m[2]} tanda${now === 1 ? "" : "s"})`
      : `${label}: no ${m[1] === "fewer" ? `${rh} tanda could change rhythm` : `chair could take a ${rh}`} and keep the night valid (the rhythm cycle, the gaps, the length within 2 min, the score at 85 or more)`,
  };
}

function moreOrchestra(ctx: EditCtx, cur: Playlist, id: string, name: string, seed: number) {
  const gap = cur.options.orchestraRepeatGap ?? 6;
  const limit = orchestraLimit(cur.tandas.length, gap);
  const was = count(cur, (t) => t.orchestraId === id);
  let p = cur;
  let added = 0;
  const room = Math.min(NOTE_MORE_TANDAS, limit - was);
  const near = (i: number) =>
    Math.min(99, ...p.tandas.map((t, j) => (t.orchestraId === id ? Math.abs(i - j) : 99)));
  const chairs = middleFirst(p, (t) => t.orchestraId !== id).sort((a, b) => near(b) - near(a));
  for (const i of chairs) {
    if (added >= room) break;
    if (near(i) < gap) continue;
    const out = applyNightEdits(p, [{ op: "replace_tanda", tanda: i + 1, orchestraId: id }], ctx.deps, {
      seed: seed + i,
    });
    if (out.applied.length && accept(ctx, p, out.playlist)) {
      p = out.playlist;
      added++;
    }
  }
  const now = count(p, (t) => t.orchestraId === id);
  if (added) return { p, ok: true, line: `more ${name} (${was} → ${now} tandas)` };
  return {
    p,
    ok: false,
    line:
      now >= limit
        ? `more ${name}: the night already plays ${name} in ${now} tanda${now === 1 ? "" : "s"}, the most the repeat gap (${gap} tandas) allows in ${cur.tandas.length} tandas`
        : `more ${name}: the night already plays ${name} in ${now} tanda${now === 1 ? "" : "s"}; no other ${name} tanda keeps the repeat gap (${gap} tandas), the years and the score`,
  };
}

function noOrchestra(ctx: EditCtx, cur: Playlist, id: string, name: string, seed: number) {
  let p: Playlist = {
    ...cur,
    options: {
      ...cur.options,
      excludeOrchestras: [...new Set([...(cur.options.excludeOrchestras ?? []), id])],
    },
  };
  const held: number[] = [];
  let left = 0;
  for (let i = 0; i < p.tandas.length; i++) {
    const t = p.tandas[i]!;
    if (t.orchestraId !== id) continue;
    if (!touchable(t)) {
      held.push(i + 1);
      continue;
    }
    const out = applyNightEdits(p, [{ op: "replace_tanda", tanda: i + 1 }], ctx.deps, { seed: seed + i });
    if (out.applied.length && out.playlist.tandas[i]!.orchestraId !== id && accept(ctx, p, out.playlist))
      p = out.playlist;
    else left++;
  }
  if (held.length)
    return {
      p,
      ok: false,
      line: `no ${name}: tanda ${held.join(", ")} is ${name} and locked; unlock it or keep it`,
    };
  if (left)
    return {
      p,
      ok: false,
      line: `no ${name}: ${left} ${name} tanda${left === 1 ? "" : "s"} could not be replaced and keep the night valid`,
    };
  return { p, ok: true, line: `no ${name}` };
}

function strongerFinish(ctx: EditCtx, cur: Playlist, seed: number) {
  const n = cur.tandas.length;
  const from = Math.floor((2 * n) / 3);
  let p = cur;
  let done = 0;
  const lowFirst = p.tandas
    .map((t, i) => ({ t, i }))
    .filter(({ t, i }) => i >= from && i < n - 1 && touchable(t))
    .sort(
      (a, b) =>
        a.t.energy - (a.t.targetEnergy ?? a.t.energy) - (b.t.energy - (b.t.targetEnergy ?? b.t.energy)),
    )
    .map(({ i }) => i);
  const e0 = Math.round(mean(cur.tandas.slice(from).map((t) => t.energy)));
  for (const i of lowFirst) {
    if (done >= NOTE_FINISH_TANDAS) break;
    const out = applyNightEdits(p, [{ op: "retune", tanda: i + 1, direction: "livelier" }], ctx.deps, {
      seed: seed + i,
    });
    if (out.applied.length && accept(ctx, p, out.playlist, true)) {
      p = out.playlist;
      done++;
    }
  }
  const e1 = Math.round(mean(p.tandas.slice(from).map((t) => t.energy)));
  // a tap that gains neither score nor a felt lift (≥ 2 energy points over the last third) changes nothing
  const gain = (p.score?.total ?? 0) > (cur.score?.total ?? 0) || e1 - e0 >= 2;
  if (!done || !gain)
    return { p: cur, ok: false, line: "stronger finish: Already as strong as the rules allow" };
  return { p, ok: true, line: `stronger finish (last third energy ${e0} → ${e1})` };
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

/**
 * The note or chip as an edit of `night`. Returns null when the ask is not one an edit can do (it recomposes).
 * `hold`: orchestras whose count must not rise (a "more X" the night already gave as far as the rules allow).
 */
export function editNightForNote(
  night: Playlist,
  r: Refinement,
  deps: ComposeDeps,
  nameOf: (id: string) => string = (id) => id,
): NoteEditResult | null {
  if (!night?.tandas?.length || !isTargetedNote(r)) return null;
  const seed = (night.options.seed ?? 1) + 401;
  const more = [...new Set(r.more ?? [])];
  const no = [...new Set(r.no ?? [])].filter((x) => !more.includes(x));
  const hold = new Set<string>(night.options.preferOrchestras ?? []);
  for (const x of more) hold.delete(x);
  // never under 85; a night already under 85 may not fall further
  const ctx: EditCtx = { deps, start: night, floor: Math.min(85, night.score?.total ?? 85), hold };
  const attempt = (rhythmFirst: boolean) => {
    const c: EditCtx = { ...ctx, hold: new Set(ctx.hold) };
    let p: Playlist = night;
    const applied: string[] = [];
    const notApplied: string[] = [];
    const step = (x: { p: Playlist; ok: boolean; line: string }) => {
      p = x.p;
      (x.ok ? applied : notApplied).push(x.line);
    };
    const rhythms = () => {
      for (const f of r.feedback ?? []) if (f !== "stronger-finish") step(rhythmAsk(c, p, f, seed + 2000));
    };
    for (const id of no) step(noOrchestra(c, p, id, nameOf(id), seed + 1000));
    if (rhythmFirst) rhythms();
    for (const id of more) {
      // "more X" then the rest of the note: the rest may not undo it
      step(moreOrchestra(c, p, id, nameOf(id), seed + 3000));
      c.hold.add(id);
    }
    if (!rhythmFirst) rhythms();
    if (r.feedback?.includes("stronger-finish")) step(strongerFinish(c, p, seed + 4000));
    return { p, applied, notApplied };
  };
  // the asks of one note share the score's headroom: both orders are tried, the one that does more of the note
  // (then the better score) is kept
  const a = attempt(false);
  const b = more.length && r.feedback?.some((f) => f !== "stronger-finish") ? attempt(true) : null;
  const pick =
    b &&
    (b.applied.length > a.applied.length ||
      (b.applied.length === a.applied.length && (b.p.score?.total ?? 0) > (a.p.score?.total ?? 0)))
      ? b
      : a;
  const { p, applied, notApplied } = pick;
  const changed = p.tandas
    .map((t, i) =>
      keyOf(t) !== keyOf(night.tandas[i] ?? t) || t.rhythm !== night.tandas[i]?.rhythm ? i + 1 : 0,
    )
    .filter(Boolean);
  const options = {
    ...p.options,
    ...(more.length
      ? { preferOrchestras: [...new Set([...(night.options.preferOrchestras ?? []), ...more])] }
      : {}),
    ...(no.length
      ? {
          excludeOrchestras: [...new Set([...(night.options.excludeOrchestras ?? []), ...no])],
          preferOrchestras: (night.options.preferOrchestras ?? []).filter((x) => !no.includes(x)),
        }
      : {}),
  };
  return { playlist: changed.length ? { ...p, options } : night, applied, notApplied, changed };
}
