import { describe, expect, it } from "vitest";
import { composeHistoryKind } from "./history";

// DJ round 5: Compose then Regenerate left one History row with no trace of the Regenerate — a Regenerate of the
// open night is a version of it (like a chip or a swap); a first Compose or a fresh one is a new night
describe("composeHistoryKind", () => {
  it("Regenerate of the open night is a version", () => {
    expect(composeHistoryKind({ source: "compose", regenerate: true, hasLive: true, fresh: false })).toBe(
      "edit",
    );
  });
  it("the first Compose, or one fresh from the example, is a new night", () => {
    expect(composeHistoryKind({ source: "compose", regenerate: false, hasLive: false, fresh: false })).toBe(
      "new",
    );
    expect(composeHistoryKind({ source: "compose", regenerate: true, hasLive: true, fresh: true })).toBe(
      "new",
    );
    expect(composeHistoryKind({ source: "compose", regenerate: false, hasLive: true, fresh: false })).toBe(
      "new",
    );
  });
  it("a chip / swap is a version", () => {
    expect(composeHistoryKind({ source: "refine", regenerate: false, hasLive: true, fresh: false })).toBe(
      "edit",
    );
  });
});
