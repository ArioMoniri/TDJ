import { describe, expect, it } from "vitest";
import { loadNoteAllowed } from "./toast";

// the "Featured night loaded" note of a page load: never once the DJ has started to interact, never over Now playing
describe("loadNoteAllowed", () => {
  it("shows right after the load, before any interaction", () => {
    expect(loadNoteAllowed({ interacted: false, nowOpen: false })).toBe(true);
  });
  it("never after the first interaction, never over Now playing", () => {
    expect(loadNoteAllowed({ interacted: true, nowOpen: false })).toBe(false);
    expect(loadNoteAllowed({ interacted: false, nowOpen: true })).toBe(false);
  });
});
