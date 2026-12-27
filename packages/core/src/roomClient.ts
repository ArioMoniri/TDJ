import type { MissingItem, NightFile } from "./night";
import { normalizeRoomCode, type RoomLogEntry, type RoomOp } from "./room";
import type { Playlist } from "./types";

/**
 * The room client: one module the web app and the Mac / iPad apps share. A room lives on the server of whoever made
 * it; the apps reach that server only through a room link the DJ opens (opt-in, the one case where a standalone
 * app talks to a server). No accounts: a username and the room code are the identity. Plain `fetch`, no cookies.
 *
 *   GET  <server>/api/rooms                 → { available, shortLinks }
 *   POST <server>/api/rooms                 { user, name, night? } → RoomView
 *   GET  <server>/api/rooms/<code>?since=&user=&resolve=1&log=all → RoomView | { unchanged: true }
 *   POST <server>/api/rooms/<code>          { user, ops, since, resolve? } → RoomView
 *
 * 2026-12, room keys: the server mints an unguessable key when a room is made (the owner's) and when a device first
 * joins (a member's), answers it once as `token`, and keeps only its hash. The client keeps the key (the app stores
 * it on the device, beside the room in its list) and sends it as `Authorization: Bearer <key>` with every edit, the
 * close and the booth's playing song. Closing is decided by the owner key, never by a name. Reading — the room, the
 * dancers' Floor screen, the heart counts — and a dancer's heart carry no key at all (the static `hearts` / `heart`).
 * A server from before room keys answers no `token`: the client then sends none and everything works as it did.
 */
export interface RoomView {
  code: string;
  name: string;
  createdAt: string;
  createdBy: string;
  rev: number;
  slots: string[];
  night: NightFile | null;
  /** entries after `since` (all of them with `log=all`) */
  log: RoomLogEntry[];
  /** who is in the room now */
  presence: string[];
  /** the night resolved against the server's catalogue (with `resolve`) */
  playlist?: Playlist | null;
  missing?: MissingItem[];
  /** 2026-12: a key minted by this request (creating the room, or the first join): answered once, keep it */
  token?: string;
  /** 2026-12: whether the request's key is the owner's (absent: a room without keys, or no key sent) */
  owner?: boolean;
}
export interface RoomUnchanged {
  code: string;
  rev: number;
  unchanged: true;
  presence: string[];
}
export interface RoomsInfo {
  /** the server keeps rooms */
  available: boolean;
  /** the server keeps short share links */
  shortLinks: boolean;
}

export class RoomError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;
const trimServer = (s: string) => s.replace(/\/+$/, "");

/** a request that hangs is given up after this long (the booth's side never waits on a room) */
export const ROOM_TIMEOUT_MS = 15_000;
const deadline = (): AbortSignal | undefined => {
  try {
    return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(ROOM_TIMEOUT_MS)
      : undefined;
  } catch {
    return undefined;
  }
};
const bearer = (token: string | null | undefined): Record<string, string> =>
  token ? { authorization: `Bearer ${token}` } : {};

async function call<T>(f: Fetch, url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const signal = init?.signal ?? deadline();
    res = await f(url, {
      ...init,
      headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) },
      cache: "no-store",
      credentials: "omit",
      ...(signal ? { signal } : {}),
    });
  } catch {
    throw new RoomError("The room's server cannot be reached.", 0);
  }
  const body = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new RoomError(body.error || "The room's server refused the request.", res.status);
  return body;
}

