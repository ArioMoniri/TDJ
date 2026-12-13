import { describe, expect, it } from "vitest";
import { boothScaleFactor } from "./readingSize";

describe("the Booth's reading size", () => {
  it("is the standard size unless the DJ chose a larger one", () => {
    expect(boothScaleFactor(undefined)).toBe(1);
    expect(boothScaleFactor("l")).toBe(1.15);
    expect(boothScaleFactor("xl")).toBe(1.3);
  });
});
