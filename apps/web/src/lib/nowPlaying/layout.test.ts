import { describe, expect, it } from "vitest";
import { contrast, onColour, upNextOf } from "./index";

describe("onColour", () => {
  it("darkens a light artwork colour until white text keeps AA (4.5:1)", () => {
    for (const c of [
      [250, 240, 200],
      [120, 200, 120],
      [255, 255, 255],
      [30, 30, 30],
      [200, 40, 40],
    ] as Array<[number, number, number]>) {
      const bg = onColour(c);
      expect(contrast(bg, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps the hue (a red stays red)", () => {
    const [r, g, b] = onColour([230, 80, 60]);
    expect(r).toBeGreaterThan(g);
    expect(r).toBeGreaterThan(b);
  });
  it("leaves an already dark colour as it is", () => {
    expect(onColour([20, 40, 80])).toEqual([20, 40, 80]);
  });
});

const song = (id: string, tanda: number) => ({ kind: "song" as const, id, tanda });
describe("upNextOf", () => {
  const items = [
    song("a", 1),
    song("b", 1),
    { kind: "cortina" as const, id: "c", tanda: 1 },
    song("d", 2),
    song("e", 2),
  ];
  it("lists what follows, with where the next tanda starts", () => {
    const u = upNextOf(items, 0, 10);
    expect(u.rows.map((r) => r.item.id)).toEqual(["b", "c", "d", "e"]);
    expect(u.nextTanda).toBe(2);
    expect(u.rows.find((r) => r.item.id === "d")?.startsTanda).toBe(2);
    expect(u.rows.find((r) => r.item.id === "b")?.startsTanda).toBeUndefined();
  });
  it("says the position in the tanda (Song 2 of 2)", () => {
    expect(upNextOf(items, 1, 10).position).toEqual({ n: 2, of: 2, tanda: 1 });
  });
  it("stops at the limit and is empty at the end", () => {
    expect(upNextOf(items, 0, 2).rows).toHaveLength(2);
    expect(upNextOf(items, 4, 10).rows).toEqual([]);
    expect(upNextOf(items, 4, 10).nextTanda).toBeNull();
  });
});
