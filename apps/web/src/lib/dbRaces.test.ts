import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AgentMemory, AppOverrides } from "./types";

/**
 * 2026-12 (function check) — a learning switch could show the wrong state:
 *   1. after a quick reload: the change was written 250 ms later, and a reload inside that window started the write
 *      while the page was going away, where an IndexedDB write is not guaranteed to finish;
 *   2. after an early tap: a change made before the DJ's database had loaded was replaced by the loaded copy (and its
 *      own save had written "empty + the tap" over the stored database).
 * Here the real store (lib/store.ts → lib/overrides.ts, lib/memory.ts) runs over a fake IndexedDB, localStorage and
 * window; a "reload" is a fresh module graph over the same storage.
 */
const idb = new Map<string, unknown>();
/** the page is going away: a write started now never lands */
let dying = false;
/** a slow database: `get` waits for this */
let gate: Promise<void> | null = null;
vi.mock("idb-keyval", () => ({
  get: async (k: string) => {
    if (gate) await gate;
    return structuredClone(idb.get(k));
  },
  set: (k: string, v: unknown) => {
    if (dying) return new Promise<void>(() => {});
    idb.set(k, structuredClone(v));
    return Promise.resolve();
  },
  del: async (k: string) => void idb.delete(k),
  keys: async () => [...idb.keys()],
  getMany: async (ks: string[]) => ks.map((k) => structuredClone(idb.get(k))),
  setMany: async (es: Array<[string, unknown]>) => {
    if (!dying) for (const [k, v] of es) idb.set(k, structuredClone(v));
  },
  delMany: async (ks: string[]) => {
    for (const k of ks) idb.delete(k);
  },
}));

const ls = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => ls.get(k) ?? null,
  setItem: (k: string, v: string) => void ls.set(k, String(v)),
  removeItem: (k: string) => void ls.delete(k),
  clear: () => ls.clear(),
  key: (i: number) => [...ls.keys()][i] ?? null,
  get length() {
    return ls.size;
  },
};
// no server database on this deployment: the browser keeps it (IndexedDB)
g.fetch = async () => new Response("{}", { status: 404 });

const MEMORY = "tdj-memory";
const OVERRIDES = "tdj-overrides-v1";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** a page load: fresh modules and a fresh window over the same storage */
async function load() {
  vi.resetModules();
  dying = false;
  const w = new EventTarget();
  g.window = w;
  const { useStore } = await import("./store");
  return { store: useStore, leave: () => w.dispatchEvent(new Event("pagehide")) };
}
/** the page goes away now: writes that have not landed never will */
function reload(page: { leave: () => void }) {
  dying = true;
  page.leave();
}

const floorOff = (m: AgentMemory): AgentMemory => ({
  ...m,
  learned: { ...m.learned, floor: { off: true } } as never,
});
const isFloorOff = (m: AgentMemory) =>
  (m.learned as { floor?: { off?: boolean } } | undefined)?.floor?.off === true;
const ruleOn = (o: AppOverrides): AppOverrides => ({
  ...o,
  guide: { ...o.guide, house: "no vals before ten" } as never,
});

beforeEach(() => {
  idb.clear();
  ls.clear();
  gate = null;
  // what the DJ already had: a note the agents remember, a song edit
  idb.set(MEMORY, { notes: [{ text: "kept" }], feedbackHistory: [], sets: [], preferences: {} });
  idb.set(OVERRIDES, { songs: { s1: { year: 1941 } } });
});

describe("a learning switch keeps its state", () => {
  it("across a reload right after the tap (the write is still pending)", async () => {
    const a = await load();
    await a.store.getState().bootOverrides();
    a.store.getState().updateMemory(floorOff);
    a.store.getState().updateOverrides(ruleOn);
    reload(a);

    const b = await load();
    await b.store.getState().bootOverrides();
    const s = b.store.getState();
    expect(isFloorOff(s.memory)).toBe(true);
    expect(s.memory.notes).toEqual([{ text: "kept" }]);
    expect((s.overrides.guide as Record<string, string>).house).toBe("no vals before ten");
    expect(s.overrides.songs).toEqual({ s1: { year: 1941 } });
    // written through, and the journal is gone: a later load needs nothing from it
    expect(isFloorOff(idb.get(MEMORY) as AgentMemory)).toBe(true);
    expect((idb.get(OVERRIDES) as AppOverrides).guide).toEqual({ house: "no vals before ten" });
    expect([...ls.keys()].filter((k) => k.endsWith("-pending"))).toEqual([]);
    const c = await load();
    await c.store.getState().bootOverrides();
    expect(isFloorOff(c.store.getState().memory)).toBe(true);
  });

  it("a write that did land leaves no journal behind, and switching back is kept too", async () => {
    const a = await load();
    await a.store.getState().bootOverrides();
    a.store.getState().updateMemory(floorOff);
    await wait(320);
    expect(isFloorOff(idb.get(MEMORY) as AgentMemory)).toBe(true);
    a.store.getState().updateMemory((m) => ({ ...m, learned: { ...m.learned, floor: {} } as never }));
    reload(a);
    const b = await load();
    await b.store.getState().bootOverrides();
    expect(isFloorOff(b.store.getState().memory)).toBe(false);
    expect(isFloorOff(idb.get(MEMORY) as AgentMemory)).toBe(false);
  });

  it("when it is tapped before the database has loaded: the loaded copy is merged, not put in its place", async () => {
    let open = () => {};
    gate = new Promise<void>((r) => {
      open = r;
    });
    const a = await load();
    const boot = a.store.getState().bootOverrides();
    // a second caller (two components boot): still one load
    const again = a.store.getState().bootOverrides();
    a.store.getState().updateMemory(floorOff);
    a.store.getState().updateOverrides(ruleOn);
    expect(isFloorOff(a.store.getState().memory)).toBe(true);
    // nothing is written before the database answered: "empty + the tap" must never replace what is stored
    await wait(320);
    expect(idb.get(MEMORY)).toEqual({
      notes: [{ text: "kept" }],
      feedbackHistory: [],
      sets: [],
      preferences: {},
    });
    expect(idb.get(OVERRIDES)).toEqual({ songs: { s1: { year: 1941 } } });

    open();
    gate = null;
    await Promise.all([boot, again]);
    const s = a.store.getState();
    expect(isFloorOff(s.memory)).toBe(true);
    expect(s.memory.notes).toEqual([{ text: "kept" }]);
    expect((s.overrides.guide as Record<string, string>).house).toBe("no vals before ten");
    expect(s.overrides.songs).toEqual({ s1: { year: 1941 } });

    await wait(320);
    const stored = idb.get(MEMORY) as AgentMemory;
    expect(isFloorOff(stored)).toBe(true);
    expect(stored.notes).toEqual([{ text: "kept" }]);
    expect((idb.get(OVERRIDES) as AppOverrides).songs).toEqual({ s1: { year: 1941 } });

    const b = await load();
    await b.store.getState().bootOverrides();
    expect(isFloorOff(b.store.getState().memory)).toBe(true);
    expect(b.store.getState().memory.notes).toEqual([{ text: "kept" }]);
  });
});
