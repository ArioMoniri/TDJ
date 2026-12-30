"use client";
import { cleanFloor, type FloorState, floorOf } from "./floor";
import { type ServerClock, serverClock } from "./serverClock";

/**
 * 2026-11 — how the dancers' Floor screen follows the Booth, never controlling it:
 * - the same browser (a window the Booth opened on the projector): a BroadcastChannel, the state at once on every
 *   change and once a second (the viewer carries the position between);
 * - any other device (a TV, a phone): the room's code — the Booth says the state with the playing song
 *   (`/api/rooms/<code>/hearts`), the screen reads it every second.
 * The Booth's side runs on its page (startFloorBroadcast); the screen's side is `watchFloor`.
 *
 * 2026-12: the screen reads with the room's code alone (it never holds or sends a room key); only the Booth's POST
 * carries the DJ's key. Both sides estimate their clock's offset to the room's server from the answers
 * (lib/serverClock.ts): the Booth adds `atServer` to what it says, the screen puts its own `offsetMs` on what it
 * reads. The screen's read is guarded (pollFloor): one request at a time, a longer wait after each failure, none
 * while the page is hidden, and an answer that is older than the one on screen is dropped.
 */
export const FLOOR_CHANNEL = "tdj-floor";

type BoothLike = {
  getState: () => Parameters<typeof floorOf>[0] & {
    positionOf?: (id: string) => { sec: number; where: string } | null;
  };
  subscribe: (f: (s: unknown, p: unknown) => void) => () => void;
};
type RoomLike = { server: string; code: string; user: string; token?: string | null };

const sameShape = (a: FloorState | null, b: FloorState) =>
  !!a &&
  a.kind === b.kind &&
  a.k === b.k &&
  a.tanda === b.tanda &&
  a.title === b.title &&
  a.playing === b.playing &&
  Math.abs(a.positionSec + (b.at - a.at) / 1000 - b.positionSec) < (b.playing ? 1.5 : 0.25);

/** the Booth gives a room request up after this long (the next one says the state again) */
export const FLOOR_SAY_TIMEOUT_MS = 8000;

/**
 * The Booth's side: publish its Floor state. `room()` gives the room the DJ is in (null: none) and `nightId` the
 * night's id the hearts are kept under. Returns its stop.
 *
 * Fire and forget, always: `say` never awaits the room. The request runs on its own (`void`), at most one at a time
 * (a slow server never piles requests up: the next one is skipped, not queued), is given up after
 * FLOOR_SAY_TIMEOUT_MS, and every failure is swallowed. Nothing here is read by the player.
 */
export function startFloorBroadcast(
  booth: BoothLike,
  o: {
    room?: () => RoomLike | null;
    nightId?: () => string | null;
    fetch?: typeof fetch;
    clock?: ServerClock;
    now?: () => number;
    /**
     * 2026-12 — the engine's own second (and the item it is in). The store's `position` is ticked by animation
     * frames, which stop while the Booth's page is hidden or covered (the Floor window full screen over it): the
     * screen then heard the same second every beat and its lyrics sat on the first line. Read live when given.
     */
    livePosition?: () => { planIndex: number; sec: number } | null;
  } = {},
): () => void {
  const ch = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(FLOOR_CHANNEL) : null;
  let last: FloorState | null = null;
  let lastRoom = 0;
  let lastSong: { songId: string; title: string; artist: string } | null = null;
  let flying = false;
  /** a change that could not go out (a request was in flight): it goes with the next beat */
  let owed = false;
  const f = o.fetch ?? ((u, i) => fetch(u, i));
  const now = o.now ?? (() => Date.now());
  const clock = o.clock ?? serverClock();
  const room = async (s: FloorState, force: boolean) => {
    const r = o.room?.();
    const night = o.nightId?.();
    if (!r || !night) return;
    if (!force && !owed && now() - lastRoom < 5000) return;
    if (s.kind === "song" && s.songId) lastSong = { songId: s.songId, title: s.title, artist: s.orchestra };
    const song = lastSong ?? (s.songId ? { songId: s.songId, title: s.title, artist: s.orchestra } : null);
    if (!song) return;
    if (flying) {
      owed = owed || force;
      return;
    }
    flying = true;
    owed = false;
    lastRoom = now();
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // (given up after the deadline even where the request cannot be aborted: the next one is never held back)
    const giveUp = new Promise<null>((res) => {
      timer = setTimeout(() => {
        ctl?.abort();
        res(null);
      }, FLOOR_SAY_TIMEOUT_MS);
    });
    try {
      // the moment the Booth spoke, on the server's clock (once the first answer gave an offset)
      const off = clock.offset(now());
      const screen = off === null ? s : { ...s, atServer: Math.round(s.at + off) };
      const ask = (async () => {
        const t0 = now();
        const res = await f(`${r.server.replace(/\/+$/, "")}/api/rooms/${r.code}/hearts`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(r.token ? { authorization: `Bearer ${r.token}` } : {}),
          },
          body: JSON.stringify({ user: r.user, playing: { ...song, nightId: night, screen } }),
          ...(ctl ? { signal: ctl.signal } : {}),
        });
        const t1 = now();
        const j = (await res.json().catch(() => null)) as { now?: unknown } | null;
        return { ok: res.ok, j, t0, t1 };
      })();
      const got = await Promise.race([ask, giveUp]);
      if (got?.ok && got.j) clock.sample(got.t0, got.t1, got.j.now);
    } catch {
    } finally {
      if (timer) clearTimeout(timer);
      flying = false;
    }
  };
  const say = (force = false) => {
    const st0 = booth.getState();
    let live: { planIndex: number; sec: number } | null = null;
    try {
      live = o.livePosition?.() ?? null;
    } catch {}
    const st =
      live && live.planIndex === st0.planIndex && Number.isFinite(live.sec)
        ? { ...st0, position: Math.max(0, live.sec) }
        : st0;
    const s = floorOf(st);
    // the recording's second of the item's start (cue in, cut head): the screen's lyrics and video line up
    const rec = s.songId ? st.positionOf?.(s.songId) : null;
    if (rec?.where === "room") s.srcStartSec = Math.max(0, Math.round((rec.sec - s.positionSec) * 100) / 100);
    const changed = !sameShape(last, s);
    if (!force && !changed) return;
    last = s;
    ch?.postMessage({ type: "floor", state: s });
    void room(s, changed).catch(() => {});
  };
  const unsub = booth.subscribe(() => say());
  const beat = setInterval(() => say(true), 1000);
  if (ch)
    ch.onmessage = (e: MessageEvent) => {
      if ((e.data as { type?: string })?.type === "hello") say(true);
    };
  say(true);
  return () => {
    unsub();
    clearInterval(beat);
    ch?.close();
  };
}

