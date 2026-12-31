"use client";
import { del, get, set } from "idb-keyval";
import { t } from "@/lib/i18n";
import { APP } from "./app/target";
import { loadMemoryLocal, normalizeMemory, recoverMemory } from "./memory";
import { clearJournal, newest, pendingWriter, readJournal } from "./pendingWrite";
import { withDeviceSkips } from "./skips";
import type { AgentMemory, AppOverrides, HistorySnapshot } from "./types";

const KEY = "tdj-overrides-v1";
export type StorageMode = "browser" | "server";

/** How many individual changes the user's database carries (shown in the Database header). */
export function countChanges(o: AppOverrides | null | undefined): number {
  if (!o) return 0;
  let n = 0;
  // singerId / vocal / era follow a singer or year edit: derived, not separate changes
  const derived = new Set(["singerId", "vocal", "era"]);
  for (const p of Object.values(o.songs ?? {})) n += Object.keys(p).filter((k) => !derived.has(k)).length;
  for (const p of Object.values(o.profiles ?? {})) n += Object.keys(p).length;
  n += Object.keys(o.cortinas ?? {}).length;
  const { trackEnergy, notBefore, ...rules } = o.rules ?? {};
  n +=
    Object.keys(rules).length + Object.keys(trackEnergy ?? {}).length + Object.keys(notBefore ?? {}).length;
  n += o.addedSongs?.length ?? 0;
  for (const f of Object.values(o.contextFactors ?? {}))
    for (const op of Object.values(f)) n += Object.keys(op).length;
  n += Object.values(o.guide ?? {}).filter((v) => typeof v === "string" && v.trim()).length;
  if (o.connectors?.webhookUrl) n += 1;
  // round 22: the DJ's era grades (one change per cell); fetched data (`scraped`) is not an edit
  for (const m of Object.values(o.heatmap ?? {}))
    n += Object.keys(m.instrumental ?? {}).length + Object.keys(m.vocal ?? {}).length;
  return n;
}
export function isEmptyOverrides(o: AppOverrides | null | undefined): boolean {
  return countChanges(o) === 0;
}

/** Detect server storage mode once per page load (404 = browser mode). */
let modeP: Promise<StorageMode> | null = null;
export function storageMode(): Promise<StorageMode> {
  // apps: the on-device database (lib/app/store.ts) answers /api/db like a server row, always
  if (APP) return Promise.resolve("server");
  if (!modeP)
    modeP = fetch("/api/db", { method: "GET" })
      .then(async (r) => {
        if (!r.ok) return "browser" as const;
        const j = (await r.json().catch(() => ({}))) as { enabled?: boolean; mode?: string };
        return j.enabled === true || j.mode === "server" ? ("server" as const) : ("browser" as const);
      })
      .catch(() => "browser" as const);
  return modeP;
}

export const OVERRIDES_JOURNAL = "tdj-overrides-pending";

async function writeOverrides(value: AppOverrides, mode: StorageMode): Promise<void> {
  try {
    await set(KEY, value);
  } catch {}
  if (mode === "server") {
    const { connectors: _c, ...server } = value;
    const body = JSON.stringify({ overrides: server });
    await fetch("/api/db", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body,
      // (a keepalive request over 64 KB is refused outright: a larger database goes as a plain request)
      keepalive: body.length < 60_000,
    }).catch(() => {});
  }
}

interface Loaded {
  overrides: AppOverrides;
  memory: AgentMemory;
  mode: StorageMode;
  /** server mode only: the bounded history kept in the row */
  history?: HistorySnapshot[];
}

async function loadStored(mode: StorageMode): Promise<Loaded> {
  if (mode === "server") {
    try {
      const r = await fetch("/api/db");
      const j = await r.json();
      if (r.ok && j.overrides) {
        // connector URLs never reach the server: they live in this browser only
        let connectors: AppOverrides["connectors"];
        try {
          connectors = (await get<AppOverrides>(KEY))?.connectors;
        } catch {}
        return {
          overrides: connectors ? { ...j.overrides, connectors } : j.overrides,
          // 2026-12: the skips live on this device only (lib/skips.ts): put this device's back
          memory: withDeviceSkips(normalizeMemory(j.memory), await loadMemoryLocal().catch(() => null)),
          mode,
          history: Array.isArray(j.history) ? j.history : [],
        };
      }
    } catch {}
  }
  const memory = await loadMemoryLocal();
  try {
    const v = await get<AppOverrides>(KEY);
    return { overrides: v ?? {}, memory, mode };
  } catch {
    return { overrides: {}, memory, mode };
  }
}

/**
 * The user's database: overrides plus what the agents remember. Server when enabled, else IndexedDB. A change the
 * page was still writing when it last left (a quick reload) comes back from its journal (lib/pendingWrite.ts) and is
 * written through, so what the DJ last saw is what loads.
 */
export async function loadOverrides(): Promise<Loaded> {
  const mode = await storageMode();
  const loaded = await loadStored(mode);
  const j = readJournal<{ o: AppOverrides }>(OVERRIDES_JOURNAL);
  const r = newest({ o: loaded.overrides }, loaded.overrides.updatedAt, j);
  let overrides = loaded.overrides;
  if (r.recovered && r.value.o && typeof r.value.o === "object") {
    overrides = r.value.o;
    await writeOverrides(overrides, mode);
  }
  if (j) clearJournal(OVERRIDES_JOURNAL, j.at);
  return { ...loaded, overrides, memory: await recoverMemory(loaded.memory, mode) };
}

const writer = pendingWriter<{ o: AppOverrides; mode: StorageMode }>({
  journalKey: OVERRIDES_JOURNAL,
  write: ({ o, mode }) => writeOverrides(o, mode),
});

/**
 * Persist (debounced; leaving the page journals what is pending, lib/pendingWrite.ts): IndexedDB always, plus the
 * server when enabled.
 */
export function saveOverrides(o: AppOverrides, mode: StorageMode) {
  writer.save({ o: { ...o, updatedAt: new Date().toISOString() }, mode });
}

export async function clearOverrides(mode: StorageMode) {
  writer.cancel();
  try {
    await del(KEY);
  } catch {}
  if (mode === "server")
    await fetch("/api/db", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ overrides: {} }),
    }).catch(() => {});
}

/** Accept a previously exported JSON file (either the overrides object or { overrides }). */
export function parseImport(text: string): AppOverrides {
  const j = JSON.parse(text);
  const o =
    j && typeof j === "object" && "overrides" in j && typeof j.overrides === "object" ? j.overrides : j;
  if (!o || typeof o !== "object" || Array.isArray(o))
    throw new Error(t("overrides.not_a_t_dj_database_file"));
  const out: AppOverrides = {};
  for (const k of [
    "songs",
    "profiles",
    "cortinas",
    "rules",
    "contextFactors",
    "guide",
    "connectors",
  ] as const)
    if (o[k] && typeof o[k] === "object") (out as Record<string, unknown>)[k] = o[k];
  if (Array.isArray(o.addedSongs)) out.addedSongs = o.addedSongs;
  return out;
}
