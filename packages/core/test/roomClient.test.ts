/**
 * 2026-12 — room keys in the room client: the server mints a key when a room is made (the owner's) and when a device
 * first joins (a member's); the client keeps it and sends it as a bearer header with edits, the close and the
 * booth's playing song. The read-only side (a Floor screen, a dancer's heart) never carries one. A server from
 * before keys answers none, and the client then behaves exactly as it did.
 */
import { describe, expect, it } from "vitest";
import { RoomClient, RoomError } from "../src";

type Call = { url: string; method: string; auth: string | null; body: Record<string, unknown> | null };
const view = (extra: Record<string, unknown> = {}) => ({
  code: "ABC234",
  name: "Milonga",
  createdAt: "2026-12-01T20:00:00Z",
  createdBy: "Ana",
  rev: 1,
  slots: [],
  night: null,
  log: [],
  presence: ["Ana"],
  ...extra,
});
/** a fake server: `answer` decides each response */
function server(answer: (c: Call) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const fetch = async (url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers);
    const c: Call = {
      url,
      method: init?.method ?? "GET",
      auth: h.get("authorization"),
      body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null,
    };
    calls.push(c);
    const a = answer(c);
    return new Response(JSON.stringify(a.body), { status: a.status ?? 200 });
  };
  return { calls, fetch };
}

