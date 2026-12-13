import { flatten, type Playlist } from "@tdj/core";
import { create } from "zustand";
import { statusOf as httpStatusOf, retryAfterOf } from "./exportVerify";

/**
 * 2026-11 (the owner: "any changes in the player should also update all other connected Spotify or other
 * playlists"): every playlist a night was exported to on a connected service follows the night. When the night
 * changes anywhere (a Booth swap, a reorder, Skip tonight, a remove, a Compose edit, Build by hand, an undo), each of
 * its exported playlists is rewritten to match 5 s after the last change, read back and repaired (Spotify:
 * lib/spotifyWrite.ts; YouTube: lib/youtubeVerify.ts), never while Spotify Connect is taking play requests
 * (lib/spotifyBurst.ts), and its cover redrawn from the night when it changed. Each night keeps its exported
 * playlists and a switch ("Keep my exported playlists in sync", on once the night was exported) in this browser.
 *
 * What syncs is the night as it will play: the tandas skipped tonight leave the synced playlists and come back when
 * they play again. A file export (M3U8, rekordbox, …) is a copy the DJ holds: it cannot follow.
 *
 * 2026-12: a write that failed for a reason that can pass (no network, a timeout, a 5xx, a rate limit) is tried again
 * by itself: after 15 s, then twice as long each time (each wait jittered between half and one and a half of itself,
 * never shorter than Spotify's Retry-After, at most 5 minutes), five times, and at once when the browser says the
 * network is back. These writes share Spotify's rate limit with the Booth's play requests, so while a night is
 * playing from Spotify every retry of a Spotify playlist is held until the night is over. A failure that cannot pass
 * (not signed in, a refusal, rows that would not go in place) waits for the DJ's Retry, which always stays.
 *
 * This file is the pure part (records, what changed, the debounced runner with its writers injected) so vitest
 * drives it with mock services; lib/playlistSyncRun.ts wires the real writers in the browser.
 */
export type SyncService = "spotify" | "youtube";
export const SYNC_DELAY_MS = 5000;
/** a Spotify Connect play request burst holds the sync back this long at a time */
export const BURST_RETRY_MS = 3000;
/** the first automatic retry comes this long after a failure that can pass; each next one twice as long */
export const RETRY_BASE_MS = 15_000;
export const RETRY_CAP_MS = 5 * 60_000;
/** automatic retries per failed write; after them the DJ's Retry is the way */
export const MAX_RETRIES = 5;
/** a retry held back (a night is playing from Spotify, the browser is offline) looks again this often */
export const RETRY_HOLD_MS = 30_000;

/**
 * The wait before retry `n` (1 = the first): doubling from RETRY_BASE_MS, capped, jittered to 0.5–1.5× so several
 * browsers do not come back together, and never shorter than the service's Retry-After.
 */
export function retryDelayMs(n: number, random: () => number = Math.random, retryAfterSec = 0): number {
  const doubled = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.max(0, n - 1));
  const jittered = Math.min(RETRY_CAP_MS, Math.round(doubled * (0.5 + random())));
  return Math.max(jittered, Math.ceil(Math.max(0, retryAfterSec) * 1000));
}

/**
 * Can a thrown failure pass by itself? A rate limit (with its Retry-After), a 408, 429 or 5xx, a request that never
 * arrived (fetch's TypeError, an abort or timeout): yes. Everything else (a 4xx, a plain Error): the DJ decides.
 */
export function classifyFailure(e: unknown): { transient: boolean; retryAfterSec?: number } {
  const ra = retryAfterOf(e);
  if (ra !== null) return { transient: true, retryAfterSec: ra };
  const status = httpStatusOf(e);
  if (status !== null)
    return { transient: status === 408 || status === 429 || status >= 500 || status === 0 };
  const name = (e as { name?: unknown } | null)?.name;
  return { transient: e instanceof TypeError || name === "AbortError" || name === "TimeoutError" };
}

