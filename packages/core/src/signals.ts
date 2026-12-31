import type { Feedback } from "./compose";
import { normTitle } from "./energy";
import { staticProfiles } from "./knowledge";
import { openingAskFromText } from "./openingAsk";
import type { AgentMemory, LearnedPreferences, NoteAsk, Song } from "./types";

/**
 * 2026-12 — composing learns from the DJ's words, repeated chips and skips (test/signals.test.ts). Everything here is
 * the DJ's own memory (on device): the repo-level store never carries asks, skips or hand stamps (mergeLearned takes
 * them from the DJ's side only), so a night without memory is the night it always was. Every signal is a bounded
 * weight on the draw — never a rule: the tanda rules, the arc and the cortina rules still decide.
 */

const DAY = 86400000;
const ageDays = (at: string | undefined, now: number) => {
  const t = at ? Date.parse(at) : Number.NaN;
  return Number.isFinite(t) ? Math.max(0, (now - t) / DAY) : 0;
};
/** half-life decay: 1 when fresh, ½ after `half` days */
export const fade = (at: string | undefined, now: number, half: number) => 0.5 ** (ageDays(at, now) / half);
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r2 = (x: number) => Math.round(x * 100) / 100;

// ───────────────────────────── hand choices ─────────────────────────────

/**
 * A family or side the DJ put in (or took out) by hand: learnFromEdit stamps it in `L.hand` (`f:<family>`, `s:<id>`).
 * Stamped weights move ×(1 + 0.2 per point) up to ×1.6 for a family, ×(1 + 0.27 per point) up to ×1.8 for a side; a
 * family replaced again and again goes down 0.15 per point to ×0.55. The gain fades with the last hand edit's age
 * (half-life HAND_LIMITS.halfLifeDays). Unstamped weights (the repo-level store, older memories) keep learn.ts's curve.
 */
export const HAND_LIMITS = {
  familyMax: 1.6,
  familyMin: 0.55,
  sideMax: 1.8,
  sideMin: 0.8,
  halfLifeDays: 120,
} as const;

export function handFamilyFactor(L: LearnedPreferences | undefined, key: string, v: number, now: number) {
  const at = L?.hand?.[`f:${key}`];
  if (!at) return undefined;
  const d = fade(at, now, HAND_LIMITS.halfLifeDays);
  if (v >= 0) return r2(1 + Math.min(HAND_LIMITS.familyMax - 1, 0.2 * v) * d);
  return r2(1 - Math.min(1 - HAND_LIMITS.familyMin, 0.15 * -v) * d);
}
export function handSideFactor(L: LearnedPreferences | undefined, id: string, v: number, now: number) {
  const at = L?.hand?.[`s:${id}`];
  if (!at) return undefined;
  const d = fade(at, now, HAND_LIMITS.halfLifeDays);
  if (v >= 0) return r2(1 + Math.min(HAND_LIMITS.sideMax - 1, 0.27 * v) * d);
  return r2(1 - Math.min(1 - HAND_LIMITS.sideMin, 0.2 * -v) * d);
}

// ───────────────────────────── notes ─────────────────────────────

interface Lexicon {
  orchestras: Array<{ id: string; label: string; names: string[] }>;
  singers: Array<{ key: string; label: string; names: string[] }>;
}
let LEX: Lexicon | undefined;
/** the orchestra profiles' names, aliases and singers (surnames when they name one person only) */
export function noteLexicon(): Lexicon {
  if (LEX) return LEX;
  const profiles = staticProfiles();
  const orchestras: Lexicon["orchestras"] = [];
  const surnames = new Map<string, number>();
  const last = (n: string) => normTitle(n).split(" ").pop() ?? "";
  for (const p of profiles) surnames.set(last(p.name), (surnames.get(last(p.name)) ?? 0) + 1);
  for (const p of profiles) {
    const names = new Set<string>([normTitle(p.name), ...(p.aliases ?? []).map(normTitle)]);
    const s = last(p.name);
    if (s.length >= 4 && surnames.get(s) === 1) names.add(s);
    // "d arienzo" is also written "darienzo"
    for (const n of [...names]) if (n.includes(" ")) names.add(n.replace(/ /g, ""));
    orchestras.push({
      id: p.id,
      label: p.aliases?.[0] ?? p.name,
      names: [...names].filter((n) => n.length >= 3),
    });
  }
  const orchNames = new Set(orchestras.flatMap((o) => o.names));
  const people = new Map<string, string>();
  for (const p of profiles)
    for (const k of Object.keys(p.singers ?? {}))
      for (const one of k.split(/ - | y /))
        if (one.trim().split(" ").length > 1 && !/^[A-Z]\./.test(one.trim()))
          people.set(normTitle(one), one.trim());
  const sn = new Map<string, number>();
  for (const k of people.keys()) sn.set(last(k), (sn.get(last(k)) ?? 0) + 1);
  const singers: Lexicon["singers"] = [...people.entries()].map(([key, label]) => {
    const names = [key];
    const s = last(key);
    if (s.length >= 4 && sn.get(s) === 1 && !orchNames.has(s)) names.push(s);
    return { key, label, names };
  });
  LEX = { orchestras, singers };
  return LEX;
}

