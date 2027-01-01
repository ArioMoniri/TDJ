import { describe, expect, it } from "vitest";
import { scoreNote } from "./scoreNote";

// DJ round 5: the featured night (a DJ's own, hand-made) scored 73 beside composed nights' 86–89 with no word why
describe("scoreNote", () => {
  it("the featured night says it is a hand-picked example scored by T-DJ's composing rules", () => {
    expect(scoreNote({ id: "tdj-5j", name: "x" } as never)).toMatch(/hand-picked example night/);
  });
  it("a composed night has no note", () => {
    expect(scoreNote({ id: "p-1", name: "Friday" } as never)).toBeNull();
  });
});
