import { describe, expect, it } from "vitest";
import { shouldShowWelcome, type WelcomeContext } from "./welcome";

const base: WelcomeContext = {
  seen: false,
  automated: false,
  forced: false,
  path: "/",
  nightLive: false,
  hasHistory: false,
};
const show = (c: Partial<WelcomeContext>) => shouldShowWelcome({ ...base, ...c });

describe("first-launch welcome", () => {
  it("shows on a fresh install, on the home page", () => expect(show({})).toBe(true));
  it("is shown once: never again once seen, even when forced", () => {
    expect(show({ seen: true })).toBe(false);
    expect(show({ seen: true, forced: true })).toBe(false);
  });
  it("never during a night: not while the Booth plays, not on the Booth, the screen or a print page", () => {
    expect(show({ nightLive: true })).toBe(false);
    expect(show({ nightLive: true, forced: true })).toBe(false);
    for (const path of ["/booth", "/booth/x", "/screen", "/print/a", "/singer", "/callback"])
      expect(show({ path, forced: true }), path).toBe(false);
  });
  it("an existing user (nights in History) upgrading never sees it", () =>
    expect(show({ hasHistory: true })).toBe(false));
  it("automated browsers (tests, captures) skip it unless a spec asks for it", () => {
    expect(show({ automated: true })).toBe(false);
    expect(show({ automated: true, forced: true })).toBe(true);
  });
});
