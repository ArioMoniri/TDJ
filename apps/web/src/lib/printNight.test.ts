import { readFileSync } from "node:fs";
import { join } from "node:path";
import { attachBooth, type Playlist } from "@tdj/core";
import { describe, expect, it } from "vitest";
import {
  PRINT_CSS,
  type PrintBlock,
  type PrintWords,
  printBody,
  printDocument,
  printFileName,
  printHref,
  printLength,
  printModel,
  printWay,
  startMinutes,
} from "./printNight";

/**
 * 2026-12 (function check: "Print / PDF set list is missing") — the print model over a real night (the featured
 * one: 25 tandas, an opening and a closing La Cumparsita, a cortina after every tanda but the last).
 */
const real = JSON.parse(
  readFileSync(join(__dirname, "../../public/featured/golden-double-peak.json"), "utf8"),
) as Playlist;

const WORDS: PrintWords = {
  instrumental: "instrumental",
  cortina: "Cortina",
  opening: "Opening",
  closing: "Closing",
  break: (m) => `Break, ${m} min`,
  rhythm: (r) => r,
  summary: (m) =>
    `${m.hours} h ${String(m.minutes).padStart(2, "0")} min · ${m.tandas} tandas · ${m.songs} songs`,
  span: (m) => `${m.start} → ${m.end}`,
  footer: "Printed from T-DJ",
};
const tandas = (bs: PrintBlock[]) =>
  bs.filter((b): b is Extract<PrintBlock, { kind: "tanda" }> => b.kind === "tanda");

