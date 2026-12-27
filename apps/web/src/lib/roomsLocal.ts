import {
  applyRoomOps,
  cleanDancerToken,
  cleanRoomId,
  cleanRoomName,
  cleanRoomOps,
  cleanRoomScreen,
  cleanRoomUser,
  createRoom,
  heartRoom,
  importNight,
  type NightFile,
  newRoomCode,
  normalizeRoomCode,
  parseNightFile,
  type RoomState,
  roomHeartsView,
  roomPresence,
  setRoomPlaying,
} from "@tdj/core";

/**
 * 2026-12, rooms with no server: the DJ's own app is the room. The Mac / iPad / iPhone app answers /api/rooms* here
 * (lib/app/routes.ts), with the same protocol and state shapes as lib/server/rooms.ts and the same @tdj/core
 * reducer, so the Rooms page, the Floor screen and RoomClient work unchanged. Guests on the same Wi-Fi reach it
 * through the app's local network server (src-tauri/src/lan_room.rs, lib/roomsLan.ts), which checks the room key
 * and the role before a request gets here: `floor` (a TV, a dancer's phone: read, heart) or `editor` (a helper
 * DJ: also edits). `host` is the DJ's own page. Nothing is sent anywhere else; the rooms are kept on this device.
 *
 * A room here has no member keys: the room key of the QR code is the capability (an editor link edits, a floor
 * link only watches), and only the host may close it or say what is playing.
 */
export type LocalRole = "host" | "editor" | "floor";
export interface LocalRequest {
  method: string;
  /** `/api/rooms`, `/api/rooms/CODE`, `/api/rooms/CODE/hearts` */
  path: string;
  query?: string;
  body?: string;
  role: LocalRole;
}
export interface LocalResponse {
  status: number;
  body: Record<string, unknown>;
}
type Catalog = () => Parameters<typeof importNight>[1];
let defaultCatalog: Catalog | undefined;
/** the catalogue a night is resolved against (the app sets its own: lib/app/routes.ts) */
export const setLocalRoomCatalog = (c: Catalog) => {
  defaultCatalog = c;
};

const KEY = "tdj-local-rooms-v1";
interface Saved {
  rooms: Record<string, RoomState>;
  closed: Record<string, string>;
}
let mem: Saved | null = null;
const load = (): Saved => {
  if (mem) return mem;
  try {
    const s = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? "null") as Saved | null;
    if (s && typeof s === "object" && s.rooms) mem = { rooms: s.rooms, closed: s.closed ?? {} };
  } catch {}
  mem ??= { rooms: {}, closed: {} };
  return mem;
};
const save = () => {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify(load()));
  } catch {}
};
/** tests: forget everything */
export const resetLocalRooms = () => {
  mem = { rooms: {}, closed: {} };
  save();
};
export const localRoom = (code: string): RoomState | null => load().rooms[code] ?? null;

const ok = (body: Record<string, unknown>, status = 200): LocalResponse => ({ status, body });
const err = (status: number, error: string, extra: Record<string, unknown> = {}): LocalResponse => ({
  status,
  body: { error, ...extra },
});
const missing = () => err(404, "No room has this code. Check it and try again.");
const gone = (code: string) => {
  const by = load().closed[code];
  return by === undefined ? missing() : err(410, "This room was closed by its owner.", { closed: true, by });
};
const parse = (s?: string): Record<string, unknown> | null => {
  if (!s || s.length > 600_000) return null;
  try {
    const x = JSON.parse(s);
    return x && typeof x === "object" && !Array.isArray(x) ? x : null;
  } catch {
    return null;
  }
};
const randomToken = () => {
  const b = new Uint8Array(24);
  globalThis.crypto.getRandomValues(b);
  return btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};
/** the dancer's token is never kept as sent (FNV-1a over code + token, as the server's hash is salted with it) */
const dancerHash = (code: string, t: string) => {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (const c of `${code}:${t}`) {
    h1 = Math.imul(h1 ^ c.charCodeAt(0), 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c.charCodeAt(0), 2246822519) >>> 0;
  }
  return `${h1.toString(36)}${h2.toString(36)}`;
};

function view(room: RoomState, o: { since?: number; all?: boolean; resolve?: boolean }, catalog?: Catalog) {
  const log = o.all ? room.log : room.log.filter((e) => e.rev > (o.since ?? 0));
  const v: Record<string, unknown> = {
    code: room.code,
    name: room.name,
    createdAt: room.createdAt,
    createdBy: room.createdBy,
    rev: room.rev,
    slots: room.slots,
    night: room.night,
    log: o.since || o.all ? log : log.slice(-100),
    presence: roomPresence(room, Date.now()),
  };
  if (o.resolve) {
    if (!room.night || !catalog) v.playlist = null;
    else {
      const r = importNight(room.night, catalog());
      v.playlist = r.playlist;
      v.missing = r.missing;
    }
  }
  return v;
}
const touch = (room: RoomState, user: string): RoomState => {
  const seen = room.members[user];
  if (seen && Date.now() - Date.parse(seen) < 20_000) return room;
  return { ...room, members: { ...room.members, [user]: new Date().toISOString() } };
};
const put = (room: RoomState) => {
  load().rooms[room.code] = room;
  save();
};

