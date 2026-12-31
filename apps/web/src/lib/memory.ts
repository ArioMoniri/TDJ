"use client";
import { emptyMemory, likedShapeDefaults, normalizeFavourites } from "@tdj/core";
import { del, get, set } from "idb-keyval";
import { t } from "@/lib/i18n";
import type { StorageMode } from "./overrides";
import { clearJournal, newest, pendingWriter, readJournal } from "./pendingWrite";
import { deviceOnly } from "./skips";
import type { AgentMemory } from "./types";

const KEY = "tdj-memory";

/** Shape-check a stored memory object; anything odd falls back to an empty memory. */
export function normalizeMemory(m: unknown): AgentMemory {
  const e = emptyMemory();
  if (!m || typeof m !== "object") return e;
  const o = m as Partial<AgentMemory>;
  return {
    notes: Array.isArray(o.notes) ? o.notes.filter((n) => n && typeof n.text === "string") : e.notes,
    feedbackHistory: Array.isArray(o.feedbackHistory) ? o.feedbackHistory : e.feedbackHistory,
    sets: Array.isArray(o.sets) ? o.sets : e.sets,
    preferences: o.preferences && typeof o.preferences === "object" ? o.preferences : e.preferences,
    // round 21: what the DJ's edits taught (swaps, pins, hand-made tandas)
    ...(o.learned && typeof o.learned === "object" ? { learned: o.learned } : {}),
    // the DJ's overrides of the featured night's store (off, reweighted, deleted rules)
    ...(o.repoLearned && typeof o.repoLearned === "object" ? { repoLearned: o.repoLearned } : {}),
    // 2026-11: dancer favourites (floor reactions, room hearts, the nights played)
    ...(() => {
      const f = normalizeFavourites(o.favourites);
      return f ? { favourites: f } : {};
    })(),
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : undefined,
  };
}

export const MEMORY_JOURNAL = "tdj-memory-pending";

async function writeMemory(m: AgentMemory, mode: StorageMode): Promise<void> {
  try {
    await set(KEY, m);
  } catch {}
  if (mode === "server") {
    // 2026-12: the skips stay on this device (lib/skips.ts)
    const body = JSON.stringify({ memory: deviceOnly(m) });
    await fetch("/api/db", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
      // (a keepalive request over 64 KB is refused outright: a larger memory goes as a plain request)
      keepalive: body.length < 60_000,
    }).catch(() => {});
  }
}

/**
 * The copy to start from: what was loaded, or what the page held when it last left with a write still pending
 * (lib/pendingWrite.ts), which is then written through.
 */
export async function recoverMemory(loaded: AgentMemory, mode: StorageMode): Promise<AgentMemory> {
  const j = readJournal<{ m: AgentMemory }>(MEMORY_JOURNAL);
  const r = newest({ m: loaded }, loaded.updatedAt, j);
  if (!r.recovered) {
    if (j) clearJournal(MEMORY_JOURNAL, j.at);
    return loaded;
  }
  const m = normalizeMemory(r.value.m);
  await writeMemory(m, mode);
  clearJournal(MEMORY_JOURNAL, j?.at);
  return m;
}

export async function loadMemoryLocal(): Promise<AgentMemory> {
  try {
    return normalizeMemory(await get(KEY));
  } catch {
    return emptyMemory();
  }
}

const writer = pendingWriter<{ m: AgentMemory; mode: StorageMode }>({
  journalKey: MEMORY_JOURNAL,
  write: ({ m, mode }) => writeMemory(m, mode),
});

/**
 * Persist (debounced; leaving the page journals what is pending, lib/pendingWrite.ts): IndexedDB always, plus the
 * server when enabled.
 */
export function saveMemory(m: AgentMemory, mode: StorageMode) {
  writer.save({ m, mode });
}

export async function clearMemoryStore(mode: StorageMode) {
  writer.cancel();
  try {
    await del(KEY);
  } catch {}
  if (mode === "server")
    await fetch("/api/db", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ memory: emptyMemory() }),
    }).catch(() => {});
}

/** Human line for the "Using what you taught me" footer: learned preferences in plain words. */
export function describePreferences(m: AgentMemory | null | undefined): string[] {
  const p = m?.preferences;
  if (!p) return [];
  const out: string[] = [];
  if (p.floorMood === "energetic") out.push(t("memory.energetic_floor"));
  if (p.floorMood === "romantic") out.push(t("memory.romantic_floor"));
  if (p.floorMood === "traditional") out.push(t("memory.traditional_floor"));
  if (p.pattern === "custom" && p.customPattern)
    out.push(t("memory.cycle", { customPattern: p.customPattern }));
  if (p.cortinaLengthSec && p.cortinaLengthSec <= 30) out.push(t("memory.shorter_cortinas"));
  else if (p.cortinaLengthSec && p.cortinaLengthSec >= 60) out.push(t("memory.longer_cortinas"));
  if (p.arc) out.push(t("memory.arc", { p1: p.arc.replace(/-/g, " ") }));
  if (p.tandaShape) out.push(t("memory.tandas", { p1: p.tandaShape.replace(/-/g, " ") }));
  if (p.excludeOrchestras?.length)
    out.push(t("memory.orchestras_left_out", { length: p.excludeOrchestras.length }));
  if (p.eras?.length) out.push(t("memory.era", { p1: p.eras[0] }));
  // thumbs up on two or more nights of the same shape (likes.ts)
  const s = likedShapeDefaults(m?.learned);
  const parts = [
    s.hours ? `${s.hours} h` : null,
    s.eras?.join(", "),
    (s.arcShape ?? s.arc)?.replace(/-/g, " "),
    s.cortinaCultures?.join(", "),
  ].filter(Boolean);
  if (parts.length) out.push(t("memory.liked_shape", { list: parts.join(" · ") }));
  return out;
}
