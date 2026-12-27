import { describe, expect, it, vi } from "vitest";
import { ArtColorCache, DISMISS_FRACTION, dominantColor, shouldDismiss } from "./index";

const px = (...rgba: number[][]) => new Uint8ClampedArray(rgba.flat());

describe("dominantColor", () => {
  it("returns the colour of a flat image", () => {
    expect(dominantColor(px([200, 40, 40, 255], [200, 40, 40, 255]))).toEqual([200, 40, 40]);
  });
  it("skips transparent, near-white and near-black pixels when others exist", () => {
    const c = dominantColor(
      px([255, 255, 255, 255], [0, 0, 0, 255], [10, 120, 200, 0], [30, 90, 180, 255], [30, 90, 180, 255]),
    );
    expect(c).toEqual([30, 90, 180]);
  });
  it("prefers saturated pixels over grey ones", () => {
    const c = dominantColor(px([128, 128, 128, 255], [128, 128, 128, 255], [220, 60, 20, 255])) ?? [0, 0, 0];
    expect(c[0]).toBeGreaterThan(c[2] + 60);
  });
  it("falls back to the plain mean when every pixel is skipped", () => {
    expect(dominantColor(px([250, 250, 250, 255], [250, 250, 250, 255]))).toEqual([250, 250, 250]);
  });
  it("returns null for an empty or fully transparent image", () => {
    expect(dominantColor(new Uint8ClampedArray())).toBeNull();
    expect(dominantColor(px([10, 10, 10, 0]))).toBeNull();
  });
});

describe("ArtColorCache", () => {
  it("computes once per track and serves the cached value after", () => {
    const cache = new ArtColorCache(4);
    const f = vi.fn(() => [1, 2, 3] as [number, number, number]);
    expect(cache.get("a", f)).toEqual([1, 2, 3]);
    expect(cache.get("a", f)).toEqual([1, 2, 3]);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("remembers a failed extraction (null) too, so it is not retried every render", () => {
    const cache = new ArtColorCache(4);
    const f = vi.fn(() => null);
    cache.get("a", f);
    cache.get("a", f);
    expect(f).toHaveBeenCalledTimes(1);
    expect(cache.has("a")).toBe(true);
  });
  it("evicts the least recently used entry past its size", () => {
    const cache = new ArtColorCache(2);
    cache.get("a", () => [1, 1, 1]);
    cache.get("b", () => [2, 2, 2]);
    cache.get("a", () => [9, 9, 9]); // touch a
    cache.get("c", () => [3, 3, 3]);
    expect(cache.has("a")).toBe(true);
    expect(cache.has("b")).toBe(false);
    expect(cache.peek("c")).toEqual([3, 3, 3]);
  });
});

describe("shouldDismiss", () => {
  const h = 800;
  it("dismisses past the distance threshold", () => {
    expect(shouldDismiss(h * DISMISS_FRACTION + 1, 0, h)).toBe(true);
    expect(shouldDismiss(h * DISMISS_FRACTION - 1, 0, h)).toBe(false);
  });
  it("dismisses a quick downward flick even when short", () => {
    expect(shouldDismiss(40, 0.9, h)).toBe(true);
  });
  it("never dismisses an upward drag or a tiny jitter", () => {
    expect(shouldDismiss(-300, 2, h)).toBe(false);
    expect(shouldDismiss(8, 3, h)).toBe(false);
    expect(shouldDismiss(200, -1, h)).toBe(false);
  });
});