// cue words, folded (normTitle: no accents, ı → i, no apostrophes); longest first where one contains another
const STRONG_NO = [
  "no",
  "never",
  "avoid",
  "without",
  "dont play",
  "do not play",
  "olmasin",
  "istemiyorum",
  "asla",
  "hic",
  "calma",
  "calmasin",
];
const LESS = [
  "less",
  "fewer",
  "too much",
  "too many",
  "not so much",
  "didnt like",
  "did not like",
  "bad",
  "boring",
  "skip",
  "daha az",
  "az",
  "azalt",
  "sevmedim",
  "sevmediler",
  "kotu",
  "cok fazla",
  "fazla oldu",
];
const MORE = [
  "more",
  "extra",
  "again",
  "love",
  "loved",
  "great",
  "amazing",
  "wonderful",
  "perfect",
  "best",
  "beautiful",
  "liked",
  "like",
  "want",
  "worked",
  "daha fazla",
  "daha cok",
  "fazla",
  "harika",
  "harikaydi",
  "super",
  "superdi",
  "sevdim",
  "sevdiler",
  "bayildim",
  "bayildilar",
  "guzel",
  "guzeldi",
  "iyi",
  "iyiydi",
  "muhtesem",
  "muhtesemdi",
  "cok iyi",
];
const EARLY = [
  "before midnight",
  "early",
  "warm up",
  "warmup",
  "at the start",
  "opening",
  "first hour",
  "gece yarisindan once",
  "erken",
  "basta",
  "acilista",
  "ilk saat",
];
const LATE = [
  "after midnight",
  "late",
  "at the end",
  "last hour",
  "closing",
  "gece yarisindan sonra",
  "gec",
  "sonda",
  "kapanista",
  "son saat",
];
const has = (s: string, words: readonly string[]) => words.some((w) => new RegExp(`(^| )${w}( |$)`).test(s));
const hasWord = (s: string, w: string) => new RegExp(`(^| )${w}( |$)`).test(s);

/** the clause's polarity: −1 (less), +1 (more), 0 (no cue); strength 2 for an outright "no" */
function cue(s: string): { polarity: 1 | -1 | 0; strength: 1 | 2 } {
  if (has(s, STRONG_NO)) return { polarity: -1, strength: 2 };
  // (negative phrases first: "daha az" holds "daha", "too much" holds nothing positive)
  if (has(s, LESS)) return { polarity: -1, strength: 1 };
  if (has(s, MORE)) return { polarity: 1, strength: 1 };
  return { polarity: 0, strength: 1 };
}

const RHYTHM: Array<[NoteAsk["target"], RegExp]> = [
  ["vals", /(^| )(vals|valses|valsler|valsleri|valslar|waltz|waltzes)( |$)/],
  ["milonga", /(^| )(milonga|milongas|milongalar|milongalari)( |$)/],
];
const ERA: Array<[string, RegExp]> = [
  ["golden", /(^| )(golden age|golden era|epoca de oro|altin cag|altin donem)( |$)/],
  ["1930", /(^| )(19)?30 ?s( |$)|(^| )thirties( |$)|(^| )(19)?30 ?lar( |$)|(^| )otuzlar( |$)/],
  ["1940", /(^| )(19)?40 ?s( |$)|(^| )forties( |$)|(^| )(19)?40 ?lar( |$)|(^| )kirklar( |$)/],
  ["1950", /(^| )(19)?50 ?s( |$)|(^| )fifties( |$)|(^| )(19)?50 ?ler( |$)|(^| )elliler( |$)/],
];
const ENERGY_UP =
  /(^| )(energetic|energy|lively|livelier|upbeat|rhythmic|enerjik|enerji|hareketli|ritmik)( |$)/;
