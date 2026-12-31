/**
 * DJ round 4 (R4a §1–2): a note or a chip is a targeted edit of the night on screen.
 *  - "more D'Arienzo, less vals" changes only the tandas the ask needs (≤ vals turned + D'Arienzo added), keeps
 *    every locked tanda, moves the length by ≤ 2 min and keeps the score ≥ 85;
 *  - "more X" never passes the repeat-gap limit (orchestraLimit), and the message names that same limit;
 *  - "Stronger finish" touches only the last third, never raises a preferred orchestra past what the note left,
 *    and twice in a row either gains energy or says "Already as strong as the rules allow" without changing a tanda.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  compose,
  editNightForNote,
  isTargetedNote,
  NOTE_LENGTH_SLACK_SEC,
  NOTE_MORE_TANDAS,
  NOTE_RHYTHM_TANDAS,
  orchestraLimit,
  type Playlist,
} from "../src/index";
import { loadCatalog } from "../src/load";

let deps: ReturnType<typeof loadCatalog>;
const nights = new Map<number, Playlist>();
const SEEDS = [13, 16, 21];
beforeAll(() => {
  deps = loadCatalog();
  for (const s of SEEDS) nights.set(s, compose({ hours: 4, seed: s }, deps));
}, 600_000);
const DA = "juan-d-arienzo";
const nameOf = (id: string) => (id === DA ? "Juan D'Arienzo" : id);
const da = (p: Playlist) => p.tandas.filter((t) => t.orchestraId === DA).length;

describe("note as a targeted edit", () => {
  it("only notes an edit can do are targeted", () => {
    expect(isTargetedNote({ more: [DA], feedback: ["fewer-vals"] })).toBe(true);
    expect(isTargetedNote({ feedback: ["stronger-finish"] })).toBe(true);
    expect(isTargetedNote({ feedback: ["later-peak"] })).toBe(false);
    expect(isTargetedNote({ only: [DA] })).toBe(false);
    expect(isTargetedNote({ patch: { hours: 3 } })).toBe(false);
  });

  it("more D'Arienzo, less vals: few tandas changed, length ±2 min, score ≥ 85, locks kept", () => {
    for (const s of SEEDS) {
      const base = nights.get(s)!;
      const night: Playlist = {
        ...base,
        tandas: base.tandas.map((t, i) => (i === 5 ? { ...t, locked: true } : t)),
      };
      const out = editNightForNote(night, { more: [DA], feedback: ["fewer-vals"] }, deps, nameOf)!;
      expect(out).not.toBeNull();
      expect(out.changed.length).toBeLessThanOrEqual(NOTE_RHYTHM_TANDAS + NOTE_MORE_TANDAS);
      expect(out.changed.length).toBeLessThan(night.tandas.length / 3);
      expect(out.changed).not.toContain(6);
      expect(JSON.stringify(out.playlist.tandas[5]!.songs)).toBe(JSON.stringify(night.tandas[5]!.songs));
      expect(out.changed).not.toContain(1);
      expect(Math.abs(out.playlist.stats.durationSec - night.stats.durationSec)).toBeLessThanOrEqual(
        NOTE_LENGTH_SLACK_SEC,
      );
      expect(out.playlist.score.total).toBeGreaterThanOrEqual(85);
      expect(out.playlist.tandas.length).toBe(night.tandas.length);
      const gap = night.options.orchestraRepeatGap ?? 6;
      expect(da(out.playlist)).toBeLessThanOrEqual(orchestraLimit(night.tandas.length, gap));
      // unchanged tandas are byte-identical
      out.playlist.tandas.forEach((t, i) => {
        if (!out.changed.includes(i + 1))
          expect(t.songs.map((x) => x.id)).toEqual(night.tandas[i]!.songs.map((x) => x.id));
      });
      const vals = (p: Playlist) => p.tandas.filter((t) => t.rhythm === "vals").length;
      expect(vals(out.playlist)).toBeLessThanOrEqual(vals(night));
      expect([...out.applied, ...out.notApplied].join(" ")).not.toMatch(/\d times\b|twice/);
    }
  }, 600_000);

  it("stronger finish ×2: last third only, no preferred orchestra past its limit, no churn", () => {
    for (const s of SEEDS) {
      const night = nights.get(s)!;
      const n = night.tandas.length;
      const first = editNightForNote(night, { more: [DA] }, deps, nameOf)!;
      const limitLine = [...first.applied, ...first.notApplied].join(" ");
      const after = first.playlist;
      const a = editNightForNote(after, { feedback: ["stronger-finish"] }, deps, nameOf)!;
      const b = editNightForNote(a.playlist, { feedback: ["stronger-finish"] }, deps, nameOf)!;
      for (const x of [a, b]) {
        for (const c of x.changed) expect(c - 1).toBeGreaterThanOrEqual(Math.floor((2 * n) / 3));
        expect(x.changed.length).toBeLessThanOrEqual(3);
        expect(x.playlist.score.total).toBeGreaterThanOrEqual(85);
        if (!x.changed.length)
          expect(x.notApplied.join(" ")).toContain("Already as strong as the rules allow");
      }
      expect(a.playlist.score.total).toBeGreaterThanOrEqual(after.score.total);
      expect(b.playlist.score.total).toBeGreaterThanOrEqual(a.playlist.score.total);
      // the D'Arienzo count the note reported holds
      expect(da(b.playlist)).toBe(da(after));
      expect(limitLine).toMatch(/D'Arienzo/);
    }
  }, 600_000);

  it("more vals: a milonga or a lone tango chair becomes a vals, two at most, or says why not", () => {
    for (const s of SEEDS) {
      const night = nights.get(s)!;
      const vals = (p: Playlist) => p.tandas.filter((t) => t.rhythm === "vals").length;
      const out = editNightForNote(night, { feedback: ["more-vals"] }, deps, nameOf)!;
      expect(out.changed.length).toBeLessThanOrEqual(2);
      if (out.changed.length) expect(vals(out.playlist)).toBeGreaterThan(vals(night));
      else expect(out.notApplied.join(" ")).toMatch(/more vals: no chair could take a vals/);
      expect(out.playlist.score.total).toBeGreaterThanOrEqual(85);
      expect(Math.abs(out.playlist.stats.durationSec - night.stats.durationSec)).toBeLessThanOrEqual(
        NOTE_LENGTH_SLACK_SEC,
      );
    }
  }, 600_000);
});