/** One /api/rooms* request, answered on this device. */
export function handleLocalRoom(req: LocalRequest, catalog0?: Catalog): LocalResponse {
  const catalog = catalog0 ?? defaultCatalog;
  const method = req.method.toUpperCase();
  const parts = req.path
    .replace(/^\/api\/rooms\/?/, "")
    .split("/")
    .filter(Boolean);
  const q = new URLSearchParams(req.query ?? "");
  const host = req.role === "host";
  const editor = host || req.role === "editor";
  if (!parts.length) {
    if (method === "GET") return ok({ available: true, shortLinks: false, local: true });
    if (method !== "POST") return err(405, "Method not allowed.");
    if (!host) return err(403, "Only the DJ's own app can open a room.");
    const body = parse(req.body);
    const user = cleanRoomUser(body?.user);
    if (!body || !user) return err(400, "Choose a name first.");
    const name = cleanRoomName(body.name) ?? `${user}’s room`;
    let night: NightFile | null = null;
    if (body.night) {
      try {
        night = parseNightFile(body.night);
      } catch (e) {
        return err(400, (e as Error).message);
      }
    }
    let code = "";
    for (let i = 0; i < 20 && (!code || load().rooms[code]); i++) code = newRoomCode();
    const room = createRoom({ code, name, by: user, at: new Date().toISOString(), night });
    put(room);
    return ok({ ...view(room, { all: true }), token: randomToken(), owner: true }, 201);
  }
  const code = normalizeRoomCode(parts[0]);
  if (!code) return missing();
  const room0 = localRoom(code);
  if (parts[1] === "hearts") {
    if (!room0) return missing();
    if (method === "GET")
      return ok({ ...roomHeartsView(room0, cleanRoomId(q.get("night"))), now: Date.now() });
    if (method !== "POST") return err(405, "Method not allowed.");
    const body = parse(req.body);
    if (!body) return err(400, "Nothing to change.");
    if (body.heart && typeof body.heart === "object") {
      const h = body.heart as Record<string, unknown>;
      const nightId = cleanRoomId(h.nightId);
      const songId = cleanRoomId(h.songId);
      const dancer = cleanDancerToken(h.dancer);
      if (!nightId || !songId || !dancer) return err(400, "Nothing to heart.");
      const r = heartRoom(room0, { nightId, songId, dancer: dancerHash(code, dancer) });
      if (r.counted) put(r.room);
      return ok({ counted: r.counted, count: r.count });
    }
    if ("playing" in body) {
      if (!host) return err(403, "Only the DJ's booth says what is playing.");
      const p = body.playing as Record<string, unknown> | null;
      const songId = p ? cleanRoomId(p.songId) : null;
      const nightId = p ? cleanRoomId(p.nightId) : null;
      if (p && (!songId || !nightId)) return err(400, "Nothing to change.");
      const next = setRoomPlaying(
        room0,
        p && songId && nightId
          ? {
              songId,
              nightId,
              title: String(p.title ?? ""),
              artist: String(p.artist ?? ""),
              at: new Date().toISOString(),
              screen: cleanRoomScreen(p.screen),
            }
          : null,
      );
      put(next);
      return ok({ ...roomHeartsView(next, nightId), now: Date.now() });
    }
    return err(400, "Nothing to change.");
  }
  if (parts.length > 1) return err(404, "Not found.");
  if (!room0) return gone(code);
  if (method === "GET") {
    let room = room0;
    const user = cleanRoomUser(q.get("user"));
    if (user && editor) {
      room = touch(room, user);
      if (room !== room0) put(room);
    }
    const since = Number(q.get("since") ?? 0) || 0;
    if (since && since === room.rev && q.get("log") !== "all")
      return ok({ code, rev: room.rev, unchanged: true, presence: roomPresence(room, Date.now()) });
    return ok({
      ...view(
        room,
        { since, all: q.get("log") === "all", resolve: ["1", "true"].includes(q.get("resolve") ?? "") },
        catalog,
      ),
      ...(host ? { owner: true } : {}),
    });
  }
  if (method === "DELETE") {
    if (!host) return err(403, "Only the DJ who made this room can close it.");
    const s = load();
    delete s.rooms[code];
    s.closed[code] = room0.createdBy;
    save();
    return ok({ closed: true, code });
  }
  if (method !== "POST") return err(405, "Method not allowed.");
  if (!editor) return err(403, "This link can only watch the room. Ask the DJ for the helper code.");
  const body = parse(req.body);
  const user = cleanRoomUser(body?.user);
  if (!body || !user) return err(400, "Choose a name first.");
  const ops = cleanRoomOps(body.ops, parseNightFile);
  if (!ops) return err(400, "Nothing to change.");
  const { room } = applyRoomOps(room0, ops, user, new Date().toISOString());
  put(room);
  const since = Number(body.since ?? 0) || 0;
  return ok({
    ...view(room, { since, resolve: body.resolve === true }, catalog),
    ...(host ? { owner: true } : {}),
  });
}

/** the same, as a fetch Response (lib/app/routes.ts) */
export async function localRoomResponse(req: Request, catalog?: Catalog): Promise<Response> {
  const u = new URL(req.url);
  const body = req.method === "GET" || req.method === "HEAD" ? undefined : await req.text();
  const r = handleLocalRoom(
    { method: req.method, path: u.pathname, query: u.search.slice(1), body, role: "host" },
    catalog,
  );
  return new Response(JSON.stringify(r.body), {
    status: r.status,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
