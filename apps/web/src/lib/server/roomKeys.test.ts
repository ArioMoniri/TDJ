/**
 * 2026-12 — room keys (capability tokens), against the fake DynamoDB and the memory store, at the store and through
 * the routes. The six-character code and a self-typed name used to be the whole capability, and closing compared
 * the request's `user` with `createdBy`. Now a keyed room takes edits, the close and the playing song only with a
 * key the server minted (only its hash is kept), the close only with the OWNER key; reading, the Floor screen and
 * dancer hearts still need the code alone. A legacy room (no keys) keeps the old rules until it expires.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDynamo } from "../../../test/fakeDynamo";

let fake = fakeDynamo();
let dynamo = true;
vi.mock("./db", () => ({
  dbEnabled: () => dynamo,
  dynamoDoc: async () => fake.doc,
}));
const store = await import("./rooms");
const rooms = await import("@/app/api/rooms/route");
const room = await import("@/app/api/rooms/[code]/route");
const hearts = await import("@/app/api/rooms/[code]/hearts/route");

let ip = 0;
/** a request from its own address (the routes' rate limits are per address) */
const req = (path: string, o: { method?: string; body?: unknown; key?: string | null } = {}) =>
  new Request(`http://tdj.test${path}`, {
    method: o.method ?? (o.body ? "POST" : "GET"),
    headers: {
      "x-real-ip": `10.0.${Math.floor(ip / 250)}.${ip++ % 250}`,
      ...(o.body ? { "content-type": "application/json" } : {}),
      ...(o.key ? { authorization: `Bearer ${o.key}` } : {}),
    },
    ...(o.body ? { body: JSON.stringify(o.body) } : {}),
  });
// biome-ignore lint/suspicious/noExplicitAny: the routes' JSON answers, read loosely by the assertions
type Body = Record<string, any>;
const ctx = (code: string) => ({ params: Promise.resolve({ code }) });
const json = async (r: Response) => ({ status: r.status, body: (await r.json()) as Body });
const playing = { songId: "s1", nightId: "n1", title: "Gallo ciego", artist: "Pugliese" };
const rename = (name: string, base: number) => [{ type: "rename", name, base }];