export class RoomClient {
  readonly server: string;
  readonly code: string;
  readonly user: string;
  private readonly f: Fetch;
  private key: string | null;
  private keyOwner: boolean;
  private readonly onToken?: (token: string | null, owner: boolean) => void;
  /**
   * `server`: an origin (`https://tdj.example`) or "" for the page's own origin. `token`: this device's key of the
   * room, when it has one (`owner`: it is the owner's); `onToken` is told whenever the key changes (a join minted
   * one; null: the server no longer knows it), so the app can keep it.
   */
  constructor(o: {
    server: string;
    code: string;
    user: string;
    fetch?: Fetch;
    token?: string | null;
    owner?: boolean;
    onToken?: (token: string | null, owner: boolean) => void;
  }) {
    const code = normalizeRoomCode(o.code);
    if (!code) throw new RoomError("That room code is not valid.", 400);
    this.server = trimServer(o.server);
    this.code = code;
    this.user = o.user;
    this.f = o.fetch ?? ((i, n) => fetch(i, n));
    this.key = o.token || null;
    this.keyOwner = !!o.token && !!o.owner;
    this.onToken = o.onToken;
  }
  /** this device's key of the room (null: none — a room without keys, or not joined yet) */
  get token(): string | null {
    return this.key;
  }
  /** whether that key is the owner's */
  get owner(): boolean {
    return this.keyOwner;
  }
  private keep(token: string | null, owner: boolean) {
    this.key = token;
    this.keyOwner = !!token && owner;
    this.onToken?.(this.key, this.keyOwner);
  }
  private auth(): Record<string, string> {
    return bearer(this.key);
  }
  /** the answer's key, if it minted one */
  private took<T extends RoomView | RoomUnchanged>(v: T): T {
    const t = (v as RoomView).token;
    if (typeof t === "string" && t && t !== this.key) this.keep(t, (v as RoomView).owner === true);
    return v;
  }
  private url(q?: Record<string, string | number | boolean | undefined>) {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q ?? {}))
      if (v !== undefined && v !== false) p.set(k, v === true ? "1" : String(v));
    const s = p.toString();
    return `${this.server}/api/rooms/${this.code}${s ? `?${s}` : ""}`;
  }
  static info(server: string, f: Fetch = (i, n) => fetch(i, n)): Promise<RoomsInfo> {
    return call<RoomsInfo>(f, `${trimServer(server)}/api/rooms`);
  }
  static async create(o: {
    server: string;
    user: string;
    name: string;
    night?: NightFile | null;
    fetch?: Fetch;
    onToken?: (token: string | null, owner: boolean) => void;
  }): Promise<{ client: RoomClient; view: RoomView }> {
    const f = o.fetch ?? ((i, n) => fetch(i, n));
    // `keys: 1`: this client keeps room keys, so the room is made a keyed one and its owner key comes back once
    const view = await call<RoomView>(f, `${trimServer(o.server)}/api/rooms`, {
      method: "POST",
      body: JSON.stringify({ user: o.user, name: o.name, night: o.night ?? null, keys: 1 }),
    });
    const client = new RoomClient({
      server: o.server,
      code: view.code,
      user: o.user,
      fetch: f,
      token: view.token ?? null,
      owner: !!view.token,
      onToken: o.onToken,
    });
    return { client, view };
  }
  /** The room after revision `since` (unchanged when nothing happened since). */
  get(o: { since?: number; resolve?: boolean; log?: "all" } = {}): Promise<RoomView | RoomUnchanged> {
    return call(
      this.f,
      this.url({ since: o.since ?? 0, user: this.user, resolve: o.resolve, log: o.log }),
      this.key ? { headers: this.auth() } : undefined,
    );
  }
  private post(ops: RoomOp[], o: { since?: number; resolve?: boolean }): Promise<RoomView> {
    return call<RoomView>(this.f, this.url(), {
      method: "POST",
      headers: this.auth(),
      body: JSON.stringify({ user: this.user, ops, since: o.since ?? 0, resolve: !!o.resolve }),
    }).then((v) => this.took(v));
  }
  /**
   * Sends edits; the answer is the merged room (entries after `since`). 2026-12: a 401 means the room is keyed and
   * this device's key is missing or no longer known: the client joins once more (a member key) and sends the edits
   * again. An owner key is never dropped that way: its edits fail instead, so the app can say so.
   */
  async send(ops: RoomOp[], o: { since?: number; resolve?: boolean } = {}): Promise<RoomView> {
    try {
      return await this.post(ops, o);
    } catch (e) {
      const joining = ops.every((op) => op.type === "join");
      if (!(e instanceof RoomError) || e.status !== 401 || this.keyOwner || (joining && !this.key)) throw e;
      if (this.key) this.keep(null, false);
      if (joining) return this.post(ops, o);
      await this.post([{ type: "join" }], { since: 0 });
      if (!this.key) throw e;
      return this.post(ops, o);
    }
  }
  /** Comes into the room; in a keyed room a device without a key is given its member key here. */
  join(): Promise<RoomView> {
    return this.send([{ type: "join" }], { since: 0 });
  }
  rename(name: string, base: number): Promise<RoomView> {
    return this.send([{ type: "rename", name, base }], { since: base });
  }
  /**
   * 2026-11: the room's owner closes it — the night, the log and the dancer hearts are deleted for everyone (a
   * RoomError 403 for any other DJ; the room then answers 410 "closed by its owner" for a while). 2026-12: the
   * owner key decides (the name in the body only for a room without keys).
   */
  close(): Promise<{ closed: true; code: string }> {
    return call(this.f, this.url(), {
      method: "DELETE",
      headers: this.auth(),
      body: JSON.stringify({ user: this.user }),
    });
  }
  /** 2026-11: the owner puts another night in the room (every DJ in it gets it, the log says so) */
  switchNight(night: NightFile, base: number): Promise<RoomView> {
    return this.send([{ type: "night", night, base }], { since: base, resolve: true });
  }
  /**
   * 2026-11, dancer hearts: `GET/POST <server>/api/rooms/<code>/hearts`. The booth says what is playing; a dancer
   * hearts it with their device's anonymous token; the DJ reads the night's counts. The static `hearts` and `heart`
   * are the read-only side (a Floor screen, a dancer's phone): they take the code alone and never carry a room key.
   */
  static hearts(
    server: string,
    code: string,
    nightId?: string,
    f: Fetch = (i, n) => fetch(i, n),
  ): Promise<RoomHearts> {
    const q = nightId ? `?night=${encodeURIComponent(nightId)}` : "";
    return call<RoomHearts>(f, `${trimServer(server)}/api/rooms/${code}/hearts${q}`);
  }
  static heart(
    server: string,
    code: string,
    h: { nightId: string; songId: string; dancer: string },
    f: Fetch = (i, n) => fetch(i, n),
  ): Promise<{ counted: boolean; count: number }> {
    return call(f, `${trimServer(server)}/api/rooms/${code}/hearts`, {
      method: "POST",
      body: JSON.stringify({ heart: h }),
    });
  }
  hearts(nightId: string): Promise<RoomHearts> {
    return RoomClient.hearts(this.server, this.code, nightId, this.f);
  }
  playing(
    p: {
      songId: string;
      nightId: string;
      title: string;
      artist: string;
      /** 2026-11: the dancers' Floor screen state (a plain object, bounded by the room) */
      screen?: Record<string, unknown> | null;
    } | null,
  ): Promise<RoomHearts> {
    return call(this.f, `${this.server}/api/rooms/${this.code}/hearts`, {
      method: "POST",
      headers: this.auth(),
      body: JSON.stringify({ user: this.user, playing: p }),
    });
  }
}