/** what tells the poll whether the page is shown (the document, or a test's stand-in) */
export interface PageVisibility {
  hidden: () => boolean;
  /** calls `f` whenever that changes; returns its stop */
  onChange: (f: () => void) => () => void;
}
const documentVisibility = (): PageVisibility | null =>
  typeof document === "undefined"
    ? null
    : {
        hidden: () => document.visibilityState === "hidden",
        onChange: (f) => {
          document.addEventListener("visibilitychange", f);
          return () => document.removeEventListener("visibilitychange", f);
        },
      };

export const FLOOR_POLL_MS = 1000;
export const FLOOR_POLL_MAX_MS = 30_000;
export const FLOOR_POLL_TIMEOUT_MS = 8000;
/** the wait before the next read: `everyMs`, doubled per failure in a row, at most `maxMs` */
export const floorPollDelay = (failures: number, everyMs = FLOOR_POLL_MS, maxMs = FLOOR_POLL_MAX_MS) =>
  Math.min(Math.max(everyMs, maxMs), everyMs * 2 ** Math.min(Math.max(0, failures), 16));

/**
 * 2026-12 — the remote Floor screen's read of the room, guarded (it used to fire every second whatever happened):
 * - ONE REQUEST AT A TIME: the next read is planned only when the last one has answered, failed or been given up
 *   (FLOOR_POLL_TIMEOUT_MS), so a slow server is never asked twice at once;
 * - BACKOFF: a failure (the network, a status that is not 2xx, an answer that is not JSON) doubles the wait, up to
 *   `maxMs`; a good answer brings it back to `everyMs`;
 * - HIDDEN: no read while the page is hidden; coming back reads at once;
 * - ORDER: an answer is shown only if it was asked after the one on screen, and, when the server stamps its answers
 *   (`now`), only if that stamp is not older — a late answer never replaces a newer one.
 * Each good answer also feeds `clock` (this screen's offset to the server) and the state is handed on with it
 * (`offsetMs`). Read-only: a GET with the room's code, no key, no body.
 */
