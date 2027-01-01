import { describe, expect, it, vi } from "vitest";
import { openSongSheet } from "./rowOpen";

// iPad DJ round 5 (MAJOR): opening a row's song sheet before the night moved the playhead to that row, so closing
// it (Cancel / Esc) left Now on a cortina and Start began there. Opening or closing the sheet never moves the cursor.
describe("openSongSheet", () => {
  for (const started of [false, true]) {
    it(`never selects, starts or plays (started=${started})`, () => {
      const b = { started, planIndex: 0, select: vi.fn(), start: vi.fn(), playNow: vi.fn() };
      const show = vi.fn();
      openSongSheet(b, 3, show);
      expect(show).toHaveBeenCalledWith(3);
      expect(b.select).not.toHaveBeenCalled();
      expect(b.start).not.toHaveBeenCalled();
      expect(b.playNow).not.toHaveBeenCalled();
      expect(b.planIndex).toBe(0);
    });
  }
});
