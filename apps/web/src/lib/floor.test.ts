import { describe, expect, it } from "vitest";
import {
  type BoothLite,
  beatPhase,
  beatSource,
  cleanFloor,
  type FloorFollows,
  floorOf,
  floorPlace,
  floorPosition,
  floorRemaining,
  floorStage,
  floorTimes,
  tapTempo,
} from "./floor";

/**
 * 2026-11 — the dancers' Floor screen and the Now playing view: the side's place in its tanda and the join-the-floor
 * stage, a cortina's countdown and the next tanda, La Cumparsita; the beat (measured, else estimated) and tap tempo.
 */
const item = (n: number, kind: "track" | "cortina" | "closing" | "break", tanda: number, o = {}) => ({
  n,
  kind,
  tanda,
  id: `i${n}`,
  title: `T${n}`,
  artist: kind === "cortina" ? "Cortina band" : "Di Sarli",
  rhythm: kind === "cortina" ? "cortina" : tanda === 2 ? "vals" : "tango",
  lengthSec: kind === "cortina" ? 45 : 180,
  ...o,
});
const plan = {
  items: [
    item(1, "closing", 0),
    item(2, "track", 1),
    item(3, "track", 1),
    item(4, "track", 1),
    item(5, "track", 1),
    item(6, "cortina", 1),
    item(7, "track", 2),
    item(8, "track", 2),
    item(9, "track", 2),
    item(10, "closing", 3),
  ],
};
const booth = (planIndex: number, o: Partial<BoothLite> = {}): BoothLite => ({
  plan,
  planIndex,
  playlist: {
    tandas: [
      { orchestra: "Carlos Di Sarli", rhythm: "tango", singer: "Roberto Rufino" },
      { orchestra: "Francisco Canaro", rhythm: "vals", singer: null },
    ],
  },
  entities: plan.items.map((x) => ({
    id: x.id,
    orchestra: "Carlos Di Sarli",
    singer: "Roberto Rufino",
    year: 1941,
  })),
  state: "playing",
  started: true,
  position: 30,
  ...o,
});

describe("floorStage: when to join the floor", () => {
  it("a tanda of four: invite, a good time to start, still fine, the last song", () => {
    expect([0, 1, 2, 3].map((k) => floorStage(k, 4))).toEqual(["invite", "start", "fine", "last"]);
  });
  it("a tanda of three (vals, milonga): invite, start, last", () => {
    expect([0, 1, 2].map((k) => floorStage(k, 3))).toEqual(["invite", "start", "last"]);
    expect(floorStage(-1, 4)).toBeNull();
  });
});

describe("floorOf: the Booth's plan and clock as the screen's state", () => {
  it("song 2 of 4 of tanda 1, the next tanda named", () => {
    const f = floorOf(booth(2), 1000);
    expect(f).toMatchObject({
      kind: "song",
      k: 1,
      n: 4,
      tanda: 1,
      tandas: 2,
      stage: "start",
      orchestra: "Carlos Di Sarli",
      singer: "Roberto Rufino",
      year: 1941,
      playing: true,
      positionSec: 30,
      at: 1000,
    });
    expect(f.next).toEqual({ orchestra: "Francisco Canaro", rhythm: "vals", singer: null });
  });
  it("a cortina: change partners, the next tanda, its countdown", () => {
    const f = floorOf(booth(5, { position: 15, state: "cortina" }), 0);
    expect(f.kind).toBe("cortina");
    expect(f.next?.orchestra).toBe("Francisco Canaro");
    expect(floorRemaining(f, 5000)).toBe(25);
  });
  it("the vals tanda's last song; La Cumparsita at the end; the opening; before the night", () => {
    expect(floorOf(booth(8)).stage).toBe("last");
    expect(floorOf(booth(9)).kind).toBe("closing");
    expect(floorOf(booth(0)).kind).toBe("opening");
    expect(floorOf(booth(2, { started: false, state: "idle" })).kind).toBe("idle");
  });
  it("paused: the position stays; playing: viewers carry it forward", () => {
    const p = floorOf(booth(2, { paused: true, state: "paused" }), 0);
    expect(floorPosition(p, 10_000)).toBe(30);
    const q = floorOf(booth(2), 0);
    expect(floorPosition(q, 2_500)).toBe(32.5);
  });
  it("another device's state is cleaned (unknown kinds dropped, bounded strings)", () => {
    const f = floorOf(booth(2), 0);
    expect(cleanFloor(JSON.parse(JSON.stringify(f)))).toEqual(f);
    expect(cleanFloor({ kind: "hack" })).toBeNull();
    expect(cleanFloor({ ...f, title: "x".repeat(500) })!.title).toHaveLength(120);
  });
});

