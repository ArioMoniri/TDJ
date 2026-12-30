/**
 * 2026-12 — the remote Floor screen's read of the room and the Booth's side of it. The read used to fire every
 * second whatever happened: no in-flight check, no backoff, no pause while hidden, and a late answer could replace a
 * newer one. And the Booth's request must never be something playback waits on.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FloorState } from "./floor";
import {
  FLOOR_SAY_TIMEOUT_MS,
  floorPollDelay,
  type PageVisibility,
  pollFloor,
  startFloorBroadcast,
  watchFloor,
} from "./floorBus";
import { serverClock } from "./serverClock";

const screen = (title: string, o: Record<string, unknown> = {}) => ({
  v: 1,
  kind: "song",
  title,
  positionSec: 30,
  lengthSec: 180,
  playing: true,
  at: 1000,
  ...o,
});
type Pending = {
  url: string;
  init: RequestInit | undefined;
  answer: (body: unknown, status?: number) => void;
  fail: () => void;
};
/** a fetch whose answers the test gives, in any order */
function slowFetch() {
  const calls: Pending[] = [];
  const f = ((url: string, init?: RequestInit) =>
    new Promise<Response>((res, rej) => {
      calls.push({
        url,
        init,
        answer: (body, status = 200) => res(new Response(JSON.stringify(body), { status })),
        fail: () => rej(new Error("offline")),
      });
    })) as unknown as typeof fetch;
  return { calls, f };
}
function page(hidden = false) {
  const subs = new Set<() => void>();
  const v: PageVisibility & { set: (h: boolean) => void; subs: Set<() => void> } = {
    subs,
    hidden: () => hidden,
    onChange: (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    set: (h) => {
      hidden = h;
      for (const f of subs) f();
    },
  };
  return v;
}
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1_000_000);
});
afterEach(() => {
  vi.useRealTimers();
});