describe("room keys in the client", () => {
  it("creating a room says it keeps keys, and holds the owner key the server answers", async () => {
    const s = server(() => ({ status: 201, body: view({ token: "o".repeat(32), owner: true }) }));
    const kept: Array<[string | null, boolean]> = [];
    const { client } = await RoomClient.create({
      server: "https://tdj.example",
      user: "Ana",
      name: "Milonga",
      fetch: s.fetch,
      onToken: (t, o) => kept.push([t, o]),
    });
    expect(s.calls[0]!.body).toMatchObject({ user: "Ana", keys: 1 });
    expect(s.calls[0]!.auth).toBeNull();
    expect(client.token).toBe("o".repeat(32));
    expect(client.owner).toBe(true);
    // every edit, the close and the playing song carry it
    await client.rename("Práctica", 1);
    await client.playing(null);
    await client.close();
    expect(s.calls.slice(1).map((c) => c.auth)).toEqual(Array(3).fill(`Bearer ${"o".repeat(32)}`));
    expect(s.calls[3]!.method).toBe("DELETE");
    expect(kept).toEqual([]); // (the key came with the room: the caller reads it from the view / the client)
  });

  it("the first join is given a member key: kept, told to the app, sent from then on", async () => {
    const s = server((c) => ({
      body: c.auth ? view({ owner: false }) : view({ token: "m".repeat(32), owner: false }),
    }));
    const kept: Array<[string | null, boolean]> = [];
    const c = new RoomClient({
      server: "",
      code: "abc234",
      user: "Ben",
      fetch: s.fetch,
      onToken: (t, o) => kept.push([t, o]),
    });
    expect(c.token).toBeNull();
    await c.join();
    expect(s.calls[0]!.auth).toBeNull();
    expect(c.token).toBe("m".repeat(32));
    expect(c.owner).toBe(false);
    expect(kept).toEqual([["m".repeat(32), false]]);
    await c.send([{ type: "rename", name: "x", base: 1 }]);
    await c.get({ since: 1 });
    expect(s.calls[1]!.auth).toBe(`Bearer ${"m".repeat(32)}`);
    expect(s.calls[2]!.auth).toBe(`Bearer ${"m".repeat(32)}`);
    // a second join mints nothing new
    await c.join();
    expect(kept).toHaveLength(1);
  });

  it("a key kept from an earlier visit is sent at once", async () => {
    const s = server(() => ({ body: view({ owner: false }) }));
    const c = new RoomClient({
      server: "",
      code: "ABC234",
      user: "Ben",
      fetch: s.fetch,
      token: "k".repeat(32),
    });
    await c.join();
    expect(s.calls[0]!.auth).toBe(`Bearer ${"k".repeat(32)}`);
  });

  it("a member whose key the server no longer knows joins again once and sends the edit again", async () => {
    const good = `Bearer ${"n".repeat(32)}`;
    const s = server((c) => {
      const ops = (c.body?.ops ?? []) as Array<{ type: string }>;
      if (c.auth === good) return { body: view({ owner: false }) };
      if (!c.auth && ops.every((o) => o.type === "join")) return { body: view({ token: "n".repeat(32) }) };
      return { status: 401, body: { error: "Join this room again to edit it.", key: true } };
    });
    const kept: Array<string | null> = [];
    const c = new RoomClient({
      server: "",
      code: "ABC234",
      user: "Ben",
      fetch: s.fetch,
      token: "stale".repeat(6),
      onToken: (t) => kept.push(t),
    });
    await c.send([{ type: "rename", name: "x", base: 1 }]);
    expect(s.calls.map((x) => [x.auth, ((x.body?.ops ?? []) as Array<{ type: string }>)[0]?.type])).toEqual([
      [`Bearer ${"stale".repeat(6)}`, "rename"],
      [null, "join"],
      [good, "rename"],
    ]);
    expect(kept).toEqual([null, "n".repeat(32)]);
    expect(c.token).toBe("n".repeat(32));
  });

  it("an owner key is never traded for a member key; a refusal that joining cannot mend is thrown", async () => {
    const s = server(() => ({ status: 401, body: { error: "no" } }));
    const owner = new RoomClient({
      server: "",
      code: "ABC234",
      user: "Ana",
      fetch: s.fetch,
      token: "o".repeat(32),
      owner: true,
    });
    await expect(owner.send([{ type: "rename", name: "x", base: 1 }])).rejects.toMatchObject({ status: 401 });
    expect(s.calls).toHaveLength(1);
    expect(owner.token).toBe("o".repeat(32));
    // a device without a key whose join is refused: one try, no loop
    const s2 = server(() => ({ status: 401, body: { error: "no" } }));
    const guest = new RoomClient({ server: "", code: "ABC234", user: "Ben", fetch: s2.fetch });
    await expect(guest.join()).rejects.toBeInstanceOf(RoomError);
    expect(s2.calls).toHaveLength(1);
    // an edit without a key: one join is tried, it mints nothing, the refusal stands
    const s3 = server((c) => {
      const ops = (c.body?.ops ?? []) as Array<{ type: string }>;
      return ops[0]?.type === "join" ? { body: view() } : { status: 401, body: { error: "no" } };
    });
    const old = new RoomClient({ server: "", code: "ABC234", user: "Ben", fetch: s3.fetch });
    await expect(old.send([{ type: "rename", name: "x", base: 1 }])).rejects.toMatchObject({ status: 401 });
    expect(s3.calls).toHaveLength(2);
  });

  it("the read-only side never carries a key: the Floor screen's read and a dancer's heart", async () => {
    const s = server(() => ({ body: { playing: null, hearts: {}, now: 1234 } }));
    const r = await RoomClient.hearts("https://tdj.example", "ABC234", "n1", s.fetch);
    expect(r.now).toBe(1234);
    await RoomClient.heart(
      "https://tdj.example",
      "ABC234",
      { nightId: "n1", songId: "s1", dancer: "dancer-0001" },
      s.fetch,
    );
    expect(s.calls.map((c) => c.auth)).toEqual([null, null]);
    expect(s.calls[1]!.body).toEqual({ heart: { nightId: "n1", songId: "s1", dancer: "dancer-0001" } });
    // …and a DJ's own read of the counts (a GET) does not need one either
    const c = new RoomClient({
      server: "",
      code: "ABC234",
      user: "Ana",
      fetch: s.fetch,
      token: "k".repeat(32),
    });
    await c.hearts("n1");
    expect(s.calls[2]!.auth).toBeNull();
  });

  it("a server from before keys: nothing is kept, nothing is sent, everything works as it did", async () => {
    const s = server(() => ({ body: view() }));
    const { client } = await RoomClient.create({ server: "", user: "Ana", name: "Milonga", fetch: s.fetch });
    await client.join();
    await client.send([{ type: "rename", name: "x", base: 1 }]);
    await client.close();
    expect(client.token).toBeNull();
    expect(client.owner).toBe(false);
    expect(s.calls.map((c) => c.auth)).toEqual([null, null, null, null]);
    expect(s.calls[3]!.body).toEqual({ user: "Ana" });
  });

  it("every request has a deadline (the booth never waits on a room for ever)", async () => {
    let signal: AbortSignal | null | undefined;
    const c = new RoomClient({
      server: "",
      code: "ABC234",
      user: "Ana",
      fetch: async (_u, init) => {
        signal = init?.signal;
        return new Response("{}");
      },
    });
    await c.playing(null);
    expect(signal).toBeInstanceOf(AbortSignal);
  });
});