const ENERGY_DOWN =
  /(^| )(calm|calmer|softer|gentler|romantic|lyrical|sakin|sakinlestir|yumusak|romantik|lirik)( |$)/;
const CORTINA = /(^| )(cortina|cortinas|kortina|kortinalar|kortinalari|cortinalar)( |$)/;
const SHORT = /(^| )(short|shorter|kisa|kisalt|kisaltin)( |$)/;
const LONG = /(^| )(long|longer|uzun|uzat)( |$)/;

/**
 * The DJ's free-text note as structured asks (en + tr, offline, deterministic): orchestras and singers by the
 * profiles' names and aliases, rhythms, eras, energy and cortina length, each with polarity, strength ("no" = 2) and
 * the part of the night it names ("before midnight" = early). Clauses split at punctuation and "and / but / ve / ama".
 */
export function parseNoteAsks(text: string, at: string, lex: Lexicon = noteLexicon()): NoteAsk[] {
  const out: NoteAsk[] = [];
  const push = (a: Omit<NoteAsk, "id" | "at" | "from" | "text">) => {
    const id = `${a.kind}:${a.target}:${a.polarity}:${a.when ?? ""}`;
    const i = out.findIndex((x) => x.kind === a.kind && x.target === a.target && x.when === a.when);
    const row: NoteAsk = { ...a, id, at, from: "note", text: text.trim().slice(0, 200) };
    if (i >= 0) out[i] = row;
    else out.push(row);
  };
  const clauses = text
    .split(/[.;!?\n,]+|\s+(?:and|but|ve|ama|fakat|ancak)\s+/i)
    .map((c) => normTitle(c))
    .filter(Boolean);
  for (const raw of clauses) {
    let c = ` ${raw} `.replace(/\s+/g, " ").trim();
    // 2026-12 (opening.ts): "start softer" asks for the soft opening, never a calmer night
    const ask = openingAskFromText(c);
    if (ask) c = c.replace(ask.phrase, " ").replace(/\s+/g, " ").trim();
    if (!c) continue;
    const { polarity: p0, strength } = cue(c);
    const when: NoteAsk["when"] = has(c, EARLY) ? "early" : has(c, LATE) ? "late" : undefined;
    const opt = when ? { when } : {};
    // names first (longest first), each span taken once so "Troilo Fiorentino" is the orchestra, not the singer too
    const found: Array<{ kind: "orchestra" | "singer"; target: string; label: string }> = [];
    const names = [
      ...lex.orchestras.flatMap((o) =>
        o.names.map((n) => ({ n, kind: "orchestra" as const, target: o.id, label: o.label })),
      ),
      ...lex.singers.flatMap((s) =>
        s.names.map((n) => ({ n, kind: "singer" as const, target: s.key, label: s.label })),
      ),
    ].sort((a, b) => b.n.length - a.n.length || a.target.localeCompare(b.target));
    for (const x of names)
      if (hasWord(c, x.n)) {
        if (!found.some((f) => f.kind === x.kind && f.target === x.target)) found.push(x);
        c = c.replace(new RegExp(`(^| )${x.n}( |$)`, "g"), " ");
      }
    let polarity = p0;
    // "calmer" / "energetic" carry their own direction
    const up = ENERGY_UP.test(c);
    const down = ENERGY_DOWN.test(c);
    if (!found.length && (up || down)) {
      const dir = (down && !up ? -1 : 1) * (polarity === -1 ? -1 : 1);
      push({
        kind: "energy",
        target: "energy",
        label: dir > 0 ? "more energy" : "calmer",
        polarity: dir > 0 ? 1 : -1,
        strength: 1,
        ...opt,
      });
    }
    if (CORTINA.test(c) && (SHORT.test(c) || LONG.test(c) || polarity)) {
      const dir = SHORT.test(c) ? -1 : LONG.test(c) ? 1 : polarity === -1 ? -1 : 1;
      push({
        kind: "cortina",
        target: "length",
        label: dir < 0 ? "shorter cortinas" : "longer cortinas",
        polarity: dir < 0 ? -1 : 1,
        strength: 1,
      });
      continue;
    }
    if (polarity === 0) continue;
    for (const f of found)
      push({
        kind: f.kind,
        target: f.target,
        label: `${polarity > 0 ? "more" : strength === 2 ? "no" : "less"} ${f.label}`,
        polarity,
        strength,
        ...opt,
      });
    if (found.length) continue;
    for (const [target, re] of RHYTHM)
      if (re.test(c))
        push({
          kind: "rhythm",
          target,
          label: `${polarity > 0 ? "more" : "less"} ${target}`,
          polarity,
          strength,
          ...opt,
        });
    for (const [target, re] of ERA)
      if (re.test(c))
        push({
          kind: "era",
          target,
          label: `${polarity > 0 ? "more" : "less"} ${target === "golden" ? "golden age" : `${target.slice(2)}s`}`,
          polarity,
          strength,
          ...opt,
        });
    polarity = 0;
  }
  return out.slice(0, 20);
}