export interface SyncResult {
  ok: boolean;
  /** rows the service holds in place of how many asked */
  inPlace?: number;
  total?: number;
  error?: string;
  /** the playlist's cover was redrawn (Spotify), or why not */
  cover?: "added" | "no-scope" | "failed" | "skipped" | "same";
  /** row id → the service's id found for it (kept for the next sync: no search twice) */
  found?: Record<string, string>;
  /** the cover's hash that is now on the playlist */
  coverKey?: string;
  /** 2026-12: a failure that can pass by itself (no network, a 5xx, a rate limit): retried automatically */
  transient?: boolean;
  /** the service's Retry-After (seconds): no retry before it */
  retryAfterSec?: number;
}

export interface SyncTarget {
  service: SyncService;
  id: string;
  url: string;
  includeCortinas: boolean;
  exportedAt: string;
  /** what the playlist was last written as (the rows' ids in order): a change is a different signature */
  signature?: string;
  /** the cover hash last put on it */
  coverKey?: string;
  /** row id → service id, kept between syncs */
  found?: Record<string, string>;
}
export interface NightSync {
  /** "Keep my exported playlists in sync" (on once the night was exported) */
  enabled: boolean;
  targets: SyncTarget[];
}
export interface SyncStatus {
  state: "idle" | "pending" | "syncing" | "ok" | "error";
  /** changes since the last sync (pending) or in it (ok) */
  changes: number;
  at?: string;
  error?: string;
  cover?: SyncResult["cover"];
  /** 2026-12 (state "error"): the write is tried again by itself, not before this time; absent: only Retry */
  retryAt?: string;
}

const KEY = "tdj-playlist-sync";
type Records = Record<string, NightSync>;
const MAX_NIGHTS = 40;