describe("pollFloor: the remote Floor screen's guarded read", () => {
  const url = "https://tdj.example/api/rooms/ABC234/hearts";

  it("read-only: a GET of the room's hearts with the code alone — no key, no body", async () => {
    const { calls, f } = slowFetch();
    const stop = watchFloor(() => {}, {
      room: { server: "https://tdj.example/", code: "ABC234" },
      fetch: f,
      visibility: null,
    });
    await tick(0);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(url);
    const init = calls[0]!.init ?? {};
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(new Headers(init.headers).get("authorization")).toBeNull();
    stop();
  });

  it("one request at a time: a slow answer is never asked for twice", async () => {
    const { calls, f } = slowFetch();
    const seen: Array<FloorState | null> = [];
    const stop = pollFloor((s) => seen.push(s), { url, fetch: f, visibility: null, timeoutMs: 60_000 });
    await tick(0);
    expect(calls).toHaveLength(1);
    await tick(5000); // five of the old one-second beats
    expect(calls).toHaveLength(1);
    calls[0]!.answer({ screen: screen("A") });
    await tick(0);
    expect(seen.map((s) => s?.title)).toEqual(["A"]);
    expect(calls).toHaveLength(1);
    await tick(999);
    expect(calls).toHaveLength(1);
    await tick(1);
    expect(calls).toHaveLength(2); // the next read: one second after the answer
    stop();
  });

  it("backoff: each failure doubles the wait up to the cap; a good answer brings it back", async () => {
    expect([0, 1, 2, 3, 4, 5, 6, 99].map((n) => floorPollDelay(n))).toEqual([
      1000, 2000, 4000, 8000, 16_000, 30_000, 30_000, 30_000,
    ]);
    const { calls, f } = slowFetch();
    const seen: Array<FloorState | null> = [];
    const stop = pollFloor((s) => seen.push(s), { url, fetch: f, visibility: null });
    await tick(0);
    calls[0]!.fail(); // the network
    await tick(1999);
    expect(calls).toHaveLength(1);
    await tick(1);
    expect(calls).toHaveLength(2);
    calls[1]!.answer({ error: "Too many" }, 429); // a refusal counts
    await tick(3999);
    expect(calls).toHaveLength(2);
    await tick(1);
    expect(calls).toHaveLength(3);
    calls[2]!.answer("<html>a captive portal</html>", 200); // an answer that is not a room's counts too
    await tick(7999);
    expect(calls).toHaveLength(3);
    await tick(1);
    expect(calls).toHaveLength(4);
    calls[3]!.answer({ screen: screen("A") });
    await tick(999);
    expect(calls).toHaveLength(4);
    await tick(1);
    expect(calls).toHaveLength(5); // back to every second
    // a failed read never blanks the screen: only the good answer was shown
    expect(seen.map((s) => s?.title)).toEqual(["A"]);
    stop();
  });

  it("a request that never answers is given up, counted as a failure, and the next one is asked", async () => {
    const { calls, f } = slowFetch();
    const stop = pollFloor(() => {}, { url, fetch: f, visibility: null, timeoutMs: 8000 });
    await tick(0);
    expect(calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
    await tick(7999);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.init!.signal!.aborted).toBe(false);
    await tick(1);
    expect(calls[0]!.init!.signal!.aborted).toBe(true);
    await tick(2000); // one failure: 2 s
    expect(calls).toHaveLength(2);
    stop();
  });

  it("hidden: no read while the page is hidden; coming back reads at once", async () => {
    const { calls, f } = slowFetch();
    const vis = page(true);
    const stop = pollFloor(() => {}, { url, fetch: f, visibility: vis });
    await tick(10_000);
    expect(calls).toHaveLength(0);
    vis.set(false);
    await tick(0);
    expect(calls).toHaveLength(1);
    calls[0]!.answer({ screen: screen("A") });
    await tick(500);
    vis.set(true); // hidden before the next read was due
    await tick(60_000);
    expect(calls).toHaveLength(1);
    vis.set(false);
    await tick(0);
    expect(calls).toHaveLength(2);
    // shown again while a read is in flight: no second one beside it
    vis.set(true);
    vis.set(false);
    await tick(0);
    expect(calls).toHaveLength(2);
    // hidden while a read is in flight: its answer is still taken, the next read waits for the page
    vis.set(true);
    calls[1]!.answer({ screen: screen("B") });
    await tick(60_000);
    expect(calls).toHaveLength(2);
    stop();
    expect(vis.subs.size).toBe(0);
  });

  it("order: a late answer never replaces a newer one", async () => {
    const { calls, f } = slowFetch();
    const seen: string[] = [];
    const stop = pollFloor((s) => seen.push(s?.title ?? "-"), {
      url,
      fetch: f,
      visibility: null,
      timeoutMs: 3000,
    });
    await tick(0);
    await tick(3000); // read 1 is given up (this fetch cannot be aborted: its answer may still come)…
    await tick(2000);
    expect(calls).toHaveLength(2);
    calls[1]!.answer({ screen: screen("newer"), now: 2_000_000 });
    await tick(0);
    calls[0]!.answer({ screen: screen("older"), now: 1_999_000 }); // …and it does, after the newer one
    await tick(0);
    expect(seen).toEqual(["newer"]);
    // the server's stamp decides too: an answer stamped before the one on screen is dropped
    await tick(1000);
    expect(calls).toHaveLength(3);
    calls[2]!.answer({ screen: screen("stale"), now: 1_500_000 });
    await tick(0);
    expect(seen).toEqual(["newer"]);
    await tick(1000);
    calls[3]!.answer({ screen: screen("newest"), now: 2_001_000 });
    await tick(0);
    expect(seen).toEqual(["newer", "newest"]);
    // a late answer that IS the newest so far is shown
    stop();
  });

  it("an older server (no `now`): answers are shown in the order asked, with no offset", async () => {
    const { calls, f } = slowFetch();
    const seen: Array<FloorState | null> = [];
    const stop = pollFloor((s) => seen.push(s), { url, fetch: f, visibility: null });
    await tick(0);
    calls[0]!.answer({ screen: screen("A") });
    await tick(1000);
    calls[1]!.answer({ screen: screen("B") });
    await tick(0);
    expect(seen.map((s) => s?.title)).toEqual(["A", "B"]);
    expect(seen.every((s) => s && !("offsetMs" in s))).toBe(true);
    stop();
  });

  it("the screen's clock offset comes from the answers and rides on the state", async () => {
    const { calls, f } = slowFetch();
    const seen: Array<FloorState | null> = [];
    const clock = serverClock();
    const stop = pollFloor((s) => seen.push(s), { url, fetch: f, visibility: null, clock });
    await tick(0);
    await tick(100); // a 100 ms round trip; the server is 7 s ahead of this screen
    calls[0]!.answer({ screen: screen("A", { atServer: 1_006_000 }), now: 1_000_050 + 7000 });
    await tick(0);
    expect(clock.offset()).toBe(7000);
    expect(seen[0]).toMatchObject({ title: "A", atServer: 1_006_000, offsetMs: 7000 });
    stop();
  });

  it("stopped: nothing more is asked or shown", async () => {
    const { calls, f } = slowFetch();
    const seen: unknown[] = [];
    const stop = pollFloor((s) => seen.push(s), { url, fetch: f, visibility: null });
    await tick(0);
    stop();
    calls[0]!.answer({ screen: screen("A") });
    await tick(60_000);
    expect(seen).toEqual([]);
    expect(calls).toHaveLength(1);
  });
});

