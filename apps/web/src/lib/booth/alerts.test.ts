import { describe, expect, it } from "vitest";
import { ENDING_SEC, mayNotify, NightAlerts, type NightTick } from "./alerts";

const tick = (o: Partial<NightTick> = {}): NightTick => ({
  started: true,
  live: true,
  heldFor: null,
  remainingSec: 3600,
  ...o,
});

describe("what the Booth notifies about", () => {
  it("a hold the DJ did not ask for, once per hold", () => {
    const a = new NightAlerts();
    expect(a.step(tick())).toEqual([]);
    expect(a.step(tick({ heldFor: "call", live: false }))).toEqual(["stopped"]);
    expect(a.step(tick({ heldFor: "call", live: false }))).toEqual([]);
    expect(a.step(tick())).toEqual([]);
    expect(a.step(tick({ heldFor: "output", live: false }))).toEqual(["stopped"]);
  });
  it("not a hold found when the page loads, and nothing before the night starts", () => {
    const a = new NightAlerts();
    expect(a.step(tick({ heldFor: "call", live: false }))).toEqual([]);
    const b = new NightAlerts();
    expect(b.step(tick({ started: false, heldFor: "call" }))).toEqual([]);
    expect(b.step(tick({ heldFor: "call" }))).toEqual([]);
  });
  it("a pause by the DJ is not news", () => {
    const a = new NightAlerts();
    a.step(tick());
    expect(a.step(tick({ live: false }))).toEqual([]);
  });
  it("ten minutes left, once, when the clock crosses the line while the music sounds", () => {
    const a = new NightAlerts();
    expect(a.step(tick({ remainingSec: ENDING_SEC + 4 }))).toEqual([]);
    expect(a.step(tick({ remainingSec: ENDING_SEC - 1 }))).toEqual(["ending"]);
    expect(a.step(tick({ remainingSec: ENDING_SEC - 6 }))).toEqual([]);
    // the end moved later and comes round again: said once per night
    expect(a.step(tick({ remainingSec: ENDING_SEC + 300 }))).toEqual([]);
    expect(a.step(tick({ remainingSec: ENDING_SEC - 1 }))).toEqual([]);
  });
  it("a night that starts inside its last ten minutes, a paused one and the very end say nothing", () => {
    const a = new NightAlerts();
    expect(a.step(tick({ remainingSec: 400 }))).toEqual([]);
    expect(a.step(tick({ remainingSec: 395 }))).toEqual([]);
    const b = new NightAlerts();
    b.step(tick({ remainingSec: ENDING_SEC + 2 }));
    expect(b.step(tick({ remainingSec: ENDING_SEC - 2, live: false }))).toEqual([]);
    const c = new NightAlerts();
    c.step(tick({ remainingSec: ENDING_SEC + 2 }));
    expect(c.step(tick({ remainingSec: 0 }))).toEqual([]);
  });
  it("the next night is told again", () => {
    const a = new NightAlerts();
    a.step(tick({ remainingSec: ENDING_SEC + 1 }));
    expect(a.step(tick({ remainingSec: ENDING_SEC }))).toEqual(["ending"]);
    a.step(tick({ started: false, live: false, remainingSec: 0 }));
    a.step(tick({ remainingSec: ENDING_SEC + 1 }));
    expect(a.step(tick({ remainingSec: ENDING_SEC }))).toEqual(["ending"]);
  });
});

describe("when a notification may show", () => {
  const g = { enabled: true, permission: "granted", visible: false, focused: false } as const;
  it("only when the DJ turned it on and the system allows it", () => {
    expect(mayNotify(g)).toBe(true);
    expect(mayNotify({ ...g, enabled: false })).toBe(false);
    for (const permission of ["default", "denied", "unsupported"] as const)
      expect(mayNotify({ ...g, permission })).toBe(false);
  });
  it("never while T-DJ is the window in front", () => {
    expect(mayNotify({ ...g, visible: true, focused: true })).toBe(false);
    // visible behind another window, or a hidden tab of the focused browser: the DJ is not looking at it
    expect(mayNotify({ ...g, visible: true, focused: false })).toBe(true);
    expect(mayNotify({ ...g, visible: false, focused: true })).toBe(true);
  });
});
