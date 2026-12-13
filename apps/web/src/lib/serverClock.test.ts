/**
 * 2026-12 — one clock for the Booth and the Floor screens: each side's offset to the room's server, estimated from
 * the answers' `now`, the lowest round trip winning; and the viewer's position measured on that one clock.
 */
import { describe, expect, it } from "vitest";
import { cleanFloor, floorPosition, floorRemaining, floorSinceMs, floorTimes } from "./floor";
import { serverClock } from "./serverClock";

describe("serverClock: this device's offset to the room's server", () => {
  it("nothing before the first answer", () => {
    const c = serverClock();
    expect(c.offset(0)).toBeNull();
    expect(c.best(0)).toBeNull();
  });
  it("the offset is the server's clock against the middle of the round trip", () => {
    const c = serverClock();
    // my clock is 5 s behind the server; the request took 40 ms each way
    expect(c.sample(1000, 1080, 6040)).toBe(true);
    expect(c.offset(1080)).toBe(5000);
  });
  it("the lowest round trip wins, whenever it came", () => {
    const c = serverClock();
    c.sample(0, 400, 5000 + 350); // slow and lopsided: 5150
    c.sample(1000, 1020, 5000 + 1010); // quick: 5000
    c.sample(2000, 2600, 5000 + 2050); // slow again: 4750
    expect(c.best(2600)).toMatchObject({ offsetMs: 5000, rttMs: 20 });
    expect(c.offset(2600)).toBe(5000);
  });
  it("answers without a usable clock are not samples (an older server, a clock set mid-request, a stalled one)", () => {
    const c = serverClock();
    expect(c.sample(0, 10, undefined)).toBe(false);
    expect(c.sample(0, 10, "123")).toBe(false);
    expect(c.sample(0, 10, Number.NaN)).toBe(false);
    expect(c.sample(10, 0, 5000)).toBe(false);
    expect(c.sample(0, 60_000, 5000)).toBe(false);
    expect(c.offset(10)).toBeNull();
  });
  it("only the last few are kept and old ones age out, so a clock that is set is followed", () => {
    const c = serverClock({ keep: 3, maxAgeMs: 60_000 });
    c.sample(0, 2, 5001); // the best round trip, offset 5000
    for (let i = 1; i <= 3; i++) c.sample(i * 1000, i * 1000 + 50, 9000 + i * 1000 + 25); // offset 9000
    expect(c.offset(3050)).toBe(9000); // the 2 ms sample fell out of the last three
    const d = serverClock({ maxAgeMs: 60_000 });
    d.sample(0, 2, 5001);
    d.sample(120_000, 120_100, 9000 + 120_050);
    expect(d.offset(120_100)).toBe(9000);
    // every sample old (a screen that slept): the newest is still used rather than nothing
    expect(d.offset(999_999_999)).toBe(9000);
  });
});

describe("the Floor screen's position on the server's clock", () => {
  const f = { positionSec: 30, lengthSec: 180, playing: true, at: 100_000 };
  it("no offset or no server stamp: what it always was, the viewer's clock against the Booth's", () => {
    expect(floorPosition(f, 102_500)).toBe(32.5);
    expect(floorPosition(f, 102_500, 7000)).toBe(32.5); // an older Booth: no `atServer`
    expect(floorPosition({ ...f, atServer: 500_000 }, 102_500)).toBe(32.5); // a viewer without an estimate
    expect(floorPosition({ ...f, atServer: 500_000 }, 102_500, null)).toBe(32.5);
    // a viewer whose clock is behind the Booth's froze at the said position (the old behaviour, kept)
    expect(floorPosition(f, 98_000)).toBe(30);
  });
  it("both known: the time since is measured on the server's clock, whatever the two devices' clocks say", () => {
    // the Booth's clock is 4 s behind the server (it spoke at 100 000 = server 104 000);
    // the viewer's is 9 s ahead of the server (offset −9000). 2.5 s later the viewer's clock reads 115 500.
    const said = { ...f, atServer: 104_000 };
    expect(floorPosition(said, 115_500, -9000)).toBe(32.5);
    // the old way would have said 30 + 15.5
    expect(floorPosition(f, 115_500)).toBe(45.5);
    // a viewer 6 s behind the server no longer freezes
    expect(floorPosition(said, 100_500, 6000)).toBe(32.5);
    expect(floorSinceMs(said, 100_500, 6000)).toBe(2500);
  });
  it("the offset the screen put on the state is the default; never negative, never past the item's end", () => {
    const said = { ...f, atServer: 104_000, offsetMs: 6000 };
    expect(floorPosition(said, 100_500)).toBe(32.5);
    expect(floorPosition(said, 90_000)).toBe(30);
    expect(floorPosition(said, 900_000)).toBe(180);
    expect(floorPosition({ ...said, playing: false }, 100_500)).toBe(30);
    const full = {
      ...said,
      itemStartSec: 600,
      tandaEndSec: 1000,
      closingAtSec: null,
      nightSec: 3600,
    };
    expect(floorTimes(full, 100_500).tandaLeftSec).toBe(Math.round(1000 - 632.5));
    expect(floorRemaining(full as never, 100_500)).toBe(Math.round(180 - 32.5));
  });
  it("from the wire: `atServer` is kept when it is a number; a viewer's `offsetMs` is never taken from there", () => {
    const base = {
      kind: "song",
      title: "Malena",
      positionSec: 30,
      lengthSec: 180,
      playing: true,
      at: 100_000,
    };
    expect(cleanFloor({ ...base, atServer: 104_000 })!.atServer).toBe(104_000);
    expect(cleanFloor(base)!.atServer).toBeUndefined();
    expect("atServer" in cleanFloor({ ...base, atServer: "soon" })!).toBe(false);
    expect("atServer" in cleanFloor({ ...base, atServer: Number.NaN })!).toBe(false);
    expect("offsetMs" in cleanFloor({ ...base, atServer: 104_000, offsetMs: 99_999 })!).toBe(false);
  });
});
