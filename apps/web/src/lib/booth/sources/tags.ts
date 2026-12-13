/**
 * Minimal tag reader for the booth's folder index (round7-booth.md §8.1): ID3v2 (2.2/2.3/2.4) text frames, the
 * ID3v1 trailer, MP4 `ilst` atoms and the FLAC VorbisComment block. Pure over bytes: the adapter reads the first
 * 256 KB and the last 128 bytes of a file; vitest feeds synthetic buffers. No dependency.
 *
 * 2026-12: the lyrics a file carries (`readTagLyrics`, at the end of this file): ID3v2 USLT / SYLT, MP4 `©lyr`, the
 * Vorbis LYRICS comment. Read on their own, for one file at a time, never with the index's tags.
 */
export interface Tags {
  title?: string;
  artist?: string;
  album?: string;
  year?: number;
}
/** How much of a file's head is read for tags. */
export const TAG_HEAD_BYTES = 256 * 1024;

const latin1 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]!);
  return s;
};
const utf8 = (b: Uint8Array) => {
  try {
    return new TextDecoder("utf-8").decode(b);
  } catch {
    return latin1(b);
  }
};
const utf16 = (b: Uint8Array, be: boolean) => {
  try {
    return new TextDecoder(be ? "utf-16be" : "utf-16le").decode(b);
  } catch {
    return "";
  }
};
const clean = (s: string) => s.replace(/\0+$/g, "").replace(/\0/g, " / ").trim();
const yearOf = (s?: string) => {
  const m = s?.match(/\b(1[89]\d\d|20\d\d)\b/);
  return m ? Number(m[1]) : undefined;
};

/** ID3v2 text frame payload: encoding byte then text. */
function id3Text(b: Uint8Array): string {
  if (!b.length) return "";
  const enc = b[0]!;
  const body = b.subarray(1);
  if (enc === 0) return clean(latin1(body));
  if (enc === 3) return clean(utf8(body));
  if (enc === 2) return clean(utf16(body, true));
  // 1: UTF-16 with BOM
  if (body.length >= 2 && body[0] === 0xff && body[1] === 0xfe) return clean(utf16(body.subarray(2), false));
  if (body.length >= 2 && body[0] === 0xfe && body[1] === 0xff) return clean(utf16(body.subarray(2), true));
  return clean(utf16(body, false));
}
const syncsafe = (b: Uint8Array, o: number) =>
  ((b[o]! & 0x7f) << 21) | ((b[o + 1]! & 0x7f) << 14) | ((b[o + 2]! & 0x7f) << 7) | (b[o + 3]! & 0x7f);
