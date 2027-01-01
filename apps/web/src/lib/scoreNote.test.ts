import { describe, expect, it } from "vitest";
import { scoreNote } from "./scoreNote";

// DJ round 5: the featured night (a DJ's own, hand-made) scored 73 beside composed nights' 86–89 with no word why
describe("scoreNote", () => {
  it("the featured night says it is a DJ's own night scored against the engine's rules", () => {
    expect(scoreNote({ id: "tdj-5j", name: "x" } as never)).toMatch(/DJ's own night/);
  });
  it("a composed night has no note", () => {
    expect(scoreNote({ id: "p-1", name: "Friday" } as never)).toBeNull();
  });
});