export function pollFloor(
  on: (s: FloorState | null) => void,
  o: {
    url: string;
    fetch?: typeof fetch;
    everyMs?: number;
    maxMs?: number;
    timeoutMs?: number;
    visibility?: PageVisibility | null;
    clock?: ServerClock;
    now?: () => number;
  },
): () => void {
  const f = o.fetch ?? ((u, i) => fetch(u, i));
  const every = o.everyMs ?? FLOOR_POLL_MS;
  const max = o.maxMs ?? FLOOR_POLL_MAX_MS;
  const timeoutMs = o.timeoutMs ?? FLOOR_POLL_TIMEOUT_MS;
  const vis = o.visibility === undefined ? documentVisibility() : o.visibility;
  const clock = o.clock ?? serverClock();
  const now = o.now ?? (() => Date.now());
  let live = true;
  let flying = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** each read's number, and what is on screen: the read it came from and the server's stamp on it */
  let asked = 0;
  let shownSeq = 0;
  let shownStamp = 0;

  const plan = (wait: number) => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (!live || vis?.hidden()) return;
    timer = setTimeout(() => {
      timer = null;
      void read();
    }, wait);
  };
  const read = async () => {
    if (!live || flying || vis?.hidden()) return;
    flying = true;
    const seq = ++asked;
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    let gaveUp = false;
    let settle = () => {};
    // (a request that never answers is given up, even where it cannot be aborted)
    const late = new Promise<"late">((res) => {
      const t = setTimeout(() => {
        gaveUp = true;
        ctl?.abort();
        res("late");
      }, timeoutMs);
      settle = () => clearTimeout(t);
    });
    const ask = (async () => {
      const t0 = now();
      const r = await f(o.url, { cache: "no-store", ...(ctl ? { signal: ctl.signal } : {}) });
      const t1 = now();
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as { screen?: unknown; now?: unknown } | null;
      if (!j || typeof j !== "object") throw new Error("not a room answer");
      return { j, t0, t1 };
    })();
    // a read that was given up may still answer later: it is judged by its order, never by when it lands
    ask.then(
      ({ j, t0, t1 }) => {
        if (!live) return;
        clock.sample(t0, t1, j.now);
        const stamp = typeof j.now === "number" && Number.isFinite(j.now) ? j.now : 0;
        if (seq < shownSeq || (stamp && shownStamp && stamp < shownStamp)) return;
        shownSeq = seq;
        if (stamp) shownStamp = stamp;
        const s = cleanFloor(j.screen);
        const off = clock.offset(now());
        on(s && off !== null ? { ...s, offsetMs: off } : s);
      },
      () => {},
    );
    let ok = false;
    try {
      ok = (await Promise.race([ask, late])) !== "late";
    } catch {
      ok = false;
    }
    settle();
    if (gaveUp) ok = false;
    failures = ok ? 0 : failures + 1;
    flying = false;
    plan(floorPollDelay(failures, every, max));
  };
  const stopVis = vis?.onChange(() => {
    if (!live) return;
    if (vis.hidden()) {
      if (timer) clearTimeout(timer);
      timer = null;
    } else if (!flying) {
      // back on screen: read now (a read in flight plans the next one itself)
      if (timer) clearTimeout(timer);
      timer = null;
      void read();
    }
  });
  void read();
  return () => {
    live = false;
    if (timer) clearTimeout(timer);
    timer = null;
    stopVis?.();
  };
}

/** the screen's side: the Booth's state as it comes (this browser, else the room every second); returns its stop */
export function watchFloor(
  on: (s: FloorState | null) => void,
  o: {
    room?: { server: string; code: string } | null;
    fetch?: typeof fetch;
    everyMs?: number;
    visibility?: PageVisibility | null;
  } = {},
): () => void {
  const stops: Array<() => void> = [];
  if (o.room) {
    // read-only: the code alone (no room key is read from this device's rooms, none is sent)
    const url = `${o.room.server.replace(/\/+$/, "")}/api/rooms/${o.room.code}/hearts`;
    stops.push(pollFloor(on, { url, fetch: o.fetch, everyMs: o.everyMs, visibility: o.visibility }));
  } else if (typeof BroadcastChannel !== "undefined") {
    const ch = new BroadcastChannel(FLOOR_CHANNEL);
    ch.onmessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; state?: unknown };
      if (d?.type === "floor") on(cleanFloor(d.state));
    };
    ch.postMessage({ type: "hello" });
    stops.push(() => ch.close());
  }
  return () => {
    for (const s of stops) s();
  };
}

/**
 * "Floor screen" from the Booth: a window on the second display, full screen, where the browser can place it (the
 * Window Management API: Chrome asks the DJ once), else a window to drag to the projector. Resolves to how it went.
 */
export async function openFloorScreen(href = "/screen"): Promise<"placed" | "window" | "blocked" | string> {
  // the Mac app: its own window on the external monitor, the Booth's window staying primary (commands.rs)
  if ((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
    const { invoke } = await import("./app/native");
    try {
      return await invoke<string>("floor_window", { path: href });
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }
  type Screen = { left: number; top: number; availWidth: number; availHeight: number; isPrimary?: boolean };
  const w = window as unknown as {
    getScreenDetails?: () => Promise<{ screens: Screen[]; currentScreen: Screen }>;
  };
  let target: Screen | null = null;
  if (w.getScreenDetails && (window.screen as unknown as { isExtended?: boolean }).isExtended) {
    try {
      const d = await w.getScreenDetails();
      target =
        d.screens.find((s) => s !== d.currentScreen && !s.isPrimary) ??
        d.screens.find((s) => s !== d.currentScreen) ??
        null;
    } catch {}
  }
  const feats = target
    ? `popup,left=${target.left},top=${target.top},width=${target.availWidth},height=${target.availHeight}`
    : "popup,width=1280,height=720";
  const win = window.open(href, "tdj-floor-screen", feats);
  if (!win) return "blocked";
  return target ? "placed" : "window";
}