export function loadRecords(): Records {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return j && typeof j === "object" ? (j as Records) : {};
  } catch {
    return {};
  }
}
function saveRecords(r: Records) {
  try {
    const keys = Object.keys(r);
    // the newest nights only (an export a year ago need not follow)
    if (keys.length > MAX_NIGHTS) {
      const newest = (n: NightSync) => Math.max(0, ...n.targets.map((t) => Date.parse(t.exportedAt) || 0));
      keys
        .sort((a, b) => newest(r[a]!) - newest(r[b]!))
        .slice(0, keys.length - MAX_NIGHTS)
        .forEach((k) => {
          delete r[k];
        });
    }
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {}
}

/** the UI's view: each night's record and each target's status */
export const useSync = create<{ records: Records; status: Record<string, SyncStatus> }>(() => ({
  records: typeof window !== "undefined" ? loadRecords() : {},
  status: {},
}));
const statusKey = (nightId: string, service: SyncService) => `${nightId}|${service}`;
export const statusOf = (nightId: string, service: SyncService) =>
  useSync.getState().status[statusKey(nightId, service)] ?? { state: "idle", changes: 0 };
function setStatus(nightId: string, service: SyncService, s: Partial<SyncStatus>) {
  useSync.setState((st) => {
    const k = statusKey(nightId, service);
    const cur = st.status[k] ?? { state: "idle" as const, changes: 0 };
    return { status: { ...st.status, [k]: { ...cur, ...s } } };
  });
}
function putRecord(nightId: string, n: NightSync | null) {
  const records = { ...loadRecords() };
  if (n) records[nightId] = n;
  else delete records[nightId];
  saveRecords(records);
  useSync.setState({ records });
}
export const recordOf = (nightId: string): NightSync | null => loadRecords()[nightId] ?? null;

/** the night as it will play, the rows a synced playlist holds: ids in order */
export function syncRows(p: Playlist, includeCortinas: boolean) {
  return flatten(p, { includeCortinas, dropBypassed: true });
}
export function signatureOf(p: Playlist, includeCortinas: boolean): string {
  return syncRows(p, includeCortinas)
    .map((r) => r.id ?? `${r.title}|${r.artist}`)
    .join(",");
}
/** what an export wrote (its skipped tandas included, as a file export keeps them): the first sync drops them */
export function exportedSignature(p: Playlist, includeCortinas: boolean): string {
  return flatten(p, { includeCortinas })
    .map((r) => r.id ?? `${r.title}|${r.artist}`)
    .join(",");
}

/**
 * The export's hook: a playlist was written for this night. Kept (replacing an older record of the same service and
 * id), its signature as written, the sync switched on the first time.
 */
export function rememberExport(
  p: Playlist,
  t: Omit<SyncTarget, "exportedAt" | "signature"> & { signature?: string },
) {
  const cur = recordOf(p.id);
  const target: SyncTarget = {
    ...t,
    exportedAt: new Date().toISOString(),
    signature: t.signature ?? signatureOf(p, t.includeCortinas),
  };
  const targets = [...(cur?.targets ?? []).filter((x) => !(x.service === t.service)), target];
  putRecord(p.id, { enabled: cur ? cur.enabled : true, targets });
  setStatus(p.id, t.service, { state: "ok", changes: 0, at: target.exportedAt, error: undefined });
}
export function setSyncEnabled(nightId: string, on: boolean) {
  const cur = recordOf(nightId);
  if (!cur) return;
  putRecord(nightId, { ...cur, enabled: on });
}
export function forgetTarget(nightId: string, service: SyncService) {
  const cur = recordOf(nightId);
  if (!cur) return;
  const targets = cur.targets.filter((t) => t.service !== service);
  putRecord(nightId, targets.length ? { ...cur, targets } : null);
}

export interface SyncDeps {
  write: (service: SyncService, p: Playlist, t: SyncTarget) => Promise<SyncResult>;
  /** Spotify Connect is taking play requests now (lib/spotifyBurst.ts): wait */
  busy?: () => boolean;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (h: unknown) => void;
  /** the cover's key of a night (the hash the cover is drawn from) */
  coverKey?: (p: Playlist) => string;
  /** 2026-12: a night is playing from Spotify: every automatic retry of a Spotify playlist waits for its end */
  hold?: () => boolean;
  /** the browser says there is no network: no retry is spent on it */
  offline?: () => boolean;
  now?: () => number;
  /** 0–1, for the retry jitter */
  random?: () => number;
}

/**
 * The runner: `noteChange` after every change of a night (the store's playlist), `flush` now (Retry, a test).
 * A change that leaves a target's rows as they were (a lock, a pin, a rename) counts only for its cover.
 */
export function createSyncer(deps: SyncDeps) {
  const setT = deps.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearT = deps.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const now = deps.now ?? (() => Date.now());
  let timer: unknown = null;
  let retryTimer: unknown = null;
  let latest: Playlist | null = null;
  let running: Promise<void> | null = null;
  const counts = new Map<string, number>();
  /**
   * a target's failed write: `n` failures in a row, `waiting` while a retry is due by itself (not before
   * `notBefore`; `floor` is the service's Retry-After, which nothing cuts short)
   */
  const fails = new Map<string, { n: number; waiting: boolean; notBefore: number; floor: number }>();
  const waitingFor = (k: string) => {
    const f = fails.get(k);
    return f?.waiting ? f : null;
  };
  /** a retry of this target may not go out now, however long it has waited */
  const held = (t: SyncTarget) => !!deps.offline?.() || (t.service === "spotify" && !!deps.hold?.());

  /** the targets whose rows (or cover) differ from what they were last written as */
  const due = (p: Playlist) => {
    const rec = recordOf(p.id);
    if (!rec?.enabled) return [];
    return rec.targets.filter(
      (t) =>
        t.signature !== signatureOf(p, t.includeCortinas) ||
        (t.service === "spotify" && deps.coverKey && t.coverKey && t.coverKey !== deps.coverKey(p)),
    );
  };

  const noteChange = (p: Playlist | null) => {
    if (!p) return;
    const targets = due(p);
    if (!targets.length) return;
    latest = p;
    let arm = false;
    for (const t of targets) {
      const k = statusKey(p.id, t.service);
      const n = (counts.get(k) ?? 0) + 1;
      counts.set(k, n);
      // a retry is already waiting for this playlist: the change rides on it (its pause is not cut short)
      if (waitingFor(k)) {
        setStatus(p.id, t.service, { changes: n });
        continue;
      }
      fails.delete(k);
      arm = true;
      setStatus(p.id, t.service, { state: "pending", changes: n, error: undefined, retryAt: undefined });
    }
    if (!arm) return;
    if (timer) clearT(timer);
    timer = setT(() => void run("change"), SYNC_DELAY_MS);
  };

  /** the one timer of the waiting retries: at the earliest moment one may go out */
  const armRetry = () => {
    if (retryTimer) clearT(retryTimer);
    retryTimer = null;
    const p = latest;
    if (!p) return;
    let next = Number.POSITIVE_INFINITY;
    for (const t of due(p)) {
      const f = waitingFor(statusKey(p.id, t.service));
      if (!f) continue;
      const left = Math.max(0, f.notBefore - now());
      next = Math.min(next, held(t) ? Math.max(left, RETRY_HOLD_MS) : left);
    }
    if (Number.isFinite(next)) retryTimer = setT(() => void run("retry"), next);
  };

  /**
   * `change`: the debounced write after an edit; `retry`: the waiting retries whose time has come; `manual`: the
   * DJ's Retry or Sync now (everything due, at once, whatever failed before).
   */
  const run = async (mode: "change" | "retry" | "manual"): Promise<void> => {
    if (mode === "retry") retryTimer = null;
    else timer = null;
    const p = latest;
    if (!p) return;
    if (deps.busy?.()) {
      const again = setT(() => void run(mode), BURST_RETRY_MS);
      if (mode === "retry") retryTimer = again;
      else timer = again;
      return;
    }
    if (running) {
      await running;
      return run(mode);
    }
    running = (async () => {
      for (const t of due(p)) {
        const k = statusKey(p.id, t.service);
        const w = waitingFor(k);
        if (mode === "manual") fails.delete(k);
        // a waiting retry goes out in its own time, never with an edit's write
        else if (mode === "change" && w) continue;
        else if (mode === "retry" && (!w || now() < w.notBefore || held(t))) continue;
        const changes = counts.get(k) ?? 1;
        setStatus(p.id, t.service, { state: "syncing" });
        let r: SyncResult;
        try {
          r = await deps.write(t.service, p, t);
        } catch (e) {
          r = { ok: false, error: (e as Error)?.message ?? String(e), ...classifyFailure(e) };
        }
        if (r.ok) {
          counts.delete(k);
          fails.delete(k);
          const rec = recordOf(p.id);
          if (rec)
            putRecord(p.id, {
              ...rec,
              targets: rec.targets.map((x) =>
                x.service === t.service
                  ? {
                      ...x,
                      signature: signatureOf(p, t.includeCortinas),
                      ...(r.coverKey ? { coverKey: r.coverKey } : {}),
                      found: { ...(x.found ?? {}), ...(r.found ?? {}) },
                    }
                  : x,
              ),
            });
          setStatus(p.id, t.service, {
            state: "ok",
            changes,
            at: new Date().toISOString(),
            error: undefined,
            retryAt: undefined,
            cover: r.cover,
          });
        } else {
          const n = (fails.get(k)?.n ?? 0) + 1;
          const again = r.transient === true && n <= MAX_RETRIES;
          const floor = now() + Math.ceil(Math.max(0, r.retryAfterSec ?? 0) * 1000);
          const notBefore = now() + retryDelayMs(n, deps.random, r.retryAfterSec);
          fails.set(k, { n, waiting: again, notBefore, floor });
          setStatus(p.id, t.service, {
            state: "error",
            changes,
            error: r.error ?? "",
            retryAt: again ? new Date(notBefore).toISOString() : undefined,
          });
        }
      }
    })();
    try {
      await running;
    } finally {
      running = null;
      armRetry();
    }
  };

  return {
    noteChange,
    /** run now (the sheet's Retry, Sync now): with `p` the night to sync, else the last changed one */
    flush: async (p?: Playlist | null) => {
      if (timer) clearT(timer);
      timer = null;
      if (p) {
        latest = p;
        // a Retry of a target already in step still writes once (the DJ asked)
        const rec = recordOf(p.id);
        if (rec && !due(p).length)
          putRecord(p.id, { ...rec, targets: rec.targets.map((t) => ({ ...t, signature: "" })) });
      }
      await run("manual");
    },
    /**
     * the browser's `online` event: the waiting retries go out now instead of sitting out their backoff (a
     * Retry-After and a night playing from Spotify still hold them)
     */
    online: () => {
      for (const f of fails.values())
        if (f.waiting) f.notBefore = Math.max(f.floor, Math.min(f.notBefore, now()));
      armRetry();
    },
    /** pending changes (tests) */
    pending: () => !!timer,
    /** a retry is armed (tests) */
    retrying: () => !!retryTimer,
  };
}
