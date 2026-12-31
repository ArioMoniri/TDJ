import { type AgentMemory, isDjSkip, learnFromSkip, type Song } from "@tdj/core";

/**
 * 2026-12 — skips teach (core signals.ts): the Booth hands over what it saw when the DJ pressed Skip (read-only,
 * after the skip is on its way, so playback timing never waits on it); a side skipped before 40 % of its length, not
 * a cortina, not in a rehearsal and not after a load error, weighs a little less next time. Kept on this device only:
 * the server copy of the memory never carries the skips (memory.ts deviceOnly).
 */
export interface SkipSeen {
  kind: string;
  elapsed: number;
  length: number;
  rehearsal?: boolean;
  error?: boolean;
  song?: Pick<Song, "id" | "orchestraId" | "singer" | "rhythm"> | null;
  learn: boolean;
  at?: string;
}

/** the memory with this skip learned, or null when it does not count */
export function skipUpdate(x: SkipSeen): ((m: AgentMemory) => AgentMemory) | null {
  if (!x.learn || !x.song?.id || !x.song.orchestraId || !isDjSkip(x)) return null;
  const song = x.song;
  const at = x.at ?? new Date().toISOString();
  return (m) => ({ ...m, learned: learnFromSkip(m.learned, song, at), updatedAt: at });
}

/** the memory as it may leave this device: without the skips */
export function deviceOnly(m: AgentMemory): AgentMemory {
  if (!m.learned?.skips) return m;
  const { skips: _s, ...learned } = m.learned;
  return { ...m, learned };
}

/** a memory loaded from the server, with this device's skips put back */
export function withDeviceSkips(m: AgentMemory, local: AgentMemory | null | undefined): AgentMemory {
  const skips = local?.learned?.skips;
  if (!skips || !Object.keys(skips).length) return m;
  return {
    ...m,
    learned: { ...(m.learned ?? { sides: {}, families: {}, templates: [], edits: [] }), skips },
  };
}