/** the asks of all the DJ's own notes (newest note wins per ask), the AI's structured asks after them; at most 60 */
export function asksFromNotes(
  notes: AgentMemory["notes"] | undefined,
  extra: readonly NoteAsk[] = [],
  forgotten: readonly string[] = [],
): NoteAsk[] {
  const out = new Map<string, NoteAsk>();
  const gone = new Set(forgotten);
  for (const n of [...(notes ?? [])].filter((n) => n.source === "dj").reverse())
    for (const a of parseNoteAsks(n.text, n.at)) {
      const k = `${a.kind}:${a.target}:${a.when ?? ""}`;
      if (!gone.has(`${a.id}@${a.at}`)) out.set(k, a);
    }
  for (const a of extra) out.set(`${a.kind}:${a.target}:${a.when ?? ""}`, a);
  return [...out.values()].slice(0, 60);
}

/** a structured ask from an AI reply, checked: unknown kinds, targets or polarities are dropped */
export function cleanAsk(x: unknown, text: string, at: string): NoteAsk | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const kind = o.kind as NoteAsk["kind"];
  const polarity = o.polarity === 1 || o.polarity === -1 ? o.polarity : null;
  if (!polarity) return null;
  const lex = noteLexicon();
  let target = typeof o.target === "string" ? o.target : "";
  let label = "";
  if (kind === "orchestra") {
    const hit = lex.orchestras.find((q) => q.id === target || q.names.includes(normTitle(target)));
    if (!hit) return null;
    target = hit.id;
    label = hit.label;
  } else if (kind === "singer") {
    const hit = lex.singers.find((q) => q.key === normTitle(target) || q.names.includes(normTitle(target)));
    if (!hit) return null;
    target = hit.key;
    label = hit.label;
  } else if (kind === "rhythm") {
    if (target !== "vals" && target !== "milonga") return null;
    label = target;
  } else if (kind === "era") {
    if (!["golden", "1930", "1940", "1950"].includes(target)) return null;
    label = target === "golden" ? "golden age" : `${target.slice(2)}s`;
  } else if (kind === "energy") {
    target = "energy";
    label = polarity > 0 ? "energy" : "calm";
  } else if (kind === "cortina") {
    target = "length";
    label = polarity > 0 ? "longer cortinas" : "shorter cortinas";
  } else return null;
  const strength = o.strength === 2 ? 2 : 1;
  const when = o.when === "early" || o.when === "late" ? o.when : undefined;
  const lead =
    kind === "energy" || kind === "cortina"
      ? ""
      : `${polarity > 0 ? "more" : strength === 2 ? "no" : "less"} `;
  return {
    id: `${kind}:${target}:${polarity}:${when ?? ""}`,
    kind,
    target,
    label: `${lead}${label}`,
    polarity,
    strength,
    ...(when ? { when } : {}),
    at,
    from: "ai",
    text: text.slice(0, 200),
  };
}

/** asks move a family ×ASK_LIMITS: more ×1.35, less ×0.7, no ×0.35; era ×1.2 / ×0.8; fading with a 180-day half-life */
export const ASK_LIMITS = { min: 0.3, max: 1.6, halfLifeDays: 180 } as const;
const ERA_YEARS: Record<string, [number, number]> = {
  golden: [1935, 1952],
  "1930": [1930, 1939],
  "1940": [1940, 1949],
  "1950": [1950, 1959],
};
const inPart = (when: NoteAsk["when"], position: number | undefined) =>
  !when || position === undefined || (when === "early" ? position < 0.5 : position >= 0.5);