describe("the Booth's side: fire and forget", () => {
  const booth = (o: Record<string, unknown> = {}) => {
    const state = {
      plan: {
        items: [
          {
            kind: "track",
            id: "s1",
            tanda: 1,
            n: 1,
            title: "Malena",
            artist: "Troilo",
            rhythm: "tango",
            lengthSec: 180,
          },
          {
            kind: "track",
            id: "s2",
            tanda: 1,
            n: 2,
            title: "Toda mi vida",
            artist: "Troilo",
            rhythm: "tango",
            lengthSec: 170,
          },
        ],
      },
      planIndex: 0,
      playlist: { tandas: [{ orchestra: "Aníbal Troilo", rhythm: "tango", singer: null }] },
      entities: [
        { id: "s1", orchestra: "Aníbal Troilo" },
        { id: "s2", orchestra: "Aníbal Troilo" },
      ],
      state: "playing",
      started: true,
      position: 30,
      ...o,
    };
    const subs = new Set<() => void>();
    return {
      state,
      set: (p: Record<string, unknown>) => {
        Object.assign(state, p);
        for (const f of subs) f();
      },
      like: {
        getState: () => state,
        subscribe: (f: () => void) => {
          subs.add(f);
          return () => subs.delete(f);
        },
      } as unknown as Parameters<typeof startFloorBroadcast>[0],
    };
  };
  const room = { server: "https://tdj.example", code: "ABC234", user: "Ana", token: "k".repeat(32) };
  const bodyOf = (p: Pending) =>
    JSON.parse(String(p.init!.body)) as { playing: { screen: Record<string, unknown> } };

  it("starting, a song change and every beat return at once, whatever the room's server does", async () => {
    const { calls, f } = slowFetch();
    const b = booth();
    // (synchronous: nothing in the Booth's path awaits the request)
    const stop = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: f });
    expect(calls).toHaveLength(1);
    b.set({ planIndex: 1, position: 0 });
    b.set({ position: 1 });
    await tick(30_000);
    // a server that never answers (and a request that cannot be aborted): each is given up, then the next is
    // sent — never two at once, and the Booth keeps saying its state
    expect(calls.length).toBeGreaterThanOrEqual(3);
    expect(calls.length).toBeLessThanOrEqual(1 + Math.ceil(30_000 / FLOOR_SAY_TIMEOUT_MS));
    for (const c of calls.slice(0, -1)) expect(c.init!.signal!.aborted).toBe(true);
    expect(bodyOf(calls.at(-1)!).playing.screen.title).toBe("Toda mi vida");
    stop();
  });

  it("a slow request never piles up; the change it missed goes out with the next beat", async () => {
    const { calls, f } = slowFetch();
    const b = booth();
    const stop = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: f });
    b.set({ planIndex: 1, position: 0 }); // a new song while the first request is still out
    await tick(3000);
    expect(calls).toHaveLength(1);
    calls[0]!.answer({ playing: null, hearts: {}, now: Date.now() });
    await tick(1000);
    expect(calls).toHaveLength(2);
    expect(bodyOf(calls[1]!).playing.screen.title).toBe("Toda mi vida");
    stop();
  });

  it("a failing or refusing server throws nothing into the Booth", async () => {
    const b = booth();
    const boom = (() => {
      throw new Error("sync failure");
    }) as unknown as typeof fetch;
    const stop = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: boom });
    b.set({ planIndex: 1 });
    await tick(12_000);
    stop();
    const rejecting = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    const stop2 = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: rejecting });
    b.set({ planIndex: 0 });
    await tick(12_000);
    stop2();
    const refusing = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const stop3 = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: refusing });
    await tick(12_000);
    stop3();
  });

  it("the screen hears the engine's live second, not the store's frame-ticked one (a hidden Booth page)", async () => {
    // the owner's Floor screen sat on the first line of the lyrics: the store's `position` is ticked by animation
    // frames, which stop while the Booth's window is hidden or covered (the Floor window over it, full screen)
    const { calls, f } = slowFetch();
    const b = booth({ position: 0 });
    let live = 0;
    const stop = startFloorBroadcast(b.like, {
      room: () => room,
      nightId: () => "n1",
      fetch: f,
      livePosition: () => ({ planIndex: 0, sec: live }),
    });
    expect(bodyOf(calls[0]!).playing.screen.positionSec).toBe(0);
    calls[0]!.answer({ playing: null, hearts: {}, now: Date.now() });
    live = 42;
    await tick(6000);
    expect(bodyOf(calls.at(-1)!).playing.screen.positionSec).toBe(42);
    // another item than the store's: the store's own second stands
    live = 7;
    b.set({ planIndex: 1, position: 3 });
    const stop2 = startFloorBroadcast(b.like, {
      fetch: f,
      livePosition: () => ({ planIndex: 0, sec: live }),
    });
    stop2();
    stop();
  });

  it("the DJ's key goes with what the Booth says; `atServer` once the first answer gave the server's clock", async () => {
    const { calls, f } = slowFetch();
    const b = booth();
    const stop = startFloorBroadcast(b.like, { room: () => room, nightId: () => "n1", fetch: f });
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBe(`Bearer ${"k".repeat(32)}`);
    const first = bodyOf(calls[0]!).playing.screen;
    expect(first.at).toBe(1_000_000);
    expect("atServer" in first).toBe(false); // no estimate yet: viewers fall back to `at`
    await tick(60); // a 60 ms round trip; the server is 4 s ahead of the Booth
    calls[0]!.answer({ playing: null, hearts: {}, now: 1_000_030 + 4000 });
    await tick(5000);
    expect(calls.length).toBeGreaterThanOrEqual(2);
    const second = bodyOf(calls[1]!).playing.screen;
    expect(second.atServer).toBe((second.at as number) + 4000);
    stop();
  });

  it("a room without a key (a legacy room, an older server) sends none and still says the state", async () => {
    const { calls, f } = slowFetch();
    const b = booth();
    const stop = startFloorBroadcast(b.like, {
      room: () => ({ server: "", code: "ABC234", user: "Ana", token: null }),
      nightId: () => "n1",
      fetch: f,
    });
    expect(calls[0]!.url).toBe("/api/rooms/ABC234/hearts");
    expect(new Headers(calls[0]!.init!.headers).get("authorization")).toBeNull();
    // an older server's answer has no `now`: no `atServer` is ever said
    calls[0]!.answer({ playing: null, hearts: {} });
    await tick(6000);
    expect("atServer" in bodyOf(calls[1]!).playing.screen).toBe(false);
    stop();
  });
});