describe("dancer info: what follows, the tanda's time left, La Cumparsita, the night's place", () => {
  it("song 2 of 4: a song follows; the tanda's time left; La Cumparsita after the vals tanda", () => {
    const f = floorOf(booth(2), 0);
    expect(f.follows).toBe("song");
    // songs 2..4 of tanda 1 (180 s each), 30 s into song 2: 150 + 180 + 180 left
    expect(floorTimes(f, 0).tandaLeftSec).toBe(510);
    // the closing starts after the opening, four songs, a cortina and three valses
    expect(floorTimes(f, 0).cumparsitaInSec).toBe(180 * 8 + 45 - (180 * 2 + 30));
    expect(f.arc).toEqual(["tango", "vals"]);
    const t = floorTimes(f, 0);
    expect(t.nightAt).toBeGreaterThan(0);
    expect(t.nightAt).toBeLessThan(1);
  });
  it("the last song of a tanda: the cortina follows; the cortina: the next tanda follows", () => {
    expect(floorOf(booth(4), 0).follows).toBe("cortina");
    const c = floorOf(booth(5, { state: "cortina", position: 0 }), 0);
    expect(c.follows).toBe("song");
    expect(floorTimes(c, 0).tandaLeftSec).toBeNull();
  });
  it("the last vals: La Cumparsita follows; during it nothing is left to wait for", () => {
    expect(floorOf(booth(8), 0).follows).toBe("closing");
    const z = floorOf(booth(9), 0);
    expect(z.follows).toBe("end");
    expect(floorTimes(z, 0).cumparsitaInSec).toBeNull();
  });
  it("the time left counts down on a viewer while playing, and holds while paused", () => {
    const f = floorOf(booth(2), 0);
    expect(floorTimes(f, 10_000).tandaLeftSec).toBe(500);
    const p = floorOf(booth(2, { paused: true, state: "paused" }), 0);
    expect(floorTimes(p, 10_000).tandaLeftSec).toBe(510);
  });
  it("the planned start times win over summed lengths (gaps between items)", () => {
    const timed = { items: plan.items.map((x, i) => ({ ...x, startSec: i * 200 })) };
    const f = floorOf({ ...booth(2), plan: timed }, 0);
    // tanda 1 ends at item 4's start (800) + 180; song 2 starts at 400, 30 s in
    expect(floorTimes(f, 0).tandaLeftSec).toBe(800 + 180 - 430);
    expect(floorTimes(f, 0).cumparsitaInSec).toBe(9 * 200 - 430);
  });
  it("another device's state keeps the dancer fields, bounded", () => {
    const f = floorOf(booth(2), 0);
    const c = cleanFloor(JSON.parse(JSON.stringify(f)))!;
    expect(c.follows).toBe("song");
    expect(c.arc).toEqual(["tango", "vals"]);
    expect(cleanFloor({ ...f, arc: Array.from({ length: 500 }, () => "tango") })!.arc).toHaveLength(80);
    expect(cleanFloor({ ...f, follows: "boom" })!.follows).toBeNull();
  });
});

describe("the beat", () => {
  it("measured marks lock it; else the catalogue BPM from the music's start; else the rhythm's typical tempo", () => {
    expect(beatSource({ marks: { bpm: 118, downbeatSec: 0.6 }, bpm: 120, rhythm: "tango" })).toEqual({
      bpm: 118,
      downbeatSec: 0.6,
      locked: true,
      typical: false,
    });
    expect(beatSource({ bpm: 124, rhythm: "tango", headSec: 1.2 })).toMatchObject({
      bpm: 124,
      downbeatSec: 1.2,
      locked: false,
      typical: false,
    });
    expect(beatSource({ marks: { musicStartSec: 0.4 }, rhythm: "vals" })).toMatchObject({
      bpm: 180,
      downbeatSec: 0.4,
      typical: true,
    });
  });
  it("the phase: beat number in the bar (4/4, 3/4) and how long since it sounded", () => {
    expect(beatPhase(0.5, 120, 0.5, 4)).toMatchObject({ beat: 1, bar: 1 });
    expect(beatPhase(1.75, 120, 0.5, 4)).toMatchObject({ beat: 3, bar: 1 });
    expect(beatPhase(1.75, 120, 0.5, 4).since).toBeCloseTo(0.5);
    expect(beatPhase(2.0, 180, 0, 3)).toMatchObject({ beat: 1, bar: 3 });
  });
  it("tap tempo: the median of the taps' intervals, from four taps", () => {
    expect(tapTempo([0, 500, 1000])).toBeNull();
    expect(tapTempo([0, 500, 1000, 1500, 2010])).toBe(120);
    expect(tapTempo([0, 333, 667, 1000, 1333])).toBeCloseTo(180, 0);
  });
});