/** the DJ's asks on one family in one slot (position 0..1 of the night) — 1 when none applies */
export function askFamilyFactor(
  L: LearnedPreferences | undefined,
  key: string,
  years: readonly [number, number] | null | undefined,
  position: number | undefined,
  now = Date.now(),
): number {
  const asks = L?.asks;
  if (!asks?.length) return 1;
  const [orch, singer] = key.split("|");
  let f = 1;
  for (const a of asks) {
    if (!inPart(a.when, position)) continue;
    let m = 1;
    if (
      (a.kind === "orchestra" && a.target === orch) ||
      (a.kind === "singer" && singer && a.target === singer)
    )
      m = a.polarity > 0 ? 1.35 : a.strength === 2 ? 0.35 : 0.7;
    else if (a.kind === "era" && years) {
      const e = ERA_YEARS[a.target];
      if (e && years[0] <= e[1] && years[1] >= e[0]) m = a.polarity > 0 ? 1.2 : 0.8;
    }
    if (m !== 1) f *= 1 + (m - 1) * fade(a.at, now, ASK_LIMITS.halfLifeDays);
  }
  return r2(clamp(f, ASK_LIMITS.min, ASK_LIMITS.max));
}
/** the name in the first ask that moved this family ("D'Arienzo"), for "Why this tanda" */
export function askLabelFor(
  L: LearnedPreferences | undefined,
  key: string,
  position?: number,
): string | undefined {
  const [orch, singer] = key.split("|");
  return L?.asks
    ?.find(
      (a) =>
        inPart(a.when, position) &&
        ((a.kind === "orchestra" && a.target === orch) ||
          (a.kind === "singer" && !!singer && a.target === singer)),
    )
    ?.label.replace(/^(more|less|no) /, "");
}

/** the night-level asks (rhythm, energy, cortina length) as the chips they mean — soft, under tonight's settings */
export function askOptionFeedback(asks: readonly NoteAsk[] | undefined): Feedback[] {
  const out: Feedback[] = [];
  for (const a of asks ?? []) {
    if (a.kind === "rhythm" && a.target === "vals") out.push(a.polarity > 0 ? "more-vals" : "fewer-vals");
    if (a.kind === "rhythm" && a.target === "milonga")
      out.push(a.polarity > 0 ? "more-milongas" : "fewer-milongas");
    if (a.kind === "energy") out.push(a.polarity > 0 ? "more-energetic" : "calmer");
    if (a.kind === "cortina") out.push(a.polarity > 0 ? "longer-cortinas" : "shorter-cortinas");
  }
  return [...new Set(out)];
}

/** forget one ask: an AI ask leaves the store; a note's ask is marked forgotten (the note itself stays) */
export function forgetAsk(L: LearnedPreferences, ask: string | NoteAsk): LearnedPreferences {
  const id = typeof ask === "string" ? ask : ask.id;
  const gone = typeof ask === "string" ? L.asks?.find((a) => a.id === id) : ask;
  return {
    ...L,
    asks: (L.asks ?? []).filter((a) => a.id !== id),
    ...(gone && gone.from === "note"
      ? { forgotAsks: [...(L.forgotAsks ?? []), `${gone.id}@${gone.at}`].slice(-200) }
      : {}),
  };
}

// ───────────────────────────── chips ─────────────────────────────

/** the chips that carry over to later nights, and how strongly: 0 for a one-off, ½ at the first repeat, 1 from the third */
export const CHIP_RULE = { halfLifeDays: 60 } as const;
export function chipLevels(
  history: AgentMemory["feedbackHistory"] | undefined,
  now = Date.now(),
): Record<string, number> {
  const byChip = new Map<string, string[]>();
  for (const h of history ?? [])
    for (const f of h.feedback ?? []) byChip.set(f, [...(byChip.get(f) ?? []), h.at]);
  const out: Record<string, number> = {};
  for (const [chip, ats] of byChip) {
    if (ats.length < 2) continue;
    const s = ats.reduce((t, at) => t + fade(at, now, CHIP_RULE.halfLifeDays), 0);
    const level = r2(clamp((s - 1) / 2, 0, 1));
    if (level > 0) out[chip] = level;
  }
  return out;
}

