import { cleanRoomOps, cleanRoomUser, normalizeRoomCode, parseNightFile } from "@tdj/core";
import { clientKey } from "@/lib/server/guard";
import { bearerOf, json, preflight, readBody, roomView } from "@/lib/server/roomHttp";
import {
  applyOps,
  closedBy,
  closeRoom,
  mintMemberKey,
  presenceOf,
  rateLimited,
  roomAccess,
  roomStoreKind,
  touch,
} from "@/lib/server/rooms";
export const dynamic = "force-dynamic";

export const OPTIONS = preflight;

type Ctx = { params: Promise<{ code: string }> };
const off = () => json({ error: "Rooms are not available on this T-DJ site." }, { status: 503 });
const missing = () => json({ error: "No room has this code. Check it and try again." }, { status: 404 });
/** 2026-11: a room its owner closed answers 410 for a week (the other DJs in it are told why) */
const gone = async (code: string) => {
  const by = await closedBy(code);
  return by === null
    ? missing()
    : json({ error: "This room was closed by its owner.", closed: true, by }, { status: 410 });
};

/** 2026-12: a keyed room and no valid key (an edit without joining, or an app from before room keys) */
const needsKey = () =>
  json(
    { error: "Join this room again to edit it. If that does not help, update T-DJ.", key: true },
    { status: 401 },
  );
/** whether the request holds a key of the room: `owner` in a view (absent in a legacy room) */
const ownerFlag = (access: string) =>
  access === "owner" ? { owner: true } : access === "member" ? { owner: false } : {};

/**
 * `?since=<rev>&user=<name>[&resolve=1][&log=all]`: the room after `since`, or `{ unchanged }`. Reading needs only
 * the code (2026-12: marking `user` as here needs a key in a keyed room).
 */
export async function GET(req: Request, ctx: Ctx) {
  if (!roomStoreKind()) return off();
  const code = normalizeRoomCode((await ctx.params).code);
  const q = new URL(req.url).searchParams;
  if (!code) return missing();
  const found = await roomAccess(code, bearerOf(req));
  if (!found) {
    if (rateLimited(`miss:${clientKey(req)}`, 30))
      return json({ error: "Too many tries. Wait a minute." }, { status: 429 });
    return gone(code);
  }
  let room = found.room;
  const user = cleanRoomUser(q.get("user"));
  if (user && found.access !== "none") room = await touch(room, user);
  const since = Number(q.get("since") ?? 0) || 0;
  if (since && since === room.rev && q.get("log") !== "all")
    return json({ code, rev: room.rev, unchanged: true, presence: presenceOf(room) });
  return json({
    ...roomView(room, {
      since,
      all: q.get("log") === "all",
      resolve: ["1", "true"].includes(q.get("resolve") ?? ""),
    }),
    ...ownerFlag(found.access),
  });
}

/**
 * 2026-11: the room's owner closes it (its night, log, hearts and keys are deleted). Another DJ gets 403 (they leave
 * it instead: it only leaves their own list). 2026-12: the owner is whoever holds the OWNER KEY (`Authorization:
 * Bearer`); the body's `{ user }` decides only in a legacy room (no keys).
 */
export async function DELETE(req: Request, ctx: Ctx) {
  if (!roomStoreKind()) return off();
  const code = normalizeRoomCode((await ctx.params).code);
  if (!code) return missing();
  if (rateLimited(`close:${clientKey(req)}`, 20))
    return json({ error: "Too many tries. Wait a minute." }, { status: 429 });
  const body = await readBody(req);
  const user = cleanRoomUser(body?.user);
  const key = bearerOf(req);
  if (!user && !key) return json({ error: "Choose a name first." }, { status: 400 });
  const r = await closeRoom(code, { user, key });
  if (r === null) return gone(code);
  if (r === "forbidden")
    return json({ error: "Only the DJ who made this room can close it." }, { status: 403 });
  return json({ closed: true, code });
}

/**
 * Body: `{ user, ops, since, resolve? }` → the merged room. 2026-12, a keyed room: edits need a key (`Authorization:
 * Bearer`). The one thing a request without a key may send is a join (only `join` ops): it is given a member key,
 * once, as `token` in the answer. A legacy room takes edits as before.
 */
export async function POST(req: Request, ctx: Ctx) {
  if (!roomStoreKind()) return off();
  const code = normalizeRoomCode((await ctx.params).code);
  if (!code) return missing();
  if (rateLimited(`ops:${clientKey(req)}`, 240))
    return json({ error: "Too many edits at once. Wait a moment." }, { status: 429 });
  const body = await readBody(req);
  const user = cleanRoomUser(body?.user);
  if (!body || !user) return json({ error: "Choose a name first." }, { status: 400 });
  const ops = cleanRoomOps(body.ops, parseNightFile);
  if (!ops) return json({ error: "Nothing to change." }, { status: 400 });
  try {
    const found = await roomAccess(code, bearerOf(req));
    if (!found) return gone(code);
    let access = found.access;
    let minted: string | null = null;
    if (access === "none") {
      if (!ops.every((op) => op.type === "join")) return needsKey();
      if (rateLimited(`join:${clientKey(req)}`, 20))
        return json({ error: "Too many tries. Wait a minute." }, { status: 429 });
      const k = await mintMemberKey(code);
      if (k === null) return gone(code);
      if (k === "full")
        return json({ error: "This room is full. Ask its owner to open a new one." }, { status: 409 });
      if (k !== "legacy") {
        minted = k;
        access = "member";
      }
    }
    const room = await applyOps(code, ops, user);
    if (!room) return gone(code);
    const since = Number(body.since ?? 0) || 0;
    return json({
      ...roomView(room, { since, resolve: body.resolve === true }),
      ...ownerFlag(access),
      ...(minted ? { token: minted } : {}),
    });
  } catch (e) {
    return json({ error: (e as Error).message }, { status: 500 });
  }
}
