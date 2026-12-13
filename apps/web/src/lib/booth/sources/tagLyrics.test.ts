import { describe, expect, it } from "vitest";
import { decodeLyricsText, readTagLyrics, TAG_HEAD_BYTES } from "./tags";

/**
 * 2026-12 — lyrics the DJ's own file carries (lib/booth/sources/tags.ts `readTagLyrics`): ID3v2 USLT / SYLT (and
 * the TXXX "LYRICS" some taggers write), MP4 `©lyr`, FLAC's Vorbis LYRICS. Synthetic buffers; the reader sees only
 * the head of a file, so every format is also cut short here: it must say how many bytes it needs, or nothing, and
 * never throw or hand back half a text.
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
const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const safe32 = (n: number) => [(n >> 21) & 127, (n >> 14) & 127, (n >> 7) & 127, n & 127];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const utf16le = (s: string) => {
  const out: number[] = [0xff, 0xfe];
  for (const c of s) {
    const u = c.charCodeAt(0);
    out.push(u & 255, u >> 8);
  }
  return out;
};

/* ---------- ID3v2 ---------- */
const frame = (id: string, payload: Uint8Array | number[], v = 3, flags = [0, 0]) =>
  cat(ascii(id), v === 4 ? safe32(payload.length) : be32(payload.length), flags, payload);
const id3 = (frames: Uint8Array[], v = 3, flags = 0) => {
  const body = cat(...frames);
  return cat(ascii("ID3"), [v, 0, flags], safe32(body.length), body);
};
const uslt = (text: string, v = 3) => frame("USLT", cat([3], ascii("spa"), [0], enc.encode(text)), v);
const apic = (bytes: number) => frame("APIC", new Uint8Array(bytes).fill(7));
const LETRA = "Malena canta el tango\ncomo ninguna\ny en cada verso pone su corazón";

