import { describe, expect, it } from "vitest";
import { mixCortinaShown } from "./lengths";

/** r6b: Mix's cortina length and the queue's cortina row read one number (QA: Mix "45 s", the row "0:48") */
const items = [
  { kind: "track", lengthSec: 180 },
  { kind: "cortina", lengthSec: 48 },
  { kind: "track", lengthSec: 170 },
  { kind: "cortina", lengthSec: 45.4 },
];

describe("mixCortinaShown", () => {
  it("following the composer, shows the next cortina's planned (played) length, not the composer's default", () => {
    expect(mixCortinaShown(items, 0, null, 45)).toEqual({ value: 48, min: 45, max: 48 });
    expect(mixCortinaShown(items, 2, null, 45)).toEqual({ value: 45, min: 45, max: 48 });
  });
  it("past the last cortina it shows the last one; a night without cortinas keeps the composer's length", () => {
    expect(mixCortinaShown(items, 3, null, 45).value).toBe(45);
    expect(mixCortinaShown([{ kind: "track", lengthSec: 200 }], 0, null, 50)).toEqual({
      value: 50,
      min: 50,
      max: 50,
    });
  });
  it("the DJ's own length wins and is what every row plays", () => {
    expect(mixCortinaShown(items, 0, 40, 45)).toEqual({ value: 40, min: 40, max: 40 });
  });
});
