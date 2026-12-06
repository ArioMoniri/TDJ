import { describe, expect, it } from "vitest";
import { bpmChoice } from "./songData";
import { tempoLevel } from "./tempo";

describe("2026-12 (the DJ walkthrough): one BPM for a side everywhere", () => {
  it("the Swap sheet's header reads the tempo at the beat level the song's chip shows (165 against 83)", () => {
    // a milonga measured at double time: the chip says 83 (the rhythm's range), the header said 165
    const side = {
      rhythm: "milonga" as const,
      tempo: { bpm: 165, source: "audio" as const },
      level: { gainDb: -18.3 },
    };
    const chip = Math.round(bpmChoice(side)!.value);
    expect(chip).toBeLessThan(100);
    expect(tempoLevel(side)).toContain(`${chip} BPM`);
    expect(tempoLevel(side)).not.toContain("165");
  });
  it("a tempo already in the rhythm's range is left alone, and a row without a rhythm shows what was measured", () => {
    expect(tempoLevel({ rhythm: "tango", tempo: { bpm: 124 } })).toContain("124 BPM");
    expect(tempoLevel({ tempo: { bpm: 126 } })).toContain("126 BPM");
  });
});