describe("ID3v2: USLT, SYLT, TXXX", () => {
  it("reads USLT in UTF-8 (2.3 and 2.4), keeping the line breaks", () => {
    expect(readTagLyrics(id3([frame("TIT2", cat([3], enc.encode("Malena"))), uslt(LETRA)]))).toEqual({
      text: LETRA,
    });
    expect(readTagLyrics(id3([uslt(LETRA, 4)], 4))).toEqual({ text: LETRA });
  });

  it("reads USLT in UTF-16 with a described content and Windows line ends", () => {
    const payload = cat([1], ascii("spa"), utf16le("letra"), [0, 0], utf16le("Uno\r\nDos\rTres"));
    expect(readTagLyrics(id3([frame("USLT", payload)])).text).toBe("Uno\nDos\nTres");
    // Latin-1
    const l1 = cat([0], ascii("spa"), [0], [0x63, 0x6f, 0x72, 0x61, 0x7a, 0xf3, 0x6e]);
    expect(readTagLyrics(id3([frame("USLT", l1)])).text).toBe("corazón");
  });

  it("reads the ID3v2.2 ULT frame", () => {
    const payload = cat([0], ascii("spa"), [0], ascii("Uno\nDos"));
    const body = cat(ascii("ULT"), [0, 0, payload.length], payload);
    expect(readTagLyrics(cat(ascii("ID3"), [2, 0, 0], safe32(body.length), body)).text).toBe("Uno\nDos");
  });

  it("an LRC text kept in USLT stays as written (its stamps are read later)", () => {
    const lrc = "[00:12.00]Malena canta el tango\n[00:17.50]como ninguna";
    expect(readTagLyrics(id3([uslt(lrc)])).text).toBe(lrc);
  });

  it("reads SYLT with millisecond stamps as timed lines, beside the USLT text", () => {
    const sylt = frame(
      "SYLT",
      cat(
        [3],
        ascii("spa"),
        [2, 1],
        [0],
        enc.encode("Malena canta el tango"),
        [0],
        be32(12_000),
        enc.encode("\ncomo ninguna"),
        [0],
        be32(17_500),
      ),
    );
    expect(readTagLyrics(id3([sylt, uslt(LETRA)]))).toEqual({
      text: LETRA,
      lines: [
        { at: 12, text: "Malena canta el tango" },
        { at: 17.5, text: "como ninguna" },
      ],
    });
    // stamps counted in MPEG frames cannot be placed without the audio: left out, never guessed
    const frames = frame("SYLT", cat([3], ascii("spa"), [1, 1], [0], enc.encode("Uno"), [0], be32(400)));
    expect(readTagLyrics(id3([frames]))).toEqual({});
  });

  it("reads the TXXX frame some taggers write (LYRICS, UNSYNCEDLYRICS), and no other TXXX", () => {
    const txxx = (desc: string, value: string) =>
      frame("TXXX", cat([3], enc.encode(desc), [0], enc.encode(value)));
    expect(readTagLyrics(id3([txxx("replaygain_track_gain", "-6 dB"), txxx("LYRICS", LETRA)])).text).toBe(
      LETRA,
    );
    expect(readTagLyrics(id3([txxx("UNSYNCEDLYRICS", LETRA)])).text).toBe(LETRA);
    expect(readTagLyrics(id3([txxx("comment", "x")]))).toEqual({});
  });

  it("undoes unsynchronisation (2.3 tag flag, 2.4 frame flag) and skips a 2.4 data length indicator", () => {
    // ÿ is 0xFF in Latin-1: unsynchronised it is written FF 00
    const plain = cat([0], ascii("spa"), [0], [0xff, 0x41]);
    const unsynced = cat([0], ascii("spa"), [0], [0xff, 0x00, 0x41]);
    // 2.3: frame sizes are those before the scheme was applied to the whole tag
    const body = cat(ascii("USLT"), be32(plain.length), [0, 0], unsynced);
    expect(readTagLyrics(cat(ascii("ID3"), [3, 0, 0x80], safe32(body.length), body)).text).toBe("ÿA");
    const f24 = frame("USLT", cat(safe32(plain.length), unsynced), 4, [0, 0x03]);
    expect(readTagLyrics(id3([f24], 4)).text).toBe("ÿA");
  });

  it("a compressed or encrypted lyrics frame is left alone", () => {
    expect(
      readTagLyrics(id3([frame("USLT", cat([3], ascii("spa"), [0], ascii("x")), 4, [0, 0x08])], 4)),
    ).toEqual({});
    expect(
      readTagLyrics(id3([frame("USLT", cat([3], ascii("spa"), [0], ascii("x")), 3, [0, 0x80])])),
    ).toEqual({});
  });

  it("no lyrics in a whole tag: nothing, and nothing more is asked for", () => {
    expect(readTagLyrics(id3([frame("TIT2", cat([3], enc.encode("Malena")))]))).toEqual({});
    // padding after the last frame
    expect(readTagLyrics(id3([frame("TIT2", cat([3], enc.encode("Malena"))), new Uint8Array(64)]))).toEqual(
      {},
    );
  });

  it("the head cut inside a cover that sits before the lyrics: it asks for the whole tag, then reads them", () => {
    const whole = id3([apic(400_000), uslt(LETRA)]);
    const head = whole.subarray(0, TAG_HEAD_BYTES);
    expect(readTagLyrics(head)).toEqual({ need: whole.length });
    expect(readTagLyrics(whole)).toEqual({ text: LETRA });
  });

  it("the head cut in the middle of the lyrics frame: never half a text", () => {
    const whole = id3([uslt(LETRA)]);
    for (const cutAt of [whole.length - 1, whole.length - 20, 30, 12, 10, 5])
      expect(readTagLyrics(whole.subarray(0, cutAt)), String(cutAt)).toEqual(
        cutAt >= 10 ? { need: whole.length } : {},
      );
  });

  it("lyrics that sit whole inside the head are read although the tag goes on past it", () => {
    const whole = id3([uslt(LETRA), apic(400_000)]);
    expect(readTagLyrics(whole.subarray(0, TAG_HEAD_BYTES))).toEqual({ text: LETRA });
  });
});

