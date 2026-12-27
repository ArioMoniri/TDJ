import { RoomClient } from "@tdj/core";
import { beforeEach, describe, expect, it } from "vitest";
import { answerJob, startLanRoom, stopLanRoom } from "./roomsLan";
import { handleLocalRoom, type LocalRole, localRoom, localRoomResponse, resetLocalRooms } from "./roomsLocal";

/** a fetch that answers /api/rooms* on this device as `role` (what lan_room.rs passes on) */
const fetchAs =
  (role: LocalRole) =>
  async (input: string, init?: RequestInit): Promise<Response> => {
    const u = new URL(input, "http://lan.test");
    const r = handleLocalRoom({
      method: init?.method ?? "GET",
      path: u.pathname,
      query: u.search.slice(1),
      body: typeof init?.body === "string" ? init.body : undefined,
      role,
    });
    return new Response(JSON.stringify(r.body), { status: r.status });
  };

beforeEach(() => resetLocalRooms());

describe("rooms on the DJ's own device (no server)", () => {
  it("the host makes a room; an editor joins and edits; the host sees it", async () => {
    const { client: host, view } = await RoomClient.create({
      server: "",
      user: "Ana",
      name: "Sunday",
      fetch: fetchAs("host"),
    });
    expect(view.owner).toBe(true);
    expect(view.code).toMatch(/^[A-Z2-9]{6}$/);
    const helper = new RoomClient({ server: "", code: view.code, user: "Ben", fetch: fetchAs("editor") });
    const joined = await helper.join();
    expect(joined.owner).toBeUndefined();
    const renamed = await helper.rename("Sunday milonga", joined.rev);
    expect(renamed.name).toBe("Sunday milonga");
    const seen = await host.get({ since: 0 });
    expect("name" in seen && seen.name).toBe("Sunday milonga");
    expect("presence" in seen && seen.presence).toEqual(expect.arrayContaining(["Ana", "Ben"]));
  });

  it("a floor link only watches and hearts; only the host plays and closes", async () => {
    const { view } = await RoomClient.create({ server: "", user: "Ana", name: "R", fetch: fetchAs("host") });
    const floor = new RoomClient({ server: "", code: view.code, user: "TV", fetch: fetchAs("floor") });
    await expect(floor.join()).rejects.toMatchObject({ status: 403 });
    const body = (o: unknown) => JSON.stringify(o);
    const playing = { songId: "s1", nightId: "n1", title: "El Flete", artist: "D'Arienzo" };
    const asEditor = handleLocalRoom({
      method: "POST",
      path: `/api/rooms/${view.code}/hearts`,
      body: body({ user: "Ben", playing }),
      role: "editor",
    });
    expect(asEditor.status).toBe(403);
    const asHost = handleLocalRoom({
      method: "POST",
      path: `/api/rooms/${view.code}/hearts`,
      body: body({ user: "Ana", playing }),
      role: "host",
    });
    expect(asHost.body.playing).toMatchObject({ songId: "s1" });
    const heart = (dancer: string) =>
      handleLocalRoom({
        method: "POST",
        path: `/api/rooms/${view.code}/hearts`,
        body: body({ heart: { nightId: "n1", songId: "s1", dancer } }),
        role: "floor",
      }).body;
    expect(heart("dancer-aaaa")).toEqual({ counted: true, count: 1 });
    expect(heart("dancer-aaaa")).toEqual({ counted: false, count: 1 });
    expect(heart("dancer-bbbb")).toEqual({ counted: true, count: 2 });
    // the dancer's token is not kept as sent
    expect(JSON.stringify(localRoom(view.code))).not.toContain("dancer-aaaa");
    const counts = handleLocalRoom({ method: "GET", path: `/api/rooms/${view.code}/hearts`, role: "floor" });
    expect(counts.body.hearts).toEqual({ s1: 2 });
    expect(
      handleLocalRoom({ method: "DELETE", path: `/api/rooms/${view.code}`, role: "editor" }).status,
    ).toBe(403);
    expect(handleLocalRoom({ method: "DELETE", path: `/api/rooms/${view.code}`, role: "host" }).status).toBe(
      200,
    );
    const after = handleLocalRoom({ method: "GET", path: `/api/rooms/${view.code}`, role: "floor" });
    expect(after.status).toBe(410);
    expect(after.body.closed).toBe(true);
  });

  it("guests cannot open rooms; unknown codes are 404", () => {
    expect(
      handleLocalRoom({ method: "POST", path: "/api/rooms", body: '{"user":"x"}', role: "editor" }).status,
    ).toBe(403);
    expect(handleLocalRoom({ method: "GET", path: "/api/rooms/ZZZ222", role: "floor" }).status).toBe(404);
  });

  it("answers as a Response for the app's dispatcher", async () => {
    const r = await localRoomResponse(new Request("http://app/api/rooms"));
    expect(await r.json()).toMatchObject({ available: true });
  });
});

describe("the LAN pump (lib/roomsLan.ts)", () => {
  it("a guest job is answered with its role, never as the host", () => {
    const made = handleLocalRoom({
      method: "POST",
      path: "/api/rooms",
      body: '{"user":"Ana"}',
      role: "host",
    });
    const code = made.body.code as string;
    const r = answerJob({
      id: 1,
      method: "DELETE",
      path: `/api/rooms/${code}`,
      query: "",
      body: "",
      role: "editor",
    });
    expect(r.status).toBe(403);
  });

  it("starts the server, answers what it passes on, stops it; a failed start is null and nothing throws", async () => {
    const made = handleLocalRoom({
      method: "POST",
      path: "/api/rooms",
      body: '{"user":"Ana"}',
      role: "host",
    });
    const code = made.body.code as string;
    const calls: string[] = [];
    const answers: { status: number }[] = [];
    let served = false;
    const invoke = async <T>(cmd: string, args?: Record<string, unknown>): Promise<T> => {
      calls.push(cmd);
      if (cmd === "room_lan_start")
        return { code, address: "192.168.1.2:5000", floorUrl: "f", editorUrl: "e", bonjour: true } as T;
      if (cmd === "room_lan_next") {
        if (served) {
          await new Promise((ok) => setTimeout(ok, 5));
          return null as T;
        }
        served = true;
        return { id: 7, method: "GET", path: `/api/rooms/${code}`, query: "", body: "", role: "floor" } as T;
      }
      if (cmd === "room_lan_answer") answers.push(args as { status: number });
      return undefined as T;
    };
    const info = await startLanRoom(code, "R", { invoke });
    expect(info?.floorUrl).toBe("f");
    await new Promise((ok) => setTimeout(ok, 20));
    expect(answers[0]).toMatchObject({ id: 7, status: 200 });
    await stopLanRoom({ invoke });
    expect(calls).toContain("room_lan_stop");
    const failing = async () => {
      throw new Error("no wifi");
    };
    expect(await startLanRoom("ABC234", "x", { invoke: failing as never })).toBeNull();
  });
});
