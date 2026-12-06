/**
 * DJ walkthrough 2026-12-05 (docs/reviews/2026-12-05-dj-walkthrough.md), the web side of items 4 and 12:
 *
 *  - item 4: Build said "24 of 240 min" and tanda 2 "10:36"; Compose said 20 min and "10:34" for the same night. The
 *    builder now measures the night "Use this night" makes (the engine's opening, closing and cortinas, the DJ's
 *    picked cortinas over them) with Compose's own lengths (lib/lengths.ts), and a draft side keeps the length of its
 *    checked Spotify recording, which is what Compose prints;
 *  - item 12: the review of an imported night (which night, what was ignored) is kept in this browser and comes back
 *    after a reload; History names the true source of an import ("Pasted list", "File", "Spotify", "YouTube").
 */
import type { Cortina, Song } from "@tdj/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type DraftSong, draftNight, slimSong, wholeMinutes } from "./build";
import { changeLabel, makeSnapshot, sourceLabel } from "./history";
import { nightLength, tandaTotal } from "./lengths";
import type { Playlist } from "./types";

const song = (id: string, sec: number, ms?: number): Song =>
  ({
    id,
    title: id,
    orchestra: "Carlos Di Sarli",
    orchestraId: "carlos-di-sarli",
    singer: null,
    singerId: null,
    vocal: false,
    year: 1941,
    rhythm: "tango",
    durationSec: sec,
    spotify: ms ? { uri: `spotify:track:${id.padEnd(22, "0")}`, durationMs: ms } : null,
  }) as unknown as Song;
const cortina = (id: string, lengthSec = 45): Cortina =>
  ({ id, title: id, artist: "x", genre: "", culture: "global", energy: 50, lengthSec }) as unknown as Cortina;

describe("item 4 — Build measures the night Compose will show", () => {
  it("a draft side keeps its checked Spotify length: the tanda total is Compose's", () => {
    const full = [song("a", 159, 157_240), song("b", 163, 162_880), song("c", 141), song("d", 173, 172_100)];
    const slim = full.map(slimSong);
    expect(tandaTotal(slim)).toEqual(tandaTotal(full));
    // (and it is not the index lengths added up: that was the 10:36 against 10:34)
    expect(tandaTotal(slim).sec).not.toBe(full.reduce((a, s) => a + (s.durationSec ?? 0), 0));
  });

  const draft: DraftSong[][] = [
    [song("a", 150), song("b", 150)].map(slimSong),
    [song("c", 160), song("d", 160)].map(slimSong),
    [song("e", 170)].map(slimSong),
  ];
  const frame = {
    opening: slimSong(song("open", 200)),
    closing: slimSong(song("close", 210)),
    cortinas: [cortina("auto-1"), cortina("auto-2"), cortina("auto-last", 30)],
  };

  it("the opening, the closing and a cortina in every gap count, as in the night “Use this night” makes", () => {
    const night = draftNight(draft, frame, { cortinas: [], opening: true, closing: true });
    expect(night.opening?.id).toBe("open");
    expect(night.closing?.id).toBe("close");
    expect(night.tandas.map((t) => t.cortina?.id ?? null)).toEqual(["auto-1", "auto-2", "auto-last"]);
    const same = {
      opening: song("open", 200),
      closing: song("close", 210),
      tandas: draft.map((songs, i) => ({ songs, cortina: frame.cortinas[i] })),
    } as unknown as Playlist;
    expect(nightLength(night as unknown as Playlist)).toEqual(nightLength(same));
    expect(nightLength(night as unknown as Playlist).sec).toBe(200 + 300 + 45 + 320 + 45 + 170 + 30 + 210);
  });

  it("a cortina the DJ picked takes its gap; the última's stays the engine's; a switch off takes its Cumparsita out", () => {
    const picked = cortina("mine", 60);
    const night = draftNight(draft, frame, {
      cortinas: [null, picked, cortina("ignored")],
      opening: false,
      closing: true,
    });
    expect(night.opening).toBeNull();
    expect(night.tandas.map((t) => t.cortina?.id ?? null)).toEqual(["auto-1", "mine", "auto-last"]);
  });

  it("before the engine answered: the sides alone, never a guess", () => {
    const night = draftNight(draft, null, { cortinas: [], opening: true, closing: true });
    expect(night.opening).toBeNull();
    expect(nightLength(night as unknown as Playlist).sec).toBe(790);
  });

  it("minutes are whole minutes played, floored as Compose's header floors them", () => {
    expect(wholeMinutes(20 * 60 + 50)).toBe(20);
    expect(wholeMinutes(59.9)).toBe(0);
    expect(wholeMinutes(3600)).toBe(60);
  });
});