/* ---------- MP4 ---------- */
const atom = (type: string | number[], ...kids: Array<Uint8Array | number[]>) => {
  const body = cat(...kids);
  return cat(be32(8 + body.length), typeof type === "string" ? ascii(type) : type, body);
};
const LYR = [0xa9, ...ascii("lyr")];
const data = (text: Uint8Array | number[], type = 1) => atom("data", be32(type), [0, 0, 0, 0], text);
const m4a = (...ilst: Uint8Array[]) =>
  cat(
    atom("ftyp", ascii("M4A "), [0, 0, 0, 0]),
    atom("moov", atom("udta", atom("meta", [0, 0, 0, 0], atom("ilst", ...ilst)))),
  );

describe("MP4: ©lyr", () => {
  it("reads ©lyr (UTF-8), beside the other atoms", () => {
    const f = m4a(
      atom([0xa9, ...ascii("nam")], data(enc.encode("Malena"))),
      atom(LYR, data(enc.encode(LETRA))),
    );
    expect(readTagLyrics(f)).toEqual({ text: LETRA });
  });

  it("reads ©lyr in UTF-16 (data type 2)", () => {
    const be = [...LETRA].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 255]);
    expect(readTagLyrics(m4a(atom(LYR, data(be, 2)))).text).toBe(LETRA);
  });

  it("no ©lyr: nothing", () => {
    expect(readTagLyrics(m4a(atom([0xa9, ...ascii("nam")], data(enc.encode("Malena")))))).toEqual({});
  });

  it("moov runs past the head (a cover before the lyrics): it asks for moov's end, then reads them", () => {
    const whole = m4a(
      atom("covr", data(new Uint8Array(400_000).fill(9), 13)),
      atom(LYR, data(enc.encode(LETRA))),
    );
    expect(readTagLyrics(whole.subarray(0, TAG_HEAD_BYTES))).toEqual({ need: whole.length });
    expect(readTagLyrics(whole)).toEqual({ text: LETRA });
  });

  it("cut inside ©lyr: never half a text", () => {
    const whole = m4a(atom(LYR, data(enc.encode(LETRA))));
    for (let cutAt = 12; cutAt < whole.length; cutAt += 7) {
      const r = readTagLyrics(whole.subarray(0, cutAt));
      expect(r.text, String(cutAt)).toBeUndefined();
    }
    expect(readTagLyrics(whole.subarray(0, whole.length - 5))).toEqual({ need: whole.length });
  });

  it("the audio first and moov at the end of the file: nothing is asked for (the words come from elsewhere)", () => {
    const f = cat(
      atom("ftyp", ascii("M4A "), [0, 0, 0, 0]),
      be32(8 + 5_000_000),
      ascii("mdat"),
      new Uint8Array(1000),
    );
    expect(readTagLyrics(f)).toEqual({});
  });
});

/* ---------- FLAC ---------- */
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const block = (type: number, body: Uint8Array | number[], last = false) =>
  cat(
    [(last ? 0x80 : 0) | type, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255],
    body,
  );
const comments = (kv: string[]) =>
  cat(
    le32(3),
    ascii("tdj"),
    le32(kv.length),
    ...kv.map((s) => cat(le32(enc.encode(s).length), enc.encode(s))),
  );
const flac = (...blocks: Uint8Array[]) => cat(ascii("fLaC"), ...blocks);
const STREAMINFO = block(0, new Uint8Array(34));