type Opts = Partial<import("./types").ComposeOptions>;
/** repeated chips (and the notes' night-level asks, as half a chip) as option defaults, graded by level */
export function chipOptions(levels: Record<string, number>): Opts {
  const o: Opts = {};
  const lv = (k: string) => levels[k] ?? 0;
  if (lv("more-energetic") > lv("calmer")) {
    if (lv("more-energetic") >= 0.75) o.floorMood = "energetic";
    else o.context = { mood: "energetic" };
  } else if (lv("calmer") > 0) {
    if (lv("calmer") >= 0.75) o.floorMood = "romantic";
    else o.context = { mood: "romantic" };
  }
  if (lv("more-vals") > 0) {
    o.pattern = "custom";
    o.customPattern = lv("more-vals") >= 0.75 ? "TTVTTMTTV" : "TTVTTMTTVTTMTTV";
  } else if (lv("more-milongas") > 0) {
    o.pattern = "custom";
    o.customPattern = lv("more-milongas") >= 0.75 ? "TTMTTVTTM" : "TTMTTVTTMTTVTTM";
  } else if (lv("fewer-milongas") >= 0.75) {
    o.pattern = "custom";
    o.customPattern = "TTVTTVTTM";
  }
  if (lv("shorter-cortinas") > 0) o.cortinaLengthSec = Math.round(45 - 15 * lv("shorter-cortinas"));
  else if (lv("longer-cortinas") > 0) o.cortinaLengthSec = Math.round(45 + 15 * lv("longer-cortinas"));
  if (lv("fewer-repeats") > 0) o.orchestraRepeatGap = 6 + Math.max(1, Math.round(3 * lv("fewer-repeats")));
  return o;
}

// ───────────────────────────── skips ─────────────────────────────

/**
 * A DJ skip: Next / Skip pressed on a side (never a cortina) before SKIP_RULE.maxShare of its length, outside a
 * rehearsal and not because the side failed. A skipped side weighs ×0.9, twice ×0.8, three times ×0.72 … never under
 * sideMin; its family 0.04 × skips^1.3 less, never under familyMin; both fade with a 90-day half-life.
 */
export const SKIP_RULE = { maxShare: 0.4, sideMin: 0.6, familyMin: 0.8, halfLifeDays: 90, maxN: 6 } as const;
export function isDjSkip(x: {
  kind: string;
  elapsed: number;
  length: number;
  rehearsal?: boolean;
  error?: boolean;
}): boolean {
  if (x.kind !== "track" || x.rehearsal || x.error) return false;
  if (!(x.length > 0) || !Number.isFinite(x.elapsed) || x.elapsed < 0) return false;
  return x.elapsed / x.length < SKIP_RULE.maxShare;
}
export function learnFromSkip(
  L: LearnedPreferences | undefined,
  s: Pick<Song, "id" | "orchestraId" | "singer" | "rhythm">,
  at = new Date().toISOString(),
): LearnedPreferences {
  const out: LearnedPreferences = structuredClone(L ?? { sides: {}, families: {}, templates: [], edits: [] });
  const skips = { ...(out.skips ?? {}) };
  const prev = skips[s.id];
  skips[s.id] = {
    n: Math.min(SKIP_RULE.maxN, (prev?.n ?? 0) + 1),
    at,
    family: `${s.orchestraId}|${normTitle(s.singer ?? "")}|${s.rhythm}`,
  };
  const keys = Object.keys(skips);
  if (keys.length > 300)
    for (const k of keys.sort((a, b) => skips[a]!.at.localeCompare(skips[b]!.at)).slice(0, keys.length - 300))
      delete skips[k];
  out.skips = skips;
  out.updatedAt = at;
  return out;
}
export function forgetSkip(L: LearnedPreferences, id: string): LearnedPreferences {
  const skips = { ...(L.skips ?? {}) };
  delete skips[id];
  return { ...L, skips };
}
export function skipSideFactor(L: LearnedPreferences | undefined, id: string, now = Date.now()): number {
  const k = L?.skips?.[id];
  if (!k) return 1;
  const base = Math.max(SKIP_RULE.sideMin, 1 - 0.1 * k.n ** 1.15);
  return r2(1 - (1 - base) * fade(k.at, now, SKIP_RULE.halfLifeDays));
}
const skipFamIndex = new WeakMap<object, Map<string, Array<[number, string]>>>();
export function skipFamilyFactor(L: LearnedPreferences | undefined, key: string, now = Date.now()): number {
  const skips = L?.skips;
  if (!skips) return 1;
  let m = skipFamIndex.get(skips);
  if (!m) {
    m = new Map();
    for (const k of Object.values(skips)) m.set(k.family, [...(m.get(k.family) ?? []), [k.n, k.at]]);
    skipFamIndex.set(skips, m);
  }
  const rows = m.get(key);
  if (!rows) return 1;
  const s = rows.reduce((t, [n, at]) => t + n ** 1.3 * fade(at, now, SKIP_RULE.halfLifeDays), 0);
  return r2(Math.max(SKIP_RULE.familyMin, 1 - 0.04 * s));
}