const u32 = (b: Uint8Array, o: number) =>
  ((b[o]! << 24) | (b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!) >>> 0;
const u24 = (b: Uint8Array, o: number) => (b[o]! << 16) | (b[o + 1]! << 8) | b[o + 2]!;

export function readId3v2(head: Uint8Array): Tags | null {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return null;
  const version = head[3]!;
  const flags = head[5]!;
  const size = syncsafe(head, 6);
  let o = 10;
  if (version >= 3 && flags & 0x40) o += version === 4 ? syncsafe(head, 10) : u32(head, 10) + 4;
  const end = Math.min(head.length, 10 + size);
  const tags: Tags = {};
  const want: Record<string, keyof Tags> = {
    TIT2: "title",
    TPE1: "artist",
    TALB: "album",
    TYER: "year",
    TDRC: "year",
    TORY: "year",
    TDOR: "year",
    TT2: "title",
    TP1: "artist",
    TAL: "album",
    TYE: "year",
  };
  while (o + (version === 2 ? 6 : 10) <= end) {
    let id: string;
    let len: number;
    let hdr: number;
    if (version === 2) {
      id = latin1(head.subarray(o, o + 3));
      len = u24(head, o + 3);
      hdr = 6;
    } else {
      id = latin1(head.subarray(o, o + 4));
      len = version === 4 ? syncsafe(head, o + 4) : u32(head, o + 4);
      hdr = 10;
    }
    if (!/^[A-Z0-9]{3,4}$/.test(id) || len <= 0) break;
    const key = want[id];
    if (key) {
      const text = id3Text(head.subarray(o + hdr, Math.min(end, o + hdr + len)));
      if (key === "year") tags.year ??= yearOf(text);
      else tags[key] ??= text || undefined;
    }
    o += hdr + len;
  }
  return tags;
}

export function readId3v1(tail: Uint8Array): Tags | null {
  if (tail.length < 128) return null;
  const b = tail.subarray(tail.length - 128);
  if (latin1(b.subarray(0, 3)) !== "TAG") return null;
  const f = (a: number, n: number) => clean(latin1(b.subarray(a, a + n)));
  const tags: Tags = {};
  const title = f(3, 30);
  const artist = f(33, 30);
  const album = f(63, 30);
  if (title) tags.title = title;
  if (artist) tags.artist = artist;
  if (album) tags.album = album;
  tags.year = yearOf(f(93, 4));
  return tags;
}

/** MP4/M4A: moov → udta → meta → ilst → ©nam/©ART/©alb/©day (only when `moov` sits in the head). */
export function readMp4(head: Uint8Array): Tags | null {
  if (head.length < 12 || latin1(head.subarray(4, 8)) !== "ftyp") return null;
  const tags: Tags = {};
  const names: Record<string, keyof Tags> = {
    "©nam": "title",
    "©ART": "artist",
    "©alb": "album",
    "©day": "year",
  };
  const walk = (start: number, end: number, depth: number) => {
    let o = start;
    while (o + 8 <= end) {
      let size = u32(head, o);
      const type = latin1(head.subarray(o + 4, o + 8));
      let hdr = 8;
      if (size === 1) {
        // 64-bit size: low 32 bits are enough for a tag atom
        size = u32(head, o + 12);
        hdr = 16;
      } else if (size === 0) size = end - o;
      if (size < hdr) return;
      const inner = Math.min(end, o + size);
      if (type === "moov" || type === "udta" || type === "ilst") walk(o + hdr, inner, depth + 1);
      else if (type === "meta") walk(o + hdr + 4, inner, depth + 1);
      else if (names[type]) {
        // the atom holds a `data` atom: 8 header + 4 type/flags + 4 locale, then the text
        let p = o + hdr;
        while (p + 16 <= inner) {
          const dsize = u32(head, p);
          if (latin1(head.subarray(p + 4, p + 8)) === "data" && dsize >= 16) {
            const text = clean(utf8(head.subarray(p + 16, Math.min(inner, p + dsize))));
            const key = names[type]!;
            if (key === "year") tags.year ??= yearOf(text);
            else tags[key] ??= text || undefined;
            break;
          }
          if (dsize < 8) break;
          p += dsize;
        }
      }
      o += size;
    }
  };
  walk(0, head.length, 0);
  return tags;
}

/** FLAC: metadata blocks after "fLaC"; block type 4 is the VorbisComment (TITLE/ARTIST/ALBUM/DATE). */
export function readFlac(head: Uint8Array): Tags | null {
  if (head.length < 8 || latin1(head.subarray(0, 4)) !== "fLaC") return null;
  let o = 4;
  while (o + 4 <= head.length) {
    const h = head[o]!;
    const last = !!(h & 0x80);
    const type = h & 0x7f;
    const len = u24(head, o + 1);
    o += 4;
    if (type === 4) return parseVorbis(head.subarray(o, Math.min(head.length, o + len)));
    if (last) break;
    o += len;
  }
  return {};
}
function parseVorbis(b: Uint8Array): Tags {
  const tags: Tags = {};
  const le32 = (o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
  let o = 0;
  if (o + 4 > b.length) return tags;
  const vendor = le32(o);
  o += 4 + vendor;
  if (o + 4 > b.length) return tags;
  const count = le32(o);
  o += 4;
  for (let i = 0; i < count && o + 4 <= b.length; i++) {
    const len = le32(o);
    o += 4;
    const kv = utf8(b.subarray(o, Math.min(b.length, o + len)));
    o += len;
    const eq = kv.indexOf("=");
    if (eq < 0) continue;
    const k = kv.slice(0, eq).toUpperCase();
    const v = clean(kv.slice(eq + 1));
    if (k === "TITLE") tags.title ??= v;
    else if (k === "ARTIST" || k === "ALBUMARTIST") tags.artist ??= v;
    else if (k === "ALBUM") tags.album ??= v;
    else if (k === "DATE" || k === "YEAR" || k === "ORIGINALDATE") tags.year ??= yearOf(v);
  }
  return tags;
}

/** Tags from the head and the tail of a file, whatever the container; `{}` when nothing readable. */
export function readTags(head: Uint8Array, tail?: Uint8Array): Tags {
  const v2 = readId3v2(head);
  const mp4 = v2 ? null : readMp4(head);
  const flac = v2 || mp4 ? null : readFlac(head);
  const v1 = tail ? readId3v1(tail) : null;
  const out: Tags = {};
  for (const t of [v2, mp4, flac, v1]) {
    if (!t) continue;
    out.title ??= t.title;
    out.artist ??= t.artist;
    out.album ??= t.album;
    out.year ??= t.year;
  }
  return out;
}

/* ---------- 2026-12: the lyrics a file carries ---------- */

/**
 * What a file's tags say its lyrics are. `text`: the words as written (an LRC text keeps its stamps; lib/lyrics.ts
 * reads them); `lines`: ID3's own timed lines (SYLT). `need`: the bytes given end before the tags do and no lyrics
 * were whole inside them: read the file's first `need` bytes and ask again (the caller decides whether that is too
 * much). Never half a text: a lyrics field that is cut short is not returned.
 */
export interface TagLyrics {
  text?: string;
  lines?: Array<{ at: number; text: string }>;
  need?: number;
}
/** lyrics longer than this are not lyrics (a tag that holds something else) */
const LYRICS_CHARS_MAX = 200_000;
const tidy = (s: string) => s.replace(/\0+$/g, "").replace(/\0/g, "").replace(/\r\n?/g, "\n").trim();
const lyricText = (s: string): string | undefined => {
  const x = tidy(s);
  return x && x.length <= LYRICS_CHARS_MAX ? x : undefined;
};
/** ID3's four text encodings */
function id3Decode(enc: number, b: Uint8Array): string {
  if (enc === 0) return latin1(b);
  if (enc === 3) return utf8(b);
  if (enc === 2) return utf16(b, true);
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return utf16(b.subarray(2), false);
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return utf16(b.subarray(2), true);
  return utf16(b, false);
}
/** where a terminated string ends in `b` from `from`: [end of the text, start of what follows] (no terminator: the end) */
function terminated(b: Uint8Array, from: number, enc: number): [number, number] {
  if (enc === 1 || enc === 2) {
    for (let i = from; i + 1 < b.length; i += 2) if (b[i] === 0 && b[i + 1] === 0) return [i, i + 2];
    return [b.length, b.length];
  }
  for (let i = from; i < b.length; i++) if (b[i] === 0) return [i, i + 1];
  return [b.length, b.length];
}
/** ID3 unsynchronisation undone: a 0x00 written after every 0xFF is dropped */
function deunsync(b: Uint8Array): Uint8Array {
  const out = new Uint8Array(b.length);
  let n = 0;
  for (let i = 0; i < b.length; i++) {
    out[n++] = b[i]!;
    if (b[i] === 0xff && b[i + 1] === 0) i++;
  }
  return out.subarray(0, n);
}

function id3Lyrics(head: Uint8Array): TagLyrics | null {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return null;
  const version = head[3]!;
  if (version < 2 || version > 4) return {};
  const flags = head[5]!;
  const tagEnd = 10 + syncsafe(head, 6);
  const cut = tagEnd > head.length;
  let body = head.subarray(10, Math.min(head.length, tagEnd));
  // 2.2 / 2.3: the scheme covers the whole tag, and the frame sizes are those before it
  if (version < 4 && flags & 0x80) body = deunsync(body);
  let o = 0;
  if (version >= 3 && flags & 0x40 && body.length >= 4)
    o = version === 4 ? syncsafe(body, 0) : u32(body, 0) + 4;
  const hdr = version === 2 ? 6 : 10;
  const out: TagLyrics = {};
  /** the walk ended on padding or the tag's end (not on the end of the bytes given) */
  let finished = false;
  while (o + hdr <= body.length) {
    const id = latin1(body.subarray(o, o + (version === 2 ? 3 : 4)));
    const len = version === 2 ? u24(body, o + 3) : version === 4 ? syncsafe(body, o + 4) : u32(body, o + 4);
    if (!/^[A-Z0-9]{3,4}$/.test(id) || len <= 0) {
      finished = true;
      break;
    }
    const start = o + hdr;
    const stop = start + len;
    const kind =
      id === "USLT" || id === "ULT"
        ? "text"
        : id === "SYLT" || id === "SLT"
          ? "timed"
          : id === "TXXX" || id === "TXX"
            ? "user"
            : null;
    if (kind) {
      // a lyrics frame that runs past the bytes given: not read in part
      if (stop > body.length) break;
      const f2 = version >= 3 ? body[o + 9]! : 0;
      const packed = version === 4 ? (f2 & 0x0c) !== 0 : version === 3 ? (f2 & 0xc0) !== 0 : false;
      if (!packed) {
        let p = body.subarray(start, stop);
        if (version === 4 && f2 & 0x01) p = p.subarray(4);
        if (version === 4 && f2 & 0x02) p = deunsync(p);
        if (kind === "text") out.text ??= id3Uslt(p);
        else if (kind === "timed") out.lines ??= id3Sylt(p);
        else out.text ??= id3UserLyrics(p);
      }
    }
    o = stop;
  }
  if (!finished && o + hdr > body.length && !cut) finished = true;
  if (out.text === undefined) delete out.text;
  if (out.lines === undefined) delete out.lines;
  if (out.text || out.lines) return out;
  return cut && !finished ? { need: tagEnd } : {};
}
/** USLT: encoding, language (3), a described content (terminated), the text */
function id3Uslt(p: Uint8Array): string | undefined {
  if (p.length < 5) return undefined;
  const enc = p[0]!;
  const [, after] = terminated(p, 4, enc);
  // (a frame with no terminator at all: some writers leave the description out)
  return lyricText(id3Decode(enc, p.subarray(after < p.length ? after : 4)));
}
/** TXXX: encoding, a description (terminated), the value: only the descriptions taggers use for lyrics */
function id3UserLyrics(p: Uint8Array): string | undefined {
  if (p.length < 3) return undefined;
  const enc = p[0]!;
  const [end, after] = terminated(p, 1, enc);
  const desc = tidy(id3Decode(enc, p.subarray(1, end)));
  if (!/^(unsynced ?lyrics|lyrics)$/i.test(desc)) return undefined;
  return lyricText(id3Decode(enc, p.subarray(after)));
}
/**
 * SYLT: encoding, language (3), the stamp format (2 = milliseconds; 1 = MPEG frames, which only the audio can
 * place: not read), a content type, a description (terminated), then each text (terminated) and its 4-byte stamp.
 */
function id3Sylt(p: Uint8Array): TagLyrics["lines"] {
  if (p.length < 7 || p[4] !== 2) return undefined;
  const enc = p[0]!;
  let o = terminated(p, 6, enc)[1];
  const lines: NonNullable<TagLyrics["lines"]> = [];
  while (o < p.length && lines.length < 5000) {
    const [end, after] = terminated(p, o, enc);
    if (after + 4 > p.length) break;
    const text = tidy(id3Decode(enc, p.subarray(o, end)).replace(/\n/g, " "));
    lines.push({ at: Math.round(u32(p, after) / 10) / 100, text });
    o = after + 4;
  }
  return lines.length >= 2 ? lines.sort((a, b) => a.at - b.at) : undefined;
}

/** MP4: moov → udta → meta → ilst → ©lyr → data (only when `moov` begins in the bytes given) */
function mp4Lyrics(b: Uint8Array): TagLyrics | null {
  if (b.length < 12 || latin1(b.subarray(4, 8)) !== "ftyp") return null;
  let text: string | undefined;
  let need = 0;
  const walk = (start: number, end: number, depth: number) => {
    let o = start;
    while (o + 8 <= Math.min(end, b.length) && text === undefined) {
      let size = u32(b, o);
      const type = latin1(b.subarray(o + 4, o + 8));
      let hdr = 8;
      if (size === 1) {
        if (o + 16 > b.length) return;
        // a 64-bit size: beyond 4 GB it is not a tag atom
        if (u32(b, o + 8) !== 0) return;
        size = u32(b, o + 12);
        hdr = 16;
      } else if (size === 0) size = Math.min(end, b.length) - o;
      if (size < hdr) return;
      const inner = o + size;
      if (type === "moov" || type === "udta" || type === "ilst" || type === "meta") {
        if (depth < 6) walk(o + hdr + (type === "meta" ? 4 : 0), inner, depth + 1);
        // the words may sit in the part of `moov` these bytes do not reach
        if (type === "moov" && inner > b.length && text === undefined) need = inner;
      } else if (type === "©lyr" && inner <= b.length) {
        let p = o + hdr;
        while (p + 16 <= inner) {
          const dsize = u32(b, p);
          if (dsize < 8 || p + dsize > inner) break;
          if (latin1(b.subarray(p + 4, p + 8)) === "data" && dsize >= 16) {
            const body = b.subarray(p + 16, p + dsize);
            text = lyricText((u32(b, p + 8) & 0xffffff) === 2 ? utf16(body, true) : utf8(body));
            break;
          }
          p += dsize;
        }
      }
      o = inner;
    }
  };
  walk(0, Number.MAX_SAFE_INTEGER, 0);
  if (text) return { text };
  return need > b.length ? { need } : {};
}

/** FLAC: the VorbisComment block's LYRICS (or UNSYNCEDLYRICS, SYNCEDLYRICS) */
function flacLyrics(b: Uint8Array): TagLyrics | null {
  if (b.length < 4 || latin1(b.subarray(0, 4)) !== "fLaC") return null;
  let o = 4;
  for (let i = 0; i < 4096; i++) {
    // the next block's header is past these bytes
    if (o + 4 > b.length) return { need: o + 4 };
    const last = !!(b[o]! & 0x80);
    const type = b[o]! & 0x7f;
    const len = u24(b, o + 1);
    o += 4;
    if (type === 4) {
      if (o + len > b.length) return { need: o + len };
      const text = vorbisLyrics(b.subarray(o, o + len));
      return text ? { text } : {};
    }
    if (last) return {};
    o += len;
  }
  return {};
}
function vorbisLyrics(b: Uint8Array): string | undefined {
  const le32 = (o: number) => (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16) | (b[o + 3]! << 24)) >>> 0;
  if (b.length < 4) return undefined;
  let o = 4 + le32(0);
  if (o + 4 > b.length) return undefined;
  const count = le32(o);
  o += 4;
  let plain: string | undefined;
  for (let i = 0; i < count && o + 4 <= b.length; i++) {
    const len = le32(o);
    o += 4;
    if (o + len > b.length) break;
    // (the key is ASCII and short: only the comments that can be lyrics are decoded)
    const key = latin1(b.subarray(o, o + Math.min(len, 20)))
      .split("=")[0]!
      .toUpperCase();
    if (key === "LYRICS" || key === "UNSYNCEDLYRICS" || key === "UNSYNCED LYRICS" || key === "SYNCEDLYRICS") {
      const v = lyricText(utf8(b.subarray(o + key.length + 1, o + len)));
      // a synced text wins over the plain one beside it
      if (v && key === "SYNCEDLYRICS") return v;
      plain ??= v;
    }
    o += len;
  }
  return plain;
}

/**
 * The lyrics in a file's tags, from the first bytes of the file. Never throws: bytes that are not tags, or tags
 * that lie about their sizes, give `{}`.
 */
export function readTagLyrics(head: Uint8Array): TagLyrics {
  try {
    const r = id3Lyrics(head) ?? mp4Lyrics(head) ?? flacLyrics(head) ?? {};
    if (r.need !== undefined && !(Number.isFinite(r.need) && r.need > head.length)) delete r.need;
    return r;
  } catch {
    return {};
  }
}

/** The text of a sidecar `.lrc` file: UTF-8 (with or without a BOM), UTF-16 with a BOM, else Latin-1 / Windows-1252. */
export function decodeLyricsText(b: Uint8Array): string {
  try {
    if (b.length >= 3 && b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return tidy(utf8(b.subarray(3)));
    if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return tidy(utf16(b.subarray(2), false));
    if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return tidy(utf16(b.subarray(2), true));
    try {
      return tidy(new TextDecoder("utf-8", { fatal: true }).decode(b));
    } catch {
      try {
        return tidy(new TextDecoder("windows-1252").decode(b));
      } catch {
        return tidy(latin1(b));
      }
    }
  } catch {
    return "";
  }
}
