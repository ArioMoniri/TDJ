/**
 * 2026-12 — the DJ's side of room keys, against the real routes (the memory store): the key the server mints is
 * kept in this browser's `tdj-rooms-v1` beside the room, sent with the DJ's edits and the close, and decides who
 * owns the room (a name no longer does). What a Floor screen or a dancer does never reads it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const kv = new Map<string, string>();
const sent: Array<{ url: string; method: string; auth: string | null }> = [];
vi.stubGlobal("localStorage", {
  getItem: (k: string) => kv.get(k) ?? null,
  setItem: (k: string, v: string) => void kv.set(k, v),
  removeItem: (k: string) => void kv.delete(k),
});
vi.mock("@/lib/server/db", () => ({ dbEnabled: () => false, dynamoDoc: async () => ({}) }));
const rooms = await import("@/app/api/rooms/route");
const room = await import("@/app/api/rooms/[code]/route");
const hearts = await import("@/app/api/rooms/[code]/hearts/route");
/** the page's own origin: the routes themselves */
vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
  const u = new URL(input, "http://tdj.test");
  const req = new Request(u, init as RequestInit);
  sent.push({ url: u.pathname, method: req.method, auth: req.headers.get("authorization") });
  const m = /^\/api\/rooms(?:\/([^/]+))?(\/hearts)?$/.exec(u.pathname);
  if (!m) return new Response("{}", { status: 404 });
  const ctx = { params: Promise.resolve({ code: m[1] ?? "" }) };
  const h = m[2] ? hearts : m[1] ? room : rooms;
  const f = (h as unknown as Record<string, (r: Request, c: typeof ctx) => Promise<Response>>)[req.method]!;
  return f(req, ctx);
});
const { useRooms, roomClient } = await import("./rooms");
const { RoomClient } = await import("@tdj/core");

const saved = () =>
  JSON.parse(kv.get("tdj-rooms-v1") ?? "{}") as {
    rooms: Array<{ code: string; token?: string; owner?: boolean }>;
  };

describe("the DJ's room keys on this device", () => {
  beforeEach(() => {
    useRooms.getState().leave();
    kv.clear();
    sent.length = 0;
    (globalThis as { __tdjRoomStore?: unknown }).__tdjRoomStore = undefined;
    useRooms.setState({ rooms: [], user: "", active: null, info: null });
  });

  it("making a room keeps its owner key in tdj-rooms-v1; edits and the close carry it; the name decides nothing", async () => {
    useRooms.getState().setUser("Ana");
    expect(await useRooms.getState().create("Milonga", false)).toBe(true);
    const code = useRooms.getState().active!.code;
    const mine = saved().rooms.find((r) => r.code === code)!;
    expect(mine.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(mine.owner).toBe(true);
    expect(useRooms.getState().info!.owner).toBe(true);
    expect(roomClient()!.token).toBe(mine.token);
    // the app's state never shows the key outside the room's own entry
    expect(JSON.stringify(useRooms.getState().info)).not.toContain(mine.token!);
    await useRooms.getState().rename("Práctica");
    expect(useRooms.getState().info!.name).toBe("Práctica");
    expect(sent.at(-1)).toMatchObject({ method: "POST", auth: `Bearer ${mine.token}` });
    // the key survives the entry being refreshed
    expect(saved().rooms.find((r) => r.code === code)!.token).toBe(mine.token);

    // another device types the owner's name: it joins as a member and cannot close the room
    const impostor = new RoomClient({ server: "", code, user: "Ana" });
    const v = await impostor.join();
    expect(v.owner).toBe(false);
    expect(impostor.token).not.toBe(mine.token);
    await expect(impostor.close()).rejects.toMatchObject({ status: 403 });

    // the owner closes it from this device
    expect(await useRooms.getState().close()).toBe(true);
    expect(sent.at(-1)).toMatchObject({ method: "DELETE", auth: `Bearer ${mine.token}` });
    expect(saved().rooms.find((r) => r.code === code)).toBeUndefined();
    await expect(impostor.get()).rejects.toMatchObject({ status: 410 });
  });

  it("joining keeps a member key; the room is not this DJ's to close even under the owner's name", async () => {
    const made = await RoomClient.create({ server: "", user: "Ana", name: "Milonga" });
    useRooms.getState().setUser("Ana"); // the same name as the DJ who made it, on another device
    expect(await useRooms.getState().join(made.client.code)).toBe(true);
    const ref = saved().rooms.find((r) => r.code === made.client.code)!;
    expect(ref.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(ref.token).not.toBe(made.client.token);
    expect(ref.owner).toBe(false);
    expect(useRooms.getState().info!.owner).toBe(false);
    // coming back uses the kept key: no new one is minted
    useRooms.getState().leave();
    expect(await useRooms.getState().join(made.client.code)).toBe(true);
    expect(saved().rooms.find((r) => r.code === made.client.code)!.token).toBe(ref.token);
  });

  it("a room without keys (made by an older app): the old rules, nothing kept", async () => {
    const r = await rooms.POST(
      new Request("http://tdj.test/api/rooms", {
        method: "POST",
        body: JSON.stringify({ user: "Ana", name: "Old" }),
      }),
    );
    const code = ((await r.json()) as { code: string }).code;
    useRooms.getState().setUser("Ana");
    expect(await useRooms.getState().join(code)).toBe(true);
    const ref = saved().rooms.find((x) => x.code === code)!;
    expect(ref.token).toBeUndefined();
    expect(ref.owner).toBe(true); // (the name that made it, as before)
    expect(useRooms.getState().info!.owner).toBe(true);
    expect(sent.every((s) => s.auth === null)).toBe(true);
    expect(await useRooms.getState().close()).toBe(true);
  });

  it("the Floor screen's read and a dancer's heart send no key, even on the DJ's own device", async () => {
    useRooms.getState().setUser("Ana");
    await useRooms.getState().create("Milonga", false);
    const code = useRooms.getState().active!.code;
    await roomClient()!.playing({ songId: "s1", nightId: "n1", title: "Malena", artist: "Troilo" });
    expect(sent.at(-1)!.auth).toMatch(/^Bearer /);
    sent.length = 0;
    const { watchFloor } = await import("./floorBus");
    const stop = watchFloor(() => {}, { room: { server: "", code }, visibility: null });
    await new Promise((r) => setTimeout(r, 20));
    stop();
    await RoomClient.hearts("", code);
    const h = await RoomClient.heart("", code, { nightId: "n1", songId: "s1", dancer: "dancer-0001" });
    expect(h).toEqual({ counted: true, count: 1 });
    expect(sent.length).toBeGreaterThanOrEqual(3);
    expect(sent.every((s) => s.url.endsWith("/hearts") && s.auth === null)).toBe(true);
  });
});
