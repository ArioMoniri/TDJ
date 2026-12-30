import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "../src-tauri");
const conf = JSON.parse(readFileSync(join(dir, "tauri.conf.json"), "utf8"));
const dmg = conf.bundle.macOS.dmg;
const png = (f: string) => {
  const b = readFileSync(join(dir, f));
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};

describe("DMG installer window", () => {
  it("1x and @2x backgrounds match the 660 × 400 art", () => {
    expect(png("dmg/background.png")).toEqual({ w: 660, h: 400 });
    expect(png("dmg/background@2x.png")).toEqual({ w: 1320, h: 800 });
  });
  it("window fits the art (plus Finder's title bar) and the icons sit on the stage, left to right", () => {
    expect(dmg.windowSize.width).toBe(660);
    expect(dmg.windowSize.height).toBeGreaterThanOrEqual(400);
    expect(dmg.appPosition).toEqual({ x: 180, y: 200 });
    expect(dmg.applicationFolderPosition).toEqual({ x: 480, y: 200 });
  });
  it("the art is the gramophone version with a drag arrow, and the volume icon is the app icon", () => {
    const svg = readFileSync(join(dir, "dmg/background.svg"), "utf8");
    expect(svg).toMatch(/gramophone/);
    expect(svg).toMatch(/drag arrow/);
    expect(conf.bundle.icon).toContain("icons/icon.icns");
    expect(statSync(join(dir, "icons/icon.icns")).size).toBeGreaterThan(1000);
  });
});