for (const kind of ["dynamo", "memory"] as const)
  describe(`room keys (${kind})`, () => {
    beforeEach(() => {
      fake = fakeDynamo();
      dynamo = kind === "dynamo";
      (globalThis as { __tdjRoomStore?: unknown }).__tdjRoomStore = undefined;
      process.env.TDJ_DB_TABLE = "tdj-test";
    });
    afterEach(() => {
      delete process.env.TDJ_DB_TABLE;
    });
    const stored = (code: string): Record<string, unknown> =>
      kind === "dynamo"
        ? fake.table.get(`room#${code}`)!
        : (
            globalThis as unknown as { __tdjRoomStore: { rooms: Map<string, Record<string, unknown>> } }
          ).__tdjRoomStore.rooms.get(code)!;

    describe("the store", () => {
      it("a keyed room: the owner key is answered once and only its hash is kept, outside the room", async () => {
        const { room: r, key } = await store.newKeyedRoom({ name: "Milonga", by: "Ana", night: null });
        expect(key).toMatch(/^[A-Za-z0-9_-]{32}$/);
        const item = stored(r.code);
        expect(
          JSON.stringify([...Object.entries(item)].map(([k, v]) => [k, v instanceof Set ? [...v] : v])),
        ).not.toContain(key);
        expect(typeof item.own).toBe("string");
        expect(JSON.stringify(item.room)).not.toContain(String(item.own));
        expect((await store.roomAccess(r.code, key))!.access).toBe("owner");
        expect((await store.roomAccess(r.code, null))!.access).toBe("none");
        expect((await store.roomAccess(r.code, "x".repeat(32)))!.access).toBe("none");
        // a key of another room is nothing here
        const other = await store.newKeyedRoom({ name: "Other", by: "Ana", night: null });
        expect((await store.roomAccess(r.code, other.key))!.access).toBe("none");
        expect(await store.roomAccess("ZZZZZZ", key)).toBeNull();
      });

      it("member keys: minted per join, hashed, survive room edits; a member is not the owner", async () => {
        const { room: r, key } = await store.newKeyedRoom({ name: "Milonga", by: "Ana", night: null });
        const [a, b] = await Promise.all([store.mintMemberKey(r.code), store.mintMemberKey(r.code)]);
        expect(a).not.toBe(b);
        expect((await store.roomAccess(r.code, a as string))!.access).toBe("member");
        expect((await store.roomAccess(r.code, b as string))!.access).toBe("member");
        const set = stored(r.code).mtok as Set<string>;
        expect([...set]).toHaveLength(2);
        expect([...set]).not.toContain(a);
        // an edit of the room, the playing song and a heart overwrite none of them
        await store.applyOps(
          r.code,
          [{ type: "join" }, { type: "rename", name: "Práctica", base: r.rev }],
          "Ben",
        );
        await store.setPlaying(r.code, "Ben", { ...playing, at: "2026-12-01T22:00:00Z" }, a as string);
        await store.heartSong(r.code, { nightId: "n1", songId: "s1", dancer: "dancer-0001" });
        expect((await store.roomAccess(r.code, key))!.access).toBe("owner");
        expect((await store.roomAccess(r.code, a as string))!.access).toBe("member");
        expect((await store.getRoom(r.code))!.name).toBe("Práctica");
        // what the app sees of a room never holds a key or a hash
        const seen = JSON.stringify(await store.getRoom(r.code));
        for (const secret of [key, a, b, stored(r.code).own, ...set])
          expect(seen).not.toContain(String(secret));
        expect(await store.mintMemberKey("ZZZZZZ")).toBeNull();
      });

      it("the room holds a bounded number of member keys", async () => {
        const { room: r } = await store.newKeyedRoom({ name: "Milonga", by: "Ana", night: null });
        const item = stored(r.code);
        item.mtok = new Set(Array.from({ length: store.ROOM_MEMBER_KEYS_MAX }, (_, i) => `hash-${i}`));
        expect(await store.mintMemberKey(r.code)).toBe("full");
      });

      it("closing: the owner key and nothing else — not a member's key, not the owner's name", async () => {
        const { room: r, key } = await store.newKeyedRoom({ name: "Milonga", by: "Ana", night: null });
        const member = (await store.mintMemberKey(r.code)) as string;
        expect(await store.closeRoom(r.code, "Ana")).toBe("forbidden");
        expect(await store.closeRoom(r.code, { user: "Ana" })).toBe("forbidden");
        expect(await store.closeRoom(r.code, { user: "Ana", key: member })).toBe("forbidden");
        expect(await store.closeRoom(r.code, { user: "Ana", key: "x".repeat(32) })).toBe("forbidden");
        expect(await store.getRoom(r.code)).not.toBeNull();
        // the owner key closes it whatever name the request carries
        expect(await store.closeRoom(r.code, { user: "Somebody", key })).toBe("closed");
        expect(await store.getRoom(r.code)).toBeNull();
        expect(await store.closedBy(r.code)).toBe("Ana");
        if (kind === "dynamo") expect(fake.table.has(`room#${r.code}`)).toBe(false); // its keys went with it
      });

      it("the playing song: a key in a keyed room (a name in it is not enough)", async () => {
        const { room: r, key } = await store.newKeyedRoom({ name: "Milonga", by: "Ana", night: null });
        const p = { ...playing, at: "2026-12-01T22:00:00Z" };
        expect(await store.setPlaying(r.code, "Ana", p)).toBe("forbidden");
        expect(await store.setPlaying(r.code, "Ana", p, "x".repeat(32))).toBe("forbidden");
        expect((await store.getRoom(r.code))!.playing).toBeNull();
        const ok = await store.setPlaying(r.code, "Ana", p, key);
        expect(ok && ok !== "forbidden" && ok.playing?.songId).toBe("s1");
      });

      it("a legacy room (no keys) keeps the old rules, and is never given keys", async () => {
        const r = await store.newRoom({ name: "Old", by: "Ana", night: null });
        expect(stored(r.code).own).toBeUndefined();
        expect((await store.roomAccess(r.code, null))!.access).toBe("legacy");
        expect((await store.roomAccess(r.code, "x".repeat(32)))!.access).toBe("legacy");
        expect(await store.mintMemberKey(r.code)).toBe("legacy");
        expect(stored(r.code).mtok).toBeUndefined();
        await store.applyOps(r.code, [{ type: "join" }], "Ben");
        const p = { ...playing, at: "2026-12-01T22:00:00Z" };
        expect(await store.setPlaying(r.code, "Nobody", p)).toBe("forbidden");
        expect(await store.setPlaying(r.code, "Ben", p)).not.toBe("forbidden");
        expect(await store.closeRoom(r.code, { user: "Ben", key: "x".repeat(32) })).toBe("forbidden");
        expect(await store.closeRoom(r.code, "Ana")).toBe("closed");
      });
    });

    describe("the routes", () => {
      const create = async (body: Record<string, unknown>) =>
        json(await rooms.POST(req("/api/rooms", { body: { user: "Ana", name: "Milonga", ...body } })));

      it("a room made by an app that keeps keys: the owner key once, then never again", async () => {
        const made = await create({ keys: 1 });
        expect(made.status).toBe(201);
        expect(made.body.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
        expect(made.body.owner).toBe(true);
        const code = made.body.code as string;
        const read = await json(await room.GET(req(`/api/rooms/${code}?since=0&log=all`), ctx(code)));
        expect(read.status).toBe(200);
        expect(JSON.stringify(read.body)).not.toContain(made.body.token);
        expect(read.body.token).toBeUndefined();
        expect(read.body.owner).toBeUndefined(); // (no key sent: the view says nothing about ownership)
        const mine = await json(
          await room.GET(req(`/api/rooms/${code}?since=0`, { key: made.body.token }), ctx(code)),
        );
        expect(mine.body.owner).toBe(true);
      });

      it("edits need a key; a join without one is given a member key; a join cannot smuggle an edit", async () => {
        const made = await create({ keys: 1 });
        const code = made.body.code as string;
        const post = (body: unknown, key?: string | null) =>
          room.POST(req(`/api/rooms/${code}`, { body, key }), ctx(code)).then(json);
        // the code and a name are no longer enough
        const anon = await post({ user: "Ana", ops: rename("Hijacked", 1), since: 0 });
        expect(anon.status).toBe(401);
        expect(anon.body.key).toBe(true);
        const forged = await post({ user: "Ana", ops: rename("Hijacked", 1), since: 0 }, "x".repeat(32));
        expect(forged.status).toBe(401);
        const smuggled = await post({
          user: "Ben",
          ops: [{ type: "join" }, ...rename("Hijacked", 1)],
          since: 0,
        });
        expect(smuggled.status).toBe(401);
        expect((await store.getRoom(code))!.name).toBe("Milonga");
        expect((await store.getRoom(code))!.members.Ben).toBeUndefined();
        // joining: a member key, once
        const joined = await post({ user: "Ben", ops: [{ type: "join" }], since: 0 });
        expect(joined.status).toBe(200);
        expect(joined.body.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
        expect(joined.body.owner).toBe(false);
        const again = await post({ user: "Ben", ops: [{ type: "join" }], since: 0 }, joined.body.token);
        expect(again.status).toBe(200);
        expect(again.body.token).toBeUndefined();
        // the member edits; so does the owner
        const edit = await post(
          { user: "Ben", ops: rename("Práctica", joined.body.rev), since: 0 },
          joined.body.token,
        );
        expect(edit.status).toBe(200);
        expect(edit.body.name).toBe("Práctica");
        expect(edit.body.owner).toBe(false);
        const own = await post(
          { user: "Ana", ops: rename("Milonga 2", edit.body.rev), since: 0 },
          made.body.token,
        );
        expect(own.body.owner).toBe(true);
        expect(JSON.stringify(own.body)).not.toContain(made.body.token);
      });

      it("closing: only the owner key (a member who types the owner's name gets 403)", async () => {
        const made = await create({ keys: 1 });
        const code = made.body.code as string;
        const joined = await json(
          await room.POST(
            req(`/api/rooms/${code}`, { body: { user: "Ben", ops: [{ type: "join" }] } }),
            ctx(code),
          ),
        );
        const del = (o: { user?: string; key?: string | null }) =>
          room
            .DELETE(
              req(`/api/rooms/${code}`, { method: "DELETE", body: { user: o.user }, key: o.key }),
              ctx(code),
            )
            .then(json);
        expect((await del({ user: "Ana" })).status).toBe(403);
        expect((await del({ user: "Ana", key: joined.body.token })).status).toBe(403);
        expect((await del({ user: "Ana", key: "x".repeat(32) })).status).toBe(403);
        expect(await store.getRoom(code)).not.toBeNull();
        const closed = await del({ user: "Ana", key: made.body.token });
        expect(closed.status).toBe(200);
        expect(closed.body).toEqual({ closed: true, code });
        const after = await json(await room.GET(req(`/api/rooms/${code}`), ctx(code)));
        expect(after.status).toBe(410);
        expect(after.body.by).toBe("Ana");
      });

      it("the Floor screen and dancer hearts are read-only: the code alone, no key; the booth's playing song needs one", async () => {
        const made = await create({ keys: 1 });
        const code = made.body.code as string;
        const say = (key?: string | null) =>
          hearts
            .POST(
              req(`/api/rooms/${code}/hearts`, {
                body: {
                  user: "Ana",
                  playing: { ...playing, screen: { v: 1, kind: "song", title: "Gallo ciego" } },
                },
                key,
              }),
              ctx(code),
            )
            .then(json);
        // a viewer (or anyone with the code) cannot say what plays, or wipe the screen
        expect((await say()).status).toBe(403);
        expect((await say("x".repeat(32))).status).toBe(403);
        const t0 = Date.now();
        const said = await say(made.body.token);
        expect(said.status).toBe(200);
        expect(said.body.now).toBeGreaterThanOrEqual(t0);
        expect(said.body.now).toBeLessThanOrEqual(Date.now());
        // the screen reads it with the code alone, and the answer carries the server's clock, no key, no hash
        const seen = await json(await hearts.GET(req(`/api/rooms/${code}/hearts`), ctx(code)));
        expect(seen.status).toBe(200);
        expect(seen.body.screen).toMatchObject({ kind: "song", title: "Gallo ciego" });
        expect(seen.body.playing.songId).toBe("s1");
        expect(typeof seen.body.now).toBe("number");
        expect(JSON.stringify(seen.body)).not.toContain(made.body.token);
        // a dancer's heart: no key either
        const heart = await json(
          await hearts.POST(
            req(`/api/rooms/${code}/hearts`, {
              body: { heart: { nightId: "n1", songId: "s1", dancer: "dancer-0001" } },
            }),
            ctx(code),
          ),
        );
        expect(heart.body).toEqual({ counted: true, count: 1 });
        const counts = await json(await hearts.GET(req(`/api/rooms/${code}/hearts?night=n1`), ctx(code)));
        expect(counts.body.hearts).toEqual({ s1: 1 });
        // …and the room itself is still readable with the code (the rooms page of a DJ who has not joined)
        expect((await json(await room.GET(req(`/api/rooms/${code}`), ctx(code)))).status).toBe(200);
      });

      it("presence: a name is marked as here only with a key (a keyed room)", async () => {
        const made = await create({ keys: 1 });
        const code = made.body.code as string;
        await room.GET(req(`/api/rooms/${code}?user=Ghost`), ctx(code));
        expect((await store.getRoom(code))!.members.Ghost).toBeUndefined();
        await room.GET(req(`/api/rooms/${code}?user=Ana2`, { key: made.body.token }), ctx(code));
        expect((await store.getRoom(code))!.members.Ana2).toBeDefined();
      });

      it("the grace path: an older app (no `keys`) makes a legacy room and everything it does still works", async () => {
        const made = await create({});
        expect(made.status).toBe(201);
        expect(made.body.token).toBeUndefined();
        expect(made.body.owner).toBeUndefined();
        const code = made.body.code as string;
        const post = (body: unknown) => room.POST(req(`/api/rooms/${code}`, { body }), ctx(code)).then(json);
        const joined = await post({ user: "Ben", ops: [{ type: "join" }], since: 0 });
        expect(joined.status).toBe(200);
        expect(joined.body.token).toBeUndefined();
        expect(
          (await post({ user: "Ben", ops: rename("Práctica", joined.body.rev), since: 0 })).body.name,
        ).toBe("Práctica");
        const said = await json(
          await hearts.POST(req(`/api/rooms/${code}/hearts`, { body: { user: "Ben", playing } }), ctx(code)),
        );
        expect(said.status).toBe(200);
        const del = (user: string) =>
          room.DELETE(req(`/api/rooms/${code}`, { method: "DELETE", body: { user } }), ctx(code)).then(json);
        expect((await del("Ben")).status).toBe(403);
        expect((await del("Ana")).status).toBe(200);
      });

      it("an older app in a keyed room: it can join and read, its edits are refused with a reason", async () => {
        const made = await create({ keys: 1 });
        const code = made.body.code as string;
        const post = (body: unknown) => room.POST(req(`/api/rooms/${code}`, { body }), ctx(code)).then(json);
        expect((await post({ user: "Old", ops: [{ type: "join" }], since: 0 })).status).toBe(200);
        const edit = await post({ user: "Old", ops: rename("x", 2), since: 0 });
        expect(edit.status).toBe(401);
        expect(edit.body.error).toMatch(/update T-DJ/i);
        expect(
          (await json(await room.GET(req(`/api/rooms/${code}?since=0&user=Old`), ctx(code)))).status,
        ).toBe(200);
      });

      it("preflight lets the key's header through", async () => {
        const r = room.OPTIONS();
        expect(r.headers.get("access-control-allow-headers")).toMatch(/authorization/i);
      });
    });
  });
