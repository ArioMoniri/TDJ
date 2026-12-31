import { normTitle } from "./energy";
import { praiseList, sideSetKey } from "./learn";
import { forgetLike, learnFromLike, likedShapeDefaults } from "./likes";
import { openingFromNotes } from "./openingAsk";
import { askOptionFeedback, asksFromNotes, chipLevels, chipOptions } from "./signals";
import type { AgentMemory, ComposeOptions, LearnedPreferences, Playlist } from "./types";

export const emptyMemory = (): AgentMemory => ({ notes: [], feedbackHistory: [], sets: [], preferences: {} });

/**
 * The `learned` a request carries: the DJ's own (when learning is on) and, always, the DJ's overrides of the
 * repo-level store (the featured night's edits: switched off, reweighted, deleted rules), which mergeLearned applies.
 */
export function learnedForRequest(
  memory: AgentMemory | null | undefined,
  learn: boolean,
): LearnedPreferences | undefined {
  const mine = learn ? memory?.learned : undefined;
  const repo = memory?.repoLearned;
  if (!repo) return mine;
  return { ...(mine ?? {}), repo };
}

/** Learned preferences sit under explicit options: memory never overrides what the DJ set tonight. */
export function applyMemory(
  partial: Partial<ComposeOptions>,
  memory?: AgentMemory | null,
  opts: { now?: number } = {},
): Partial<ComposeOptions> {
  const recent = recentFromMemory(memory);
  // 2026-12 (opening.ts): a note that asks for the soft opening ("start softer") sets it unless tonight chose one
  const noteOpening = openingFromNotes(memory?.notes);
  const withRecent = (o0: Partial<ComposeOptions>): Partial<ComposeOptions> => {
    const o = noteOpening === "soft" && !o0.openingStyle ? { ...o0, openingStyle: "soft" as const } : o0;
    return o.recent || !recent ? o : { ...o, recent };
  };
  // round 21: what the DJ's edits taught (learn.ts) rides with every compose; tonight's own `learned` wins
  // (2026-12, signals.ts: with the asks of the DJ's own notes, parsed offline, and the AI's, if the DJ asked for them)
  const learned = withNoteAsks(learnedForRequest(memory, true), memory);
  const withLearned = (o: Partial<ComposeOptions>): Partial<ComposeOptions> =>
    learned && !o.learned ? { ...o, learned } : o;
  // thumbs up on nights of the same shape (likes.ts): the lowest layer, under preferences and tonight's settings
  const shape = likedShapeDefaults(memory?.learned);
  // 2026-12 (signals.ts): chips repeated over nights apply gradually from their first repeat, fading; a note's
  // night-level asks ("less vals", "shorter cortinas") weigh as half a chip; both under preferences and tonight
  const levels = chipLevels(memory?.feedbackHistory, opts.now);
  for (const f of askOptionFeedback(learned?.asks)) levels[f] = Math.max(levels[f] ?? 0, 0.5);
  const { context: chipContext, ...chips } = chipOptions(levels);
  if (!memory?.preferences) return withLearned(withRecent({ ...shape, ...chips, ...partial }));
  const { rules, context, ...prefs } = memory.preferences;
  return withLearned(
    withRecent({
      ...shape,
      ...chips,
      ...prefs,
      ...partial,
      rules: { ...(rules ?? {}), ...(partial.rules ?? {}) },
      context: { ...(chipContext ?? {}), ...(context ?? {}), ...(partial.context ?? {}) },
    }),
  );
}

/** the learned store with the asks of the DJ's notes (and the AI's), the forgotten ones left out */
export function withNoteAsks(
  L: LearnedPreferences | undefined,
  memory: AgentMemory | null | undefined,
): LearnedPreferences | undefined {
  const ai = (memory?.learned?.asks ?? []).filter((a) => a.from === "ai");
  const asks = asksFromNotes(memory?.notes, ai, memory?.learned?.forgotAsks);
  if (!asks.length) return L;
  return { ...(L ?? { sides: {}, families: {}, templates: [], edits: [] }), asks };
}

/** Record a composed set (keeps the last 50). */
export function rememberSet(memory: AgentMemory, p: Playlist, liked?: boolean): AgentMemory {
  // the same night recorded again keeps its rating (rateNight is the one that changes or clears it)
  liked ??= memory.sets.find((s) => s.id === p.id)?.liked;
  const entry = {
    at: new Date().toISOString(),
    id: p.id,
    name: p.name,
    hours: p.options.hours,
    eras: p.options.eras,
    score: p.score.total,
    context: p.options.context,
    liked,
    tandas: p.tandas.map((t) => `${t.orchestraId}|${t.singer ?? ""}|${t.rhythm}`),
    titles: p.tandas.flatMap((t) => t.songs.map((s) => normTitle(s.title))),
    sideSets: p.tandas.map((t) => sideSetKey(t.songs.map((s) => s.id))),
  };
  return {
    ...memory,
    sets: [entry, ...memory.sets.filter((s) => s.id !== p.id)].slice(0, 50),
    updatedAt: entry.at,
  };
}

/**
 * Thumbs up (true), down (false) or neither (undefined) on a night: the set's entry keeps its place and time (so the
 * variety memory of the next nights does not move), and with learning on the rating feeds the learned preferences
 * (likes.ts); with learning off the rating is recorded only, and any earlier contribution of the night is taken back.
 */