/** a room's playing song and the night's heart counts (no dancer is ever named) */
export interface RoomHearts {
  playing: { songId: string; nightId: string; title: string; artist: string } | null;
  hearts: Record<string, number>;
  /** 2026-11: the dancers' Floor screen state, when the booth says one */
  screen?: Record<string, unknown> | null;
  /** 2026-12: the server's clock when it answered (ms since epoch); absent from an older server */
  now?: number;
}

export const isUnchanged = (v: RoomView | RoomUnchanged): v is RoomUnchanged =>
  (v as RoomUnchanged).unchanged === true;

/** `https://host/rooms?join=ABC234`: opens the room on the server that holds it. */
export function roomLink(server: string, code: string): string {
  return `${trimServer(server)}/rooms?join=${code}`;
}
/** `tdj://room?server=https%3A%2F%2Fhost&code=ABC234`: the same room in the Mac and iPad apps. */
export function appRoomLink(server: string, code: string): string {
  return `tdj://room?server=${encodeURIComponent(trimServer(server))}&code=${code}`;
}
/** The server and code a room link (web or app) carries; null when it is not one. */
export function parseRoomLink(link: string): { server: string; code: string } | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol === "tdj:") {
    const code = normalizeRoomCode(u.searchParams.get("code"));
    const server = u.searchParams.get("server") ?? "";
    if (!code || !/^https?:\/\/[^/\s]+$/i.test(trimServer(server))) return null;
    return { server: trimServer(server), code };
  }
  // 2026-12: a room shared on a DJ's Wi-Fi (the app's local server): `http://<lan>/room/<code>?k=<room key>`
  const lan = /^\/room\/([A-Za-z0-9]{6})$/.exec(u.pathname);
  if ((u.protocol === "http:" || u.protocol === "https:") && lan) {
    const code = normalizeRoomCode(lan[1]);
    const k = u.searchParams.get("k") ?? "";
    return code && /^[A-Za-z0-9_-]{24,64}$/.test(k) ? { server: `${u.origin}/k/${k}`, code } : null;
  }
  if ((u.protocol === "https:" || u.protocol === "http:") && u.pathname.replace(/\/$/, "") === "/rooms") {
    const code = normalizeRoomCode(u.searchParams.get("join"));
    return code ? { server: u.origin, code } : null;
  }
  return null;
}