describe("floorOf in a rehearsal (DJ round 2, F2/F20): the clip's clock, never the night's", () => {
  it("a 30 s clip plays: its length and position are the clip's", () => {
    const f = floorOf(booth(2, { position: 7, rehearsal: true }), 1000);
    expect(f.lengthSec).toBe(30);
    expect(f.positionSec).toBe(7);
  });
  it("La Cumparsita's countdown and the night's length count clips (the cortina too), not full songs", () => {
    const f = floorOf(booth(2, { position: 0, rehearsal: true }), 1000);
    // the nine items before the closing (index 9), 30 s each; song 2 starts at 60 s
    expect(f.closingAtSec).toBe(9 * 30);
    expect(f.nightSec).toBe(10 * 30);
    expect(floorTimes(f, 1000).cumparsitaInSec).toBe(9 * 30 - 60);
  });
  it("a side with no clip leaves the night's clock", () => {
    const sources = plan.items.map((_, i) => (i === 3 ? "missing" : "preview"));
    const f = floorOf(booth(2, { position: 0, rehearsal: true, sources }), 1000);
    expect(f.closingAtSec).toBe(8 * 30);
    expect(f.tandaEndSec).toBe(30 + 30 + 30 + 0 + 30);
  });
  it("DJ round 3 (N10): the tanda's last song without a clip is not promised — song 3 of 3 is the last, the cortina follows", () => {
    // tanda 1 is items 1..4; item 4 (the fourth song) has no clip in the rehearsal
    const sources = plan.items.map((_, i) => (i === 4 ? "missing" : "preview"));
    const f = floorOf(booth(3, { position: 0, rehearsal: true, sources }), 1000);
    expect(f.k).toBe(2);
    expect(f.n).toBe(3);
    expect(f.stage).toBe("last");
    expect(floorPlace(f).follows).toBe("cortina");
    expect(f.follows).toBe("cortina");
  });
  it("a song with no clip in the middle of the tanda is passed over in the count", () => {
    const sources = plan.items.map((_, i) => (i === 2 ? "missing" : "preview"));
    const f = floorOf(booth(3, { position: 0, rehearsal: true, sources }), 1000);
    expect([f.k, f.n]).toEqual([1, 3]);
    expect(f.follows).toBe("song");
  });
  it("one preview in a full-track night is capped alone; the real night keeps its planned lengths", () => {
    const sources = plan.items.map((_, i) => (i === 2 ? "preview" : "file"));
    expect(floorOf(booth(2, { sources }), 1000).lengthSec).toBe(30);
    expect(floorOf(booth(3, { sources }), 1000).lengthSec).toBe(180);
    expect(floorOf(booth(2), 1000).closingAtSec).toBe(180 + 4 * 180 + 45 + 3 * 180);
  });
});

describe("floorPlace: the place in the tanda from k and n alone", () => {
  const at = (k: number, n: number, follows: FloorFollows | null) =>
    floorPlace({ kind: "song", k, n, follows });
  it("the last song is followed by the cortina, never 'song n+1 of n', whatever was sent", () => {
    expect(at(2, 3, "song")).toEqual({ stage: "last", follows: "cortina" });
    expect(at(3, 4, null)).toEqual({ stage: "last", follows: "cortina" });
  });
  it("the last song before La Cumparsita, a break or the end keeps that", () => {
    expect(at(2, 3, "closing").follows).toBe("closing");
    expect(at(2, 3, "break").follows).toBe("break");
    expect(at(3, 4, "end").follows).toBe("end");
  });
  it("an earlier song is followed by the next song, the stage from k and n (a stale sent stage is ignored)", () => {
    expect(at(1, 4, "cortina")).toEqual({ stage: "start", follows: "song" });
    expect(at(0, 3, "song")).toEqual({ stage: "invite", follows: "song" });
  });
  it("outside a song: no stage, what was sent", () => {
    expect(floorPlace({ kind: "cortina", k: -1, n: 0, follows: "song" })).toEqual({
      stage: null,
      follows: "song",
    });
  });
});
