import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Playlist } from "@tdj/core";
import { beforeEach, describe, expect, it } from "vitest";

// (vitest runs in node: a Map stands in for the browser's localStorage)
const mem = new Map<string, string>();
(
  globalThis as unknown as { localStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> }
).localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
};

const {
  createSyncer,
  rememberExport,
  recordOf,
  setSyncEnabled,
  signatureOf,
  statusOf,
  SYNC_DELAY_MS,
  BURST_RETRY_MS,
  RETRY_BASE_MS,
  RETRY_CAP_MS,
  RETRY_HOLD_MS,
  MAX_RETRIES,
  retryDelayMs,
  classifyFailure,
  syncRows,
} = await import("./playlistSync");
type Syncer = ReturnType<typeof createSyncer>;

/** a fake clock: timers run when the test moves time on */
function clock() {
  let now = 0;
  let seq = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => now,
    setTimer: (fn: () => void, ms: number) => {
      const id = ++seq;
      timers.set(id, { at: now + ms, fn });
      return id;
    },
    clearTimer: (h: unknown) => void timers.delete(h as number),
    async advance(ms: number) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at))
        if (t.at <= now) {
          timers.delete(id);
          t.fn();
          await new Promise((r) => setTimeout(r, 0));
          await new Promise((r) => setTimeout(r, 0));
        }
    },
  };
}

let night: Playlist;
beforeEach(() => {
  mem.clear();
  night = JSON.parse(
    readFileSync(join(__dirname, "../../public/featured/golden-double-peak.json"), "utf8"),
  ) as Playlist;
});

const swapFirstTwo = (p: Playlist): Playlist => {
  const t = [...p.tandas];
  [t[0], t[1]] = [t[1]!, t[0]!];
  return { ...p, tandas: t };
};

describe("exported playlists follow the night (lib/playlistSync.ts)", () => {
  it("an export is remembered per night and turns the sync on", () => {
    rememberExport(night, {
      service: "spotify",
      id: "pl1",
      url: "https://open.spotify.com/playlist/pl1",
      includeCortinas: true,
    });
    const r = recordOf(night.id)!;
    expect(r.enabled).toBe(true);
    expect(r.targets).toHaveLength(1);
    expect(r.targets[0]!.signature).toBe(signatureOf(night, true));
    expect(statusOf(night.id, "spotify").state).toBe("ok");
  });

  it("edits are debounced: one write 5 s after the last change, with the change count; undo syncs too", async () => {
    const c = clock();
    const writes: Array<{ service: string; rows: number }> = [];
    const s: Syncer = createSyncer({
      ...c,
      write: async (service, p, t) => {
        writes.push({ service, rows: syncRows(p, t.includeCortinas).length });
        return { ok: true };
      },
    });
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
    rememberExport(night, { service: "youtube", id: "yt1", url: "u", includeCortinas: false });
    const a = swapFirstTwo(night);
    s.noteChange(a);
    await c.advance(2000);
    const b = { ...a, tandas: a.tandas.map((t, i) => (i === 2 ? { ...t, bypass: true } : t)) };
    s.noteChange(b);
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "pending", changes: 2 });
    await c.advance(SYNC_DELAY_MS - 1);
    expect(writes).toHaveLength(0);
    await c.advance(1);
    expect(writes.map((w) => w.service)).toEqual(["spotify", "youtube"]);
    // Skip tonight leaves the tanda out of the synced playlists
    expect(writes[0]!.rows).toBe(syncRows(night, true).length - (night.tandas[2]!.songs.length + 1));
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "ok", changes: 2 });
    // undo: the night as it was is a change again
    s.noteChange(night);
    await c.advance(SYNC_DELAY_MS);
    expect(writes).toHaveLength(4);
    expect(recordOf(night.id)!.targets[0]!.signature).toBe(signatureOf(night, true));
  });

  it("a change that leaves the rows as they were (a lock) writes nothing", async () => {
    const c = clock();
    let n = 0;
    const s = createSyncer({
      ...c,
      write: async () => {
        n += 1;
        return { ok: true };
      },
    });
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
    s.noteChange({ ...night, tandas: night.tandas.map((t) => ({ ...t, locked: true })) });
    await c.advance(SYNC_DELAY_MS);
    expect(n).toBe(0);
  });

  it("never during a Spotify Connect play request burst: it waits and then writes", async () => {
    const c = clock();
    let busy = true;
    let n = 0;
    const s = createSyncer({
      ...c,
      busy: () => busy,
      write: async () => {
        n += 1;
        return { ok: true };
      },
    });
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    expect(n).toBe(0);
    await c.advance(BURST_RETRY_MS);
    expect(n).toBe(0);
    busy = false;
    await c.advance(BURST_RETRY_MS);
    expect(n).toBe(1);
  });

  it("an error is shown with Retry; Retry writes again; the switch off stops the sync", async () => {
    const c = clock();
    let fail = true;
    let n = 0;
    const s = createSyncer({
      ...c,
      write: async () => {
        n++;
        return fail ? { ok: false, error: "Spotify answered 502" } : { ok: true };
      },
    });
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
    const a = swapFirstTwo(night);
    s.noteChange(a);
    await c.advance(SYNC_DELAY_MS);
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "error", error: "Spotify answered 502" });
    fail = false;
    await s.flush(a);
    expect(statusOf(night.id, "spotify").state).toBe("ok");
    expect(n).toBe(2);
    setSyncEnabled(night.id, false);
    s.noteChange(night);
    await c.advance(SYNC_DELAY_MS);
    expect(n).toBe(2);
  });

  it("the cover follows: a new cover key is a change for Spotify even when the rows stay", async () => {
    const c = clock();
    const covers: string[] = [];
    const key = (p: Playlist) => p.name;
    const s = createSyncer({
      ...c,
      coverKey: key,
      write: async (_s, p) => {
        covers.push(key(p));
        return { ok: true, cover: "added", coverKey: key(p) };
      },
    });
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    expect(covers).toEqual([night.name]);
    s.noteChange({ ...swapFirstTwo(night), name: "Renamed" });
    await c.advance(SYNC_DELAY_MS);
    expect(covers).toEqual([night.name, "Renamed"]);
    expect(statusOf(night.id, "spotify").cover).toBe("added");
  });
});