describe("item 12 — History names the true source of an import", () => {
  const night = (service?: string): Playlist =>
    ({
      id: "import-1",
      name: "Pasted list",
      createdAt: "2026-12-05T20:00:00.000Z",
      options: { hours: 4 },
      tandas: [{ index: 0, songs: [{ id: "s", title: "S", durationSec: 180 }] }],
      closing: null,
      score: { total: 70, factors: [], verdict: "" },
      stats: { durationSec: 180, orchestras: {} },
      ...(service ? { imported: { service, at: "2026-12-05T20:00:00.000Z" } } : {}),
    }) as unknown as Playlist;

  it.each([
    ["text", "Pasted list"],
    ["file", "File"],
    ["spotify", "Spotify"],
    ["youtube", "YouTube"],
  ])("an import from %s reads “%s”", (service, words) => {
    const snap = makeSnapshot(night(service), {}, "import");
    expect(sourceLabel(snap)).toBe(words);
    expect(changeLabel(snap)).toBe(words);
  });

  it("an import that does not say where it came from keeps the old words; a composed night has no source", () => {
    expect(changeLabel(makeSnapshot(night(), {}, "import"))).toBe("Opened from a file");
    expect(sourceLabel(makeSnapshot(night(), {}, "compose"))).toBeNull();
  });

  it("after an edit the entry still knows its source", () => {
    const snap = { ...makeSnapshot(night("text"), {}, "import"), change: "5 safe fixes applied" };
    expect(changeLabel(snap)).toBe("5 safe fixes applied");
    expect(sourceLabel(snap)).toBe("Pasted list");
  });
});

describe("item 12 — the review stays with the night across a reload", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  const browser = () => {
    const data = new Map<string, string>();
    const ls = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    vi.stubGlobal("localStorage", ls);
    return data;
  };

  it("the night under review and what the DJ ignored are there after a reload; a closed review stays closed", async () => {
    const data = browser();
    let m = await import("./nightReview");
    m.startReview("import-1", "compose");
    m.ignoreFinding("import-1", "size|4|-|");
    expect([...data.keys()]).toEqual([m.REVIEW_KEY]);

    // the reload: a fresh module reads what the browser kept
    vi.resetModules();
    m = await import("./nightReview");
    expect(m.useNightReview.getState().active).toEqual({ nightId: "import-1", mode: "compose" });
    expect(m.useNightReview.getState().ignored["import-1"]).toEqual(["size|4|-|"]);

    m.stopReview();
    vi.resetModules();
    m = await import("./nightReview");
    expect(m.useNightReview.getState().active).toBeNull();
    // (what was ignored is still ignored if the DJ opens the suggestions again)
    expect(m.useNightReview.getState().ignored["import-1"]).toEqual(["size|4|-|"]);
  });

  it("only the newest nights' ignores are kept (the store never grows without end)", async () => {
    browser();
    const m = await import("./nightReview");
    for (let i = 0; i < m.REVIEW_NIGHTS_KEPT + 5; i++) m.ignoreFinding(`night-${i}`, "x");
    expect(Object.keys(m.useNightReview.getState().ignored)).toHaveLength(m.REVIEW_NIGHTS_KEPT);
    expect(m.useNightReview.getState().ignored[`night-${m.REVIEW_NIGHTS_KEPT + 4}`]).toEqual(["x"]);
    expect(m.useNightReview.getState().ignored["night-0"]).toBeUndefined();
  });
});