describe("the printed set list", () => {
  it("has every tanda in order, with orchestra, singer, years, titles, lengths and its cortina", () => {
    const m = printModel(real);
    const ts = tandas(m.blocks);
    expect(ts).toHaveLength(real.tandas.length);
    expect(m.tandas).toBe(real.tandas.length);
    ts.forEach((b, i) => {
      const t = real.tandas[i]!;
      expect(b.number).toBe(i + 1);
      expect(b.orchestra).toBe(t.orchestra);
      expect(b.singer).toBe(t.singer);
      expect(b.rhythm).toBe(t.rhythm);
      expect(b.songs.map((s) => s.title)).toEqual(t.songs.map((s) => s.title));
      expect(b.songs.map((s) => s.year)).toEqual(t.songs.map((s) => s.year));
      for (const [j, s] of b.songs.entries()) {
        expect(s.n).toBe(j + 1);
        expect(s.length).toBe(printLength(t.songs[j]!.durationSec));
        expect(s.length).toMatch(/^\d+:\d\d$/);
      }
      expect(b.length).toBe(printLength(t.songs.reduce((n, s) => n + (s.durationSec ?? 0), 0)));
      expect(b.cortina?.title ?? null).toBe(t.cortina?.title ?? null);
      if (b.cortina) {
        expect(b.cortina.artist).toBe(t.cortina!.artist);
        expect(b.cortina.length).toMatch(/^\d+:\d\d$/);
      }
    });
    // the first tanda: one year, one singer for the whole tanda (not repeated on each song)
    expect(ts[0]).toMatchObject({ orchestra: "Ángel D'Agostino", singer: "Angel Vargas", years: "1941" });
    expect(ts[0]!.songs.every((s) => s.singer === null)).toBe(true);
    expect(ts.some((b) => /^\d{4}–\d{4}$/.test(b.years))).toBe(true);
    // the opening and the closing La Cumparsita frame the tandas
    expect(m.blocks[0]).toMatchObject({ kind: "opening", title: "La Cumparsita" });
    expect(m.blocks.at(-1)).toMatchObject({ kind: "closing", title: "La Cumparsita" });
    expect(m.songs).toBe(real.tandas.reduce((n, t) => n + t.songs.length, 0) + 2);
  });

  it("counts time from the start when the night has no start time, in the plan's own order", () => {
    const m = printModel(real);
    expect(m.times).toBe("elapsed");
    expect(m.start).toBe("0:00");
    const ts = tandas(m.blocks);
    // the plan's marker for tanda 1 is at 219.5 s (after the opening La Cumparsita and the gap)
    expect(ts[0]!.at).toBe("0:03");
    expect(ts[1]!.at).toBe("0:16");
    const mins = m.blocks.map((b) => {
      const [h, mm] = b.at.split(":").map(Number);
      return h! * 60 + mm!;
    });
    expect(mins).toEqual([...mins].sort((a, b) => a - b));
    expect(m.hours * 60 + m.minutes).toBe(Math.round(real.booth!.wallClockSec / 60));
  });

  it("prints clock times when the night has a start time: the plan's, or the one typed on the print page", () => {
    const typed = printModel(real, { startAt: "21:30" });
    expect(typed.times).toBe("clock");
    expect(typed.start).toBe("21:30");
    expect(tandas(typed.blocks)[0]!.at).toBe("21:33");
    expect(tandas(typed.blocks)[1]!.at).toBe("21:46");
    // past midnight the clock wraps
    expect(typed.end).toMatch(/^0[0-3]:\d\d$/);
    expect(typed.blocks.at(-1)!.at).toMatch(/^0[0-3]:\d\d$/);

    const planned = attachBooth(real, { startAt: "2026-12-05T22:00:00" });
    const own = printModel(planned);
    expect(own.times).toBe("clock");
    expect(own.start).toBe("22:00");
    expect(tandas(own.blocks)[0]!.at).toBe("22:03");
    // the typed time wins over the plan's
    expect(printModel(planned, { startAt: "20:15" }).start).toBe("20:15");
    // nonsense typed: the plan's time, else from the start
    expect(printModel(planned, { startAt: "25:99" }).start).toBe("22:00");
    expect(printModel(real, { startAt: "soon" }).times).toBe("elapsed");
  });

  it("a break prints where it falls; a song by another singer names them; unknown lengths stay blank", () => {
    const p: Playlist = structuredClone(real);
    p.breaks = [{ afterTanda: 2, minutes: 15, label: "Show" }];
    p.tandas[0]!.songs[1]!.singer = "Tino García";
    p.tandas[0]!.songs[2]!.durationSec = undefined;
    const m = printModel(attachBooth(p));
    const at = m.blocks.findIndex((b) => b.kind === "break");
    expect(m.blocks[at]).toMatchObject({ kind: "break", label: "Show", minutes: 15 });
    expect(m.blocks[at - 1]).toMatchObject({ kind: "tanda", number: 3 });
    expect(m.blocks[at + 1]).toMatchObject({ kind: "tanda", number: 4 });
    const t1 = tandas(m.blocks)[0]!;
    expect(t1.songs[1]!.singer).toBe("Tino García");
    expect(t1.songs[2]!.length).toBe("");
    expect(printBody(m, WORDS)).toContain("Ahora No Me Conocés (Tino García)");
    expect(printBody(m, WORDS)).toContain("Show");
  });

  it("writes one self-contained document: every tanda, escaped text, black on white, no tanda split over pages", () => {
    const p: Playlist = structuredClone(real);
    p.name = 'Sat <b>milonga</b> & "friends"';
    const m = printModel(p, { startAt: "21:30" });
    const html = printDocument(m, WORDS, "en");
    expect(html.startsWith("<!doctype html>")).toBe(true);
    expect(html.match(/data-print="tanda"/g)).toHaveLength(real.tandas.length);
    expect(html).toContain("Sat &lt;b&gt;milonga&lt;/b&gt; &amp; &quot;friends&quot;");
    expect(html).not.toContain("<b>milonga</b>");
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    for (const t of real.tandas) {
      expect(html).toContain(esc(t.orchestra));
      for (const s of t.songs) expect(html).toContain(esc(s.title));
    }
    expect(html).toContain("Cortina: ");
    expect(html).toContain("21:30 → ");
    // nothing to fetch and nothing to run
    expect(html).not.toMatch(/<script|<link|src=|url\(/i);
    // paper: black on white, any paper size, a tanda kept whole
    expect(PRINT_CSS).toMatch(/\.print-sheet \{ color: #000; background: #fff;/);
    expect(PRINT_CSS).toMatch(/@page \{ size: auto;/);
    expect(PRINT_CSS).toMatch(/\.print-block \{ break-inside: avoid; page-break-inside: avoid;/);
    expect(PRINT_CSS).not.toMatch(/210mm|297mm|8\.5in|11in/);
  });

  it("names the file after the night and knows where printing goes through the share sheet", () => {
    expect(printFileName('Sat/Sun: "big" night?')).toBe("Sat Sun big night set list.html");
    expect(printFileName("")).toBe("T-DJ night set list.html");
    expect(printWay({ app: false })).toBe("dialog");
    expect(printWay({ app: true, platform: "macos" })).toBe("dialog");
    expect(printWay({ app: true, platform: "ipados" })).toBe("share");
    expect(printWay({ app: true, platform: "ios" })).toBe("share");
    expect(printWay({ app: false, platform: "ipados" })).toBe("dialog");
    expect(printHref()).toBe("/print");
    expect(printHref({ go: true })).toBe("/print?go=1");
    expect(printHref({ go: true, given: true })).toBe("/print?night=given&go=1");
    expect(startMinutes("9:05")).toBe(545);
    expect(startMinutes("24:00")).toBeNull();
    expect(printLength(167)).toBe("2:47");
    expect(printLength(3730)).toBe("1:02:10");
    expect(printLength(0)).toBe("");
  });
});