describe("2026-12: a failed sync is tried again by itself when the failure can pass", () => {
  const exported = () =>
    rememberExport(night, { service: "spotify", id: "pl1", url: "u", includeCortinas: true });
  /** a syncer whose writes answer `answers[n]` (the last one from then on); jitter fixed at 1× */
  function syncer(
    c: ReturnType<typeof clock>,
    answers: Array<Awaited<ReturnType<Parameters<typeof createSyncer>[0]["write"]>> | Error>,
    extra: Partial<Parameters<typeof createSyncer>[0]> = {},
  ) {
    const at: number[] = [];
    const s = createSyncer({
      ...c,
      random: () => 0.5,
      write: async () => {
        const a = answers[Math.min(at.length, answers.length - 1)]!;
        at.push(c.now());
        if (a instanceof Error) throw a;
        return a;
      },
      ...extra,
    });
    return { s, at };
  }
  const FAIL = { ok: false, error: "Spotify answered 502", transient: true } as const;

  it("the wait doubles, with jitter between half and one and a half of it, up to the cap", () => {
    expect(retryDelayMs(1, () => 0.5)).toBe(RETRY_BASE_MS);
    expect(retryDelayMs(2, () => 0.5)).toBe(RETRY_BASE_MS * 2);
    expect(retryDelayMs(3, () => 0.5)).toBe(RETRY_BASE_MS * 4);
    expect(retryDelayMs(1, () => 0)).toBe(RETRY_BASE_MS * 0.5);
    expect(retryDelayMs(1, () => 0.999)).toBeLessThan(RETRY_BASE_MS * 1.5);
    expect(retryDelayMs(30, () => 0.5)).toBe(RETRY_CAP_MS);
    // Spotify's Retry-After is the least it waits
    expect(retryDelayMs(1, () => 0.5, 600)).toBe(600_000);
    expect(retryDelayMs(3, () => 0.5, 1)).toBe(RETRY_BASE_MS * 4);
  });

  it("what can pass and what cannot", () => {
    expect(classifyFailure(new TypeError("Failed to fetch"))).toEqual({ transient: true });
    expect(classifyFailure(Object.assign(new Error("x"), { status: 503 }))).toEqual({ transient: true });
    expect(classifyFailure(Object.assign(new Error("x"), { status: 502 }))).toEqual({ transient: true });
    expect(classifyFailure(Object.assign(new Error("x"), { status: 408 }))).toEqual({ transient: true });
    expect(classifyFailure(Object.assign(new Error("x"), { status: 429 }))).toEqual({ transient: true });
    expect(classifyFailure(Object.assign(new Error("x"), { status: 429, retryAfter: 30 }))).toEqual({
      transient: true,
      retryAfterSec: 30,
    });
    expect(classifyFailure(Object.assign(new Error("x"), { name: "AbortError" }))).toEqual({
      transient: true,
    });
    for (const status of [400, 401, 403, 404])
      expect(classifyFailure(Object.assign(new Error("x"), { status }))).toEqual({ transient: false });
    expect(classifyFailure(new Error("rows not in place"))).toEqual({ transient: false });
    expect(classifyFailure("nope")).toEqual({ transient: false });
  });

  it("a passing failure is retried after the wait, then after twice the wait, and the playlist ends in step", async () => {
    const c = clock();
    const { s, at } = syncer(c, [FAIL, FAIL, { ok: true }]);
    exported();
    const a = swapFirstTwo(night);
    s.noteChange(a);
    await c.advance(SYNC_DELAY_MS);
    const st = statusOf(night.id, "spotify");
    expect(st).toMatchObject({ state: "error", error: "Spotify answered 502" });
    // the DJ is told it will be tried again, and when
    expect(Date.parse(st.retryAt!)).toBe(SYNC_DELAY_MS + RETRY_BASE_MS);
    await c.advance(RETRY_BASE_MS - 1);
    expect(at).toHaveLength(1);
    await c.advance(1);
    expect(at).toHaveLength(2);
    await c.advance(RETRY_BASE_MS * 2 - 1);
    expect(at).toHaveLength(2);
    await c.advance(1);
    expect(at).toHaveLength(3);
    expect(statusOf(night.id, "spotify")).toMatchObject({
      state: "ok",
      error: undefined,
      retryAt: undefined,
    });
    expect(recordOf(night.id)!.targets[0]!.signature).toBe(signatureOf(a, true));
    // nothing is left armed
    await c.advance(RETRY_CAP_MS * 4);
    expect(at).toHaveLength(3);
  });

  it("a thrown network error is retried; a failure that cannot pass waits for the DJ's Retry", async () => {
    const c = clock();
    const net = syncer(c, [new TypeError("Failed to fetch"), { ok: true }]);
    exported();
    net.s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    await c.advance(RETRY_BASE_MS);
    expect(net.at).toHaveLength(2);
    expect(statusOf(night.id, "spotify").state).toBe("ok");

    mem.clear();
    const c2 = clock();
    const perm = syncer(c2, [{ ok: false, error: "connect Spotify again in Settings" }, { ok: true }]);
    exported();
    const a = swapFirstTwo(night);
    perm.s.noteChange(a);
    await c2.advance(SYNC_DELAY_MS);
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "error", retryAt: undefined });
    await c2.advance(RETRY_CAP_MS * 10);
    expect(perm.at).toHaveLength(1);
    await perm.s.flush(a);
    expect(perm.at).toHaveLength(2);
    expect(statusOf(night.id, "spotify").state).toBe("ok");
  });

  it("Retry-After is honoured: not a request before Spotify said", async () => {
    const c = clock();
    const { s, at } = syncer(c, [{ ...FAIL, retryAfterSec: 120 }, { ok: true }]);
    exported();
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    await c.advance(119_999);
    expect(at).toHaveLength(1);
    // a new edit and the network coming back do not jump the pause
    s.noteChange(night);
    s.noteChange(swapFirstTwo(night));
    s.online();
    await c.advance(0);
    expect(at).toHaveLength(1);
    await c.advance(1);
    expect(at).toHaveLength(2);
  });

  it("it gives up after the cap and leaves the manual Retry", async () => {
    const c = clock();
    const { s, at } = syncer(c, [FAIL]);
    exported();
    const a = swapFirstTwo(night);
    s.noteChange(a);
    await c.advance(SYNC_DELAY_MS);
    for (let i = 0; i < MAX_RETRIES + 3; i++) await c.advance(RETRY_CAP_MS);
    // the first write and MAX_RETRIES retries, no more
    expect(at).toHaveLength(1 + MAX_RETRIES);
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "error", retryAt: undefined });
    // the DJ's Retry still writes, and starts a new run of retries
    await s.flush(a);
    expect(at).toHaveLength(2 + MAX_RETRIES);
    expect(statusOf(night.id, "spotify").retryAt).toBeTruthy();
  });

  it("while a night plays from Spotify every retry is held; it goes out once the night is over", async () => {
    const c = clock();
    let playing = true;
    const { s, at } = syncer(c, [FAIL, { ok: true }], { hold: () => playing });
    exported();
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    expect(at).toHaveLength(1);
    // hours of a milonga: not one retry, whatever happens (edits, the network back)
    for (let i = 0; i < 40; i++) await c.advance(RETRY_CAP_MS);
    s.online();
    s.noteChange(night);
    s.noteChange(swapFirstTwo(night));
    await c.advance(RETRY_CAP_MS);
    expect(at).toHaveLength(1);
    expect(statusOf(night.id, "spotify").state).toBe("error");
    playing = false;
    await c.advance(RETRY_HOLD_MS);
    expect(at).toHaveLength(2);
    expect(statusOf(night.id, "spotify").state).toBe("ok");
  });

  it("a YouTube retry does not wait for the Spotify night (it is not Spotify's rate limit)", async () => {
    const c = clock();
    const { s, at } = syncer(c, [FAIL, { ok: true }], { hold: () => true });
    rememberExport(night, { service: "youtube", id: "yt1", url: "u", includeCortinas: false });
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    await c.advance(RETRY_BASE_MS);
    expect(at).toHaveLength(2);
  });

  it("offline: no attempt is spent; the `online` event retries at once", async () => {
    const c = clock();
    let offline = false;
    const { s, at } = syncer(c, [new TypeError("Failed to fetch"), { ok: true }], { offline: () => offline });
    exported();
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    expect(at).toHaveLength(1);
    offline = true;
    for (let i = 0; i < 10; i++) await c.advance(RETRY_CAP_MS);
    expect(at).toHaveLength(1);
    offline = false;
    s.online();
    await c.advance(0);
    expect(at).toHaveLength(2);
    expect(statusOf(night.id, "spotify").state).toBe("ok");
  });

  it("`online` cuts a plain backoff short", async () => {
    const c = clock();
    const { s, at } = syncer(c, [FAIL, { ok: true }]);
    exported();
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    s.online();
    await c.advance(0);
    expect(at).toHaveLength(2);
  });

  it("a retry waits out a Spotify Connect burst like every write", async () => {
    const c = clock();
    let busy = false;
    const { s, at } = syncer(c, [FAIL, { ok: true }], { busy: () => busy });
    exported();
    s.noteChange(swapFirstTwo(night));
    await c.advance(SYNC_DELAY_MS);
    busy = true;
    await c.advance(RETRY_BASE_MS);
    expect(at).toHaveLength(1);
    busy = false;
    await c.advance(BURST_RETRY_MS);
    expect(at).toHaveLength(2);
  });

  it("an edit while a retry waits rides on that retry: the newest night is what is written", async () => {
    const c = clock();
    const seen: number[] = [];
    let n = 0;
    const s = createSyncer({
      ...c,
      random: () => 0.5,
      write: async (_s, p, t) => {
        seen.push(syncRows(p, t.includeCortinas).length);
        return n++ === 0 ? FAIL : { ok: true };
      },
    });
    exported();
    const a = swapFirstTwo(night);
    s.noteChange(a);
    await c.advance(SYNC_DELAY_MS);
    const b = { ...a, tandas: a.tandas.map((t, i) => (i === 2 ? { ...t, bypass: true } : t)) };
    s.noteChange(b);
    expect(statusOf(night.id, "spotify")).toMatchObject({ state: "error", changes: 2 });
    await c.advance(RETRY_BASE_MS);
    expect(seen).toHaveLength(2);
    expect(seen[1]).toBe(syncRows(b, true).length);
    expect(recordOf(night.id)!.targets[0]!.signature).toBe(signatureOf(b, true));
  });
});