describe("FLAC: the Vorbis LYRICS comment", () => {
  it("reads LYRICS and UNSYNCEDLYRICS (any case of the key)", () => {
    expect(
      readTagLyrics(flac(STREAMINFO, block(4, comments(["TITLE=Malena", `LYRICS=${LETRA}`]), true))),
    ).toEqual({
      text: LETRA,
    });
    expect(readTagLyrics(flac(STREAMINFO, block(4, comments([`unsyncedlyrics=${LETRA}`]), true))).text).toBe(
      LETRA,
    );
  });

  it("no LYRICS comment: nothing", () => {
    expect(readTagLyrics(flac(STREAMINFO, block(4, comments(["TITLE=Malena"]), true)))).toEqual({});
    expect(readTagLyrics(flac(STREAMINFO.subarray(0), block(1, new Uint8Array(8), true)))).toEqual({});
  });

  it("a picture before the comments pushes them past the head: it asks for more, step by step, then reads them", () => {
    const whole = flac(
      STREAMINFO,
      block(6, new Uint8Array(400_000)),
      block(4, comments([`LYRICS=${LETRA}`]), true),
    );
    const first = readTagLyrics(whole.subarray(0, TAG_HEAD_BYTES));
    expect(first.text).toBeUndefined();
    expect(first.need).toBeGreaterThan(TAG_HEAD_BYTES);
    const second = readTagLyrics(whole.subarray(0, first.need));
    expect(second.need).toBe(whole.length);
    expect(readTagLyrics(whole.subarray(0, second.need))).toEqual({ text: LETRA });
  });

  it("cut inside the comments: never half a text", () => {
    const whole = flac(STREAMINFO, block(4, comments(["TITLE=Malena", `LYRICS=${LETRA}`]), true));
    for (let cutAt = 4; cutAt < whole.length; cutAt += 5) {
      const r = readTagLyrics(whole.subarray(0, cutAt));
      expect(r.text, String(cutAt)).toBeUndefined();
      expect(r.need, String(cutAt)).toBeGreaterThan(cutAt);
    }
  });
});

describe("whatever the bytes: never a throw", () => {
  it("empty, tiny, random and hostile buffers", () => {
    expect(readTagLyrics(new Uint8Array(0))).toEqual({});
    expect(readTagLyrics(new Uint8Array(3))).toEqual({});
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed;
    };
    const heads = [
      ascii("ID3\x03\x00\x00"),
      ascii("ID3\x04\x00\x80"),
      ascii("fLaC"),
      [0, 0, 0, 24, ...ascii("ftyp")],
    ];
    for (let i = 0; i < 600; i++) {
      const b = new Uint8Array(8 + (rnd() % 400));
      for (let k = 0; k < b.length; k++) b[k] = rnd() & 255;
      b.set(heads[i % heads.length]!.slice(0, b.length));
      expect(() => readTagLyrics(b)).not.toThrow();
      const r = readTagLyrics(b);
      if (r.need !== undefined) expect(Number.isFinite(r.need) && r.need > b.length).toBe(true);
    }
    // sizes that claim the whole address space
    const huge = cat(
      ascii("ID3"),
      [4, 0, 0],
      [0x7f, 0x7f, 0x7f, 0x7f],
      ascii("USLT"),
      [0x7f, 0x7f, 0x7f, 0x7f],
      [0, 0],
      [3],
    );
    expect(() => readTagLyrics(huge)).not.toThrow();
    const hugeMp4 = cat(
      atom("ftyp", ascii("M4A ")),
      [0xff, 0xff, 0xff, 0xff],
      ascii("moov"),
      [0xff, 0xff, 0xff, 0xff],
      ascii("udta"),
    );
    expect(() => readTagLyrics(hugeMp4)).not.toThrow();
  });
});

describe("a sidecar .lrc file's text", () => {
  it("UTF-8 with or without a BOM, UTF-16 with one, and Latin-1 when it is not UTF-8", () => {
    expect(decodeLyricsText(enc.encode("[00:01.00]corazón"))).toBe("[00:01.00]corazón");
    expect(decodeLyricsText(cat([0xef, 0xbb, 0xbf], enc.encode("corazón")))).toBe("corazón");
    expect(decodeLyricsText(new Uint8Array(utf16le("corazón")))).toBe("corazón");
    expect(decodeLyricsText(new Uint8Array([0x63, 0x6f, 0x72, 0x61, 0x7a, 0xf3, 0x6e]))).toBe("corazón");
    expect(decodeLyricsText(new Uint8Array(0))).toBe("");
  });
});