export function rateNight(
  memory: AgentMemory,
  p: Playlist,
  liked: boolean | undefined,
  opts: { learn?: boolean; at?: string } = {},
): AgentMemory {
  const at = opts.at ?? new Date().toISOString();
  const has = memory.sets.some((s) => s.id === p.id);
  const base = has ? memory : rememberSet(memory, p);
  const sets = base.sets.map((s) => {
    if (s.id !== p.id) return s;
    const { liked: _l, ...rest } = s;
    return liked === undefined ? rest : { ...rest, liked };
  });
  const learned =
    opts.learn !== false && liked !== undefined
      ? learnFromLike(memory.learned, p, liked, at)
      : forgetLike(memory.learned, p.id);
  const out: AgentMemory = { ...memory, sets, updatedAt: at };
  if (learned) out.learned = learned;
  return out;
}

export function rememberFeedback(
  memory: AgentMemory,
  playlistId: string,
  feedback: string[],
  instruction?: string,
): AgentMemory {
  const at = new Date().toISOString();
  // 2026-12 (signals.ts): repeated feedback is read at compose time (chipLevels: gradual from the first repeat,
  // fading), so nothing is written to the preferences here — a one-off chip counts for tonight only
  return {
    ...memory,
    feedbackHistory: [{ at, playlistId, feedback, instruction }, ...memory.feedbackHistory].slice(0, 100),
    updatedAt: at,
  };
}

export function addNote(memory: AgentMemory, text: string, source: "dj" | "assistant" = "dj"): AgentMemory {
  const at = new Date().toISOString();
  return { ...memory, notes: [{ at, text, source }, ...memory.notes].slice(0, 200), updatedAt: at };
}

/** Compact text for AI prompts: what this DJ has done and asked for before. */
export function summarizeMemory(memory?: AgentMemory | null, max = 1200): string {
  if (!memory) return "No memory yet.";
  const L: string[] = [];
  if (memory.notes.length)
    L.push(
      `Notes: ${memory.notes
        .slice(0, 8)
        .map((n) => `${n.source === "dj" ? "DJ" : "assistant"}: ${n.text}`)
        .join(" | ")}`,
    );
  if (memory.sets.length)
    L.push(
      `Recent sets: ${memory.sets
        .slice(0, 6)
        .map(
          (s) =>
            `${s.name} (${s.hours} h, score ${s.score}${s.liked === true ? ", liked" : s.liked === false ? ", disliked" : ""}${s.context?.event ? `, ${s.context.event}` : ""})`,
        )
        .join("; ")}`,
    );
  if (memory.feedbackHistory.length)
    L.push(
      `Past feedback: ${memory.feedbackHistory
        .slice(0, 8)
        .map((f) => [...f.feedback, f.instruction].filter(Boolean).join(", "))
        .join(" / ")}`,
    );
  // 2026-12 (taste.test.ts): the families the DJ's edits, rated nights and praise lean to and away from (names only)
  const LP = memory.learned;
  if (LP) {
    const fam = new Map<string, number>();
    const add = (k: string, w: number) => fam.set(k, (fam.get(k) ?? 0) + w);
    for (const [k, w] of Object.entries(LP.families ?? {})) add(k, w);
    for (const n of Object.values(LP.likes ?? {}))
      for (const [k, w] of Object.entries(n.families ?? {})) add(k.slice(0, k.lastIndexOf("|")), w);
    for (const pr of praiseList(LP)) add(pr.family, 1);
    const say = (k: string) => {
      const [o, singer, rhythm] = k.split("|");
      return `${o}${singer ? ` with ${singer}` : " instrumental"} ${rhythm ?? ""}`.trim();
    };
    const rows = [...fam.entries()].sort((a, b) => b[1] - a[1]);
    const likes = rows.filter(([, w]) => w > 0.05).slice(0, 6);
    const avoids = rows
      .filter(([, w]) => w < -0.05)
      .slice(-4)
      .reverse();
    if (likes.length) L.push(`Likes: ${likes.map(([k]) => say(k)).join("; ")}`);
    if (avoids.length) L.push(`Avoids: ${avoids.map(([k]) => say(k)).join("; ")}`);
    const praised = praiseList(LP).length;
    if (praised) L.push(`Praised ${praised} tanda${praised === 1 ? "" : "s"} in past nights`);
  }
  const p = memory.preferences;
  const keys = Object.keys(p).filter((k) => k !== "rules" && k !== "context");
  if (keys.length)
    L.push(
      `Learned preferences: ${keys.map((k) => `${k}=${JSON.stringify((p as Record<string, unknown>)[k])}`).join(", ")}`,
    );
  const out = L.join("\n");
  return out.length > max ? `${out.slice(0, max)}…` : out || "No memory yet.";
}

/** Families and titles from the last `n` sets, so the next night is not the same night. */
export function recentFromMemory(
  memory?: AgentMemory | null,
  n = 3,
): { tandaKeys: string[]; titles: string[]; sideSets?: string[] } | undefined {
  const sets = (memory?.sets ?? []).slice(0, n);
  const tandaKeys = [...new Set(sets.flatMap((s) => s.tandas ?? []))];
  const titles = [...new Set(sets.flatMap((s) => s.titles ?? []))];
  const sideSets = [...new Set(sets.flatMap((s) => s.sideSets ?? []))];
  return tandaKeys.length || titles.length
    ? { tandaKeys, titles, ...(sideSets.length ? { sideSets } : {}) }
    : undefined;
}

/**
 * 2026-12 — the engine's own reasoning per tanda (Tanda.reason: slot, style, energy for target, heatmap, the DJ's
 * taste), compact for an AI prompt so the model judges the night from the factors that built it.
 */
export function explainNight(p: { tandas: Array<{ reason?: string }> }, max = 2500): string {
  const out = p.tandas
    .map((t, i) => (t.reason ? `${String(i + 1).padStart(2, "0")}. ${t.reason}` : null))
    .filter(Boolean)
    .join("\n");
  return out.length > max ? `${out.slice(0, max)}…` : out || "No engine notes.";
}
