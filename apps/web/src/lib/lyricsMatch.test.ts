import { describe, expect, it } from "vitest";
import { floorLyricsView } from "./floorLyrics";
import { bestLyrics, type LrclibRecord, pickRecord, scoreRecord } from "./lyrics";

// 2026-12 — the owner's Floor showed "Ayes de dolor / Ay, ay, ay / Y el eco repetía" over Biagi/Falgás's
// "Queja Indiana" (1939, 2:20): LRCLIB has no Biagi record, so the work's fallback took Gardel's / Canaro's text and
// the Floor paged it over the song. Fixtures: LRCLIB's real answer shape for the title, words cut.
const biagi = {
  id: "a81ce3747d",
  title: "Queja Indiana",
  orchestra: "Rodolfo Biagi",
  singer: "Andrés Falgás",
  durationSec: 140,
};
const rec = (
  id: number,
  trackName: string,
  artistName: string,
  duration: number,
  synced = false,
): LrclibRecord => ({
  id,
  trackName,
  artistName,
  duration,
  plainLyrics: "Por la noche se oía\nEn la lejanía\nAyes de dolor\nAy, ay, ay\nY el eco repetía",
  syncedLyrics: synced ? "[00:05.00] Ay, ay, ay\n[00:09.00] Por la noche se oía" : null,
});
const queja: LrclibRecord[] = [
  rec(29445093, "Queja Indiana", "Carlos Gardel", 155, true),
  rec(22995078, "Queja Indiana", "Carlos Gardel", 150.2, true),
  rec(
    25004208,
    "Queja indiana",
    "Orquesta Típica Francisco Canaro with Agustín Irusta & Roberto Fugazot",
    174,
  ),
  rec(29030599, "Queja Indiana (Remasterizado)", "Francisco Canaro", 172),
];
const at = new Date("2026-12-30T00:00:00Z");
const clock = { positionSec: 70, lengthSec: 140 };

describe("lyrics matching: this recording or nothing on the Floor", () => {
  it("Queja Indiana by Biagi: no record of this orchestra or singer → not picked as the side", () => {
    expect(pickRecord(queja, biagi)).toBeNull();
  });
  it("the Floor shows nothing rather than another recording's words", () => {
    const l = bestLyrics(queja, biagi, at);
    expect(floorLyricsView(l, 70, 0, clock)).toBeNull();
  });
  it("title must match, accent-, case- and punctuation-insensitive; a gloss is dropped", () => {
    const s = { ...biagi, orchestra: "Francisco Canaro", singer: "Agustín Irusta", durationSec: 174 };
    expect(scoreRecord(rec(1, "QUEJA INDIANA (Remasterizado)", "Francisco Canaro", 174), s)).toBeGreaterThan(
      0,
    );
    expect(scoreRecord(rec(2, "Quéja, Indiana!", "Francisco Canaro", 174), s)).toBeGreaterThan(0);
    expect(scoreRecord(rec(3, "Queja Pampeana", "Francisco Canaro", 174), s)).toBe(-1);
  });
  it("the artist is matched on whole words (Biagi is not in 'Biagini'), the singer counts too", () => {
    expect(scoreRecord(rec(4, "Queja Indiana", "Orquesta Biagini", 140), biagi)).toBe(-1);
    expect(scoreRecord(rec(5, "Queja Indiana", "Andres Falgas", 140), biagi)).toBeGreaterThan(0);
  });
  it("a length far from this recording's rejects the record; orchestra + singer outrank orchestra alone", () => {
    expect(scoreRecord(rec(6, "Queja Indiana", "Rodolfo Biagi", 200), biagi)).toBe(-1);
    const both = rec(7, "Queja Indiana", "Rodolfo Biagi, Andrés Falgás", 141);
    const one = rec(8, "Queja Indiana", "Rodolfo Biagi", 141);
    expect(pickRecord([one, both], biagi)?.id).toBe(7);
  });
  it("only unsynced words of this recording: plain on the Floor", () => {
    const l = bestLyrics([rec(9, "Queja Indiana", "Rodolfo Biagi", 140)], biagi, at);
    expect(l.state).toBe("plain");
    expect(floorLyricsView(l, 70, 0, clock)?.kind).toBe("plain");
  });
  it("this recording's synced lyrics follow the second", () => {
    const l = bestLyrics([rec(10, "Queja Indiana", "Rodolfo Biagi y Andrés Falgás", 140, true)], biagi, at);
    expect(floorLyricsView(l, 10, 0, clock)).toMatchObject({ kind: "synced", now: "Por la noche se oía" });
  });
});
