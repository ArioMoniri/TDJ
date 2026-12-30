import { describe, expect, it } from "vitest";
import { floorClock, floorLyricsView, mmss } from "./floorLyrics";
import { parseLrc } from "./lyrics";

const at = "2026-12-30T00:00:00Z";
const synced = {
  state: "synced" as const,
  lines: parseLrc("[00:00.00] \n[00:01.00] Uno\n[00:03.00] Dos\n[00:04.00] \n[00:05.00] Tres"),
  fetchedAt: at,
};
const clock = { positionSec: 0, lengthSec: 120 };

describe("the Floor screen's lyrics", () => {
  it("synced: the line sounding at the second, the one gone and the next; they move with the time", () => {
    expect(floorLyricsView(synced, 1.5, 0, clock)).toMatchObject({
      kind: "synced",
      prev: null,
      now: "Uno",
      next: "Dos",
    });
    expect(floorLyricsView(synced, 3.2, 0, clock)).toMatchObject({ now: "Dos", prev: "Uno", next: "Tres" });
    expect(floorLyricsView(synced, 9, 0, clock)).toMatchObject({ now: "Tres", next: null });
    // the DJ's shift: the lyrics 1 s later
    expect(floorLyricsView(synced, 1.5, 1, clock)).toMatchObject({ now: null, next: "Uno" });
  });
  it("an empty stamp (before the first words, an instrumental bar) shows no lonely ♪: only what comes next", () => {
    const v = floorLyricsView(synced, 0.2, 0, clock);
    expect(v).toMatchObject({ now: null, next: "Uno" });
    expect(floorLyricsView(synced, 4.5, 0, clock)).toMatchObject({ now: null, prev: "Dos", next: "Tres" });
  });
  it("plain: a calm block a stanza at a time through the song", () => {
    const plain = { state: "plain" as const, plain: "a\nb\n\nc\nd\n\ne", fetchedAt: at };
    expect(floorLyricsView(plain, 0, 0, { positionSec: 0, lengthSec: 90 })).toMatchObject({
      kind: "plain",
      page: 0,
      lines: ["a", "b"],
    });
    expect(floorLyricsView(plain, 0, 0, { positionSec: 45, lengthSec: 90 })).toMatchObject({
      page: 1,
      lines: ["c", "d"],
    });
    expect(floorLyricsView(plain, 0, 0, { positionSec: 89, lengthSec: 90 })).toMatchObject({ page: 2 });
    // one long stanza: pages of four lines
    const long = { state: "plain" as const, plain: "1\n2\n3\n4\n5\n6", fetchedAt: at };
    expect(floorLyricsView(long, 0, 0, { positionSec: 0, lengthSec: 60 })).toMatchObject({
      lines: ["1", "2", "3", "4"],
    });
  });
  it("none, instrumental or not yet loaded: nothing", () => {
    expect(floorLyricsView(null, 0, 0, clock)).toBeNull();
    expect(floorLyricsView({ state: "none", fetchedAt: at }, 0, 0, clock)).toBeNull();
    expect(floorLyricsView({ state: "instrumental", fetchedAt: at }, 0, 0, clock)).toBeNull();
    expect(
      floorLyricsView({ state: "synced", lines: parseLrc("[00:01.00] "), fetchedAt: at }, 2, 0, clock),
    ).toBeNull();
  });
});

describe("the Floor screen's song clock", () => {
  it("elapsed / length and what is left, as m:ss", () => {
    expect(mmss(0)).toBe("0:00");
    expect(mmss(72.6)).toBe("1:12");
    expect(floorClock({ lengthSec: 171 }, 72.4)).toEqual({
      elapsed: "1:12",
      length: "2:51",
      left: "−1:39",
      share: 72.4 / 171,
    });
    expect(floorClock({ lengthSec: 0 }, 3)).toBeNull();
    expect(floorClock({ lengthSec: 100 }, 140)?.share).toBe(1);
  });
});
