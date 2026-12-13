import { describe, expect, it, vi } from "vitest";
import { LocalAdapter, localLyricsFor } from "./sources/local";
import { TAG_HEAD_BYTES } from "./sources/tags";

/**
 * 2026-12 — the lyrics of the DJ's own files (lib/booth/sources/local.ts `lyricsFor`): the .lrc beside the matched
 * file, else the file's tags. Read on their own (never with `prepare` / `decode`), a bounded number of bytes, and
 * never an error: a file that cannot be read has no lyrics, nothing more.
 */
const enc = new TextEncoder();
const cat = (...parts: Array<Uint8Array | number[]>) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const safe32 = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const frame = (id: string, payload: Uint8Array | number[]) =>
  cat(ascii(id), be32(payload.length), [0, 0], payload);
/** an mp3: an ID3v2.3 tag (the frames given), then "audio" */
const mp3 = (frames: Uint8Array[], audioBytes = 2000) => {
  const body = cat(...frames);
  return cat(ascii("ID3"), [3, 0, 0], safe32(body.length), body, new Uint8Array(audioBytes).fill(0x55));
};
const uslt = (text: string) => frame("USLT", cat([3], ascii("spa"), [0], enc.encode(text)));
const cover = (bytes: number) => frame("APIC", new Uint8Array(bytes).fill(7));

/** a file of a picked folder (`<input webkitdirectory>`), counting what is read of it */
function file(path: string, bytes: Uint8Array | string) {
  const f = new File(
    [(typeof bytes === "string" ? enc.encode(bytes) : bytes) as BlobPart],
    path.split("/").pop()!,
    {
      lastModified: 1,
    },
  );
  Object.defineProperty(f, "webkitRelativePath", { value: path });
  const reads: number[] = [];
  const slice = f.slice.bind(f);
  f.slice = (a?: number, b?: number, t?: string) => {
    reads.push((b ?? f.size) - (a ?? 0));
    return slice(a, b, t);
  };
  return { f, reads };
}
async function folder(files: File[], matches: Record<string, string>) {
  const a = new LocalAdapter(() => null);
  // biome-ignore lint/correctness/useHookAtTopLevel: the adapter's method, not a React hook
  await a.useFileList(files, "Tangos");
  a.matches = Object.fromEntries(
    Object.entries(matches).map(([id, path]) => {
      const e = a.entries.find((x) => x.path === path)!;
      return [id, { path, size: e.size, lastModified: e.lastModified, score: 1 }];
    }),
  );
  return a;
}
const LRC = "[00:12.00]Malena canta el tango\n[00:17.50]como ninguna";
const LETRA = "Malena canta el tango\ncomo ninguna";

describe("the .lrc beside the file", () => {
  it("is read for the matched file (same folder, same name, any case), before the tags", async () => {
    const a = await folder(
      [
        file("Tangos/Troilo/Malena.mp3", mp3([uslt("from the tag")])).f,
        file("Tangos/Troilo/MALENA.LRC", LRC).f,
        // another folder's file of the same name is not this side's
        file("Tangos/Demare/Malena.mp3", mp3([])).f,
        file("Tangos/Troilo/Garúa.mp3", mp3([])).f,
      ],
      { s1: "Tangos/Troilo/Malena.mp3", s2: "Tangos/Demare/Malena.mp3", s3: "Tangos/Troilo/Garúa.mp3" },
    );
    expect(await a.lyricsFor("s1")).toEqual({ text: LRC });
    expect(await a.lyricsFor("s2")).toBeNull();
    expect(await a.lyricsFor("s3")).toBeNull();
    // the .lrc is not an audio file of the index
    expect(a.entries.map((e) => e.name)).not.toContain("MALENA.LRC");
  });

  it('"Malena.mp3.lrc" counts too; an empty or huge .lrc does not, and the tags are read instead', async () => {
    const a = await folder(
      [
        file("T/Malena.mp3", mp3([])).f,
        file("T/Malena.mp3.lrc", LRC).f,
        file("T/Uno.mp3", mp3([uslt(LETRA)])).f,
        file("T/Uno.lrc", "").f,
        file("T/Dos.mp3", mp3([uslt(LETRA)])).f,
        file("T/Dos.lrc", new Uint8Array(1024 * 1024 + 1).fill(0x41)).f,
      ],
      { s1: "T/Malena.mp3", s2: "T/Uno.mp3", s3: "T/Dos.mp3" },
    );
    expect(await a.lyricsFor("s1")).toEqual({ text: LRC });
    expect(await a.lyricsFor("s2")).toEqual({ text: LETRA });
    expect(await a.lyricsFor("s3")).toEqual({ text: LETRA });
  });
});

