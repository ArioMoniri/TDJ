import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 2026-12 — the lyrics of the DJ's own file (a sidecar .lrc, the tags) are a source above LRCLIB: when the file
 * carries them nothing is looked up on the network. They go through the same reading as a paste (LRC stamps make
 * them synced). Above them only what the DJ attached by hand.
 */
const mem = new Map<string, string>();
(
  globalThis as unknown as { localStorage: Pick<Storage, "getItem" | "setItem" | "removeItem"> }
).localStorage = {
  getItem: (k) => mem.get(k) ?? null,
  setItem: (k, v) => void mem.set(k, String(v)),
  removeItem: (k) => void mem.delete(k),
};

const { fileLyrics, loadLyrics, setOwnLyrics, pastedLyrics, cacheLyrics } = await import("./lyrics");

const SONG = {
  id: "s1",
  title: "Malena",
  orchestra: "Aníbal Troilo",
  singer: "Francisco Fiorentino",
  durationSec: 178,
};
const LRC = "[00:12.00]Malena canta el tango\n[00:17.50]como ninguna";
const PLAIN = "Malena canta el tango\ncomo ninguna";
/** LRCLIB answering with a synced record of this side */
const lrclib = () =>
  vi.fn(async () =>
    Response.json([
      {
        id: 7,
        trackName: "Malena",
        artistName: "Aníbal Troilo, Francisco Fiorentino",
        duration: 178,
        plainLyrics: "from the network",
        syncedLyrics: "[00:10.00]from the network\n[00:20.00]second line",
      },
    ]),
  );

beforeEach(() => mem.clear());
afterEach(() => vi.useRealTimers());

describe("a file's lyrics, read like a paste", () => {
  it("an LRC text is synced; plain words are plain; the source is the file", () => {
    const synced = fileLyrics({ text: LRC });
    expect(synced).toMatchObject({ state: "synced", source: "file", plain: PLAIN });
    expect(synced.lines).toEqual([
      { at: 12, text: "Malena canta el tango" },
      { at: 17.5, text: "como ninguna" },
    ]);
    expect(fileLyrics({ text: PLAIN })).toMatchObject({ state: "plain", source: "file", plain: PLAIN });
    // the same reading as the DJ's paste
    expect(fileLyrics({ text: LRC }).lines).toEqual(pastedLyrics(LRC).lines);
  });

  it("the tag's own timed lines (SYLT) make plain words synced; an LRC text keeps its own stamps", () => {
    const lines = [
      { at: 3, text: "Malena canta el tango" },
      { at: 9, text: "como ninguna" },
    ];
    expect(fileLyrics({ text: PLAIN, lines })).toMatchObject({
      state: "synced",
      source: "file",
      lines,
      plain: PLAIN,
    });
    expect(fileLyrics({ lines })).toMatchObject({ state: "synced", lines, plain: PLAIN });
    expect(fileLyrics({ text: LRC, lines }).lines?.[0]?.at).toBe(12);
  });

  it("nothing in the file: none", () => {
    expect(fileLyrics({}).state).toBe("none");
    expect(fileLyrics({ text: "  \n " }).state).toBe("none");
    expect(fileLyrics({ lines: [] }).state).toBe("none");
  });
});

describe("the file ranks above LRCLIB", () => {
  it("the file carries lyrics: they are shown and no request is made", async () => {
    const f = lrclib();
    const l = await loadLyrics(SONG, f as unknown as typeof fetch, async () => ({ text: LRC }));
    expect(l).toMatchObject({ state: "synced", source: "file" });
    expect(f).not.toHaveBeenCalled();
  });

  it("…even when this device kept LRCLIB's answer from before the file had them", async () => {
    cacheLyrics(SONG.id, { state: "plain", plain: "from the network", fetchedAt: new Date().toISOString() });
    const f = lrclib();
    const l = await loadLyrics(SONG, f as unknown as typeof fetch, async () => ({ text: PLAIN }));
    expect(l).toMatchObject({ state: "plain", source: "file", plain: PLAIN });
    expect(f).not.toHaveBeenCalled();
  });

  it("what the DJ attached by hand stays first", async () => {
    setOwnLyrics(SONG.id, pastedLyrics("my own words"));
    const file = vi.fn(async () => ({ text: LRC }));
    const l = await loadLyrics(SONG, lrclib() as unknown as typeof fetch, file);
    expect(l).toMatchObject({ source: "paste", plain: "my own words" });
    expect(file).not.toHaveBeenCalled();
  });

  it("the file carries none (or no file is matched): LRCLIB as before", async () => {
    for (const file of [async () => null, async () => ({}), async () => ({ text: "" })]) {
      mem.clear();
      const f = lrclib();
      const l = await loadLyrics(SONG, f as unknown as typeof fetch, file);
      expect(l.state).toBe("synced");
      expect(l.source).toBeUndefined();
      expect(f).toHaveBeenCalled();
    }
  });

  it("a file that cannot be read never costs the lyrics: an error, or no answer in time, falls back to LRCLIB", async () => {
    const f = lrclib();
    const l = await loadLyrics(SONG, f as unknown as typeof fetch, async () => {
      throw new Error("NotReadableError");
    });
    expect(l.state).toBe("synced");
    expect(f).toHaveBeenCalled();

    mem.clear();
    vi.useFakeTimers();
    const f2 = lrclib();
    const p = loadLyrics({ ...SONG, id: "s2" }, f2 as unknown as typeof fetch, () => new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await p).state).toBe("synced");
    expect(f2).toHaveBeenCalled();
  });

  it("two views asking at once read the file once", async () => {
    let resolve: (v: { text: string }) => void = () => {};
    const file = vi.fn(() => new Promise<{ text: string }>((r) => (resolve = r)));
    const f = lrclib();
    const a = loadLyrics(SONG, f as unknown as typeof fetch, file);
    const b = loadLyrics(SONG, f as unknown as typeof fetch, file);
    resolve({ text: PLAIN });
    expect(await a).toBe(await b);
    expect(file).toHaveBeenCalledTimes(1);
  });
});