describe("the file's tags", () => {
  it("USLT in the head: one read of the head, never the whole file", async () => {
    const song = file("T/Malena.mp3", mp3([uslt(LETRA)], 600_000));
    const a = await folder([song.f], { s1: "T/Malena.mp3" });
    expect(await a.lyricsFor("s1")).toEqual({ text: LETRA });
    expect(song.reads).toEqual([TAG_HEAD_BYTES]);
    // asked again (another view): kept, not read again
    await a.lyricsFor("s1");
    expect(song.reads).toHaveLength(1);
  });

  it("a cover before the lyrics pushes them past the head: the tag is read to its end, not the audio", async () => {
    const bytes = mp3([cover(400_000), uslt(LETRA)], 900_000);
    const song = file("T/Malena.mp3", bytes);
    const a = await folder([song.f], { s1: "T/Malena.mp3" });
    expect(await a.lyricsFor("s1")).toEqual({ text: LETRA });
    expect(song.reads).toHaveLength(2);
    expect(song.reads[1]).toBe(bytes.length - 900_000);
  });

  it("a tag that claims more than 8 MB is not chased: no lyrics, one read", async () => {
    // the tag header says 20 MB; the file is cut short of it
    const lying = cat(ascii("ID3"), [3, 0, 0], safe32(20 * 1024 * 1024), cover(300_000));
    const song = file("T/Malena.mp3", lying);
    const a = await folder([song.f], { s1: "T/Malena.mp3" });
    expect(await a.lyricsFor("s1")).toBeNull();
    expect(song.reads).toHaveLength(1);
  });

  it("no lyrics anywhere, no match, no folder: null", async () => {
    const a = await folder([file("T/Malena.mp3", mp3([])).f, file("T/noise.wav", new Uint8Array(500)).f], {
      s1: "T/Malena.mp3",
      s2: "T/noise.wav",
    });
    expect(await a.lyricsFor("s1")).toBeNull();
    expect(await a.lyricsFor("s2")).toBeNull();
    expect(await a.lyricsFor("nobody")).toBeNull();
    expect(await new LocalAdapter(() => null).lyricsFor("s1")).toBeNull();
  });

  it("a file that cannot be read: null, never an error", async () => {
    const song = file("T/Malena.mp3", mp3([uslt(LETRA)]));
    song.f.slice = () => {
      throw new DOMException("gone", "NotReadableError");
    };
    const a = await folder([song.f], { s1: "T/Malena.mp3" });
    await expect(a.lyricsFor("s1")).resolves.toBeNull();
    const lrc = file("T/Uno.lrc", LRC);
    lrc.f.arrayBuffer = () => Promise.reject(new DOMException("gone", "NotReadableError"));
    const b = await folder([file("T/Uno.mp3", mp3([uslt(LETRA)])).f, lrc.f], { s1: "T/Uno.mp3" });
    // the sidecar cannot be read: the tag still serves
    await expect(b.lyricsFor("s1")).resolves.toEqual({ text: LETRA });
  });

  it("reading lyrics decodes nothing and prepares nothing (the playback path is not touched)", async () => {
    const decode = vi.fn();
    const a = new LocalAdapter(() => ({ decodeAudioData: decode }));
    const song = file("T/Malena.mp3", mp3([uslt(LETRA)]));
    await a.useFileList([song.f], "T");
    a.matches = { s1: { path: "T/Malena.mp3", size: song.f.size, lastModified: 1, score: 1 } };
    const prepare = vi.spyOn(a, "prepare");
    await a.lyricsFor("s1");
    expect(decode).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
  });
});

describe("whichever adapter of the page holds the folder answers (localLyricsFor)", () => {
  it("finds the side's lyrics in a linked folder, and null for a side with no file", async () => {
    await folder([file("T/Malena.mp3", mp3([uslt(LETRA)])).f], { "side-77": "T/Malena.mp3" });
    expect(await localLyricsFor("side-77")).toEqual({ text: LETRA });
    expect(await localLyricsFor("side-78")).toBeNull();
  });
});
