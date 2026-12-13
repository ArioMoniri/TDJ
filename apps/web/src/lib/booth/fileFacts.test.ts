import { describe, expect, it } from "vitest";
import { fileFacts, isLossy, qualityWarning, readHeader, sniffFormat } from "./fileFacts";

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u32be = (n: number) => u32le(n).reverse();
const bytes = (...parts: Array<number[] | number>) => new Uint8Array(parts.flat());
const pad = (n: number) => new Array<number>(n).fill(0);

/** MPEG-1 Layer III, 128 kbps, 44.1 kHz, joint stereo */
const MP3_FRAME = [0xff, 0xfb, 0x90, 0x64];
/** ADTS, MPEG-4 AAC LC, 44.1 kHz (index 4), 2 channels */
const ADTS_FRAME = [0xff, 0xf1, 0x50, 0x80, 0x00, 0x1f, 0xfc];

function wav(rate: number, channels = 2) {
  return bytes(
    ascii("RIFF"),
    u32le(36),
    ascii("WAVE"),
    ascii("fmt "),
    u32le(16),
    [1, 0, channels, 0],
    u32le(rate),
    u32le(rate * channels * 2),
    [channels * 2, 0, 16, 0],
    ascii("data"),
    u32le(0),
  );
}
/** 80-bit IEEE extended, big-endian, of a positive integer rate */
function ext80(rate: number) {
  const exp = Math.floor(Math.log2(rate));
  const mant = BigInt(Math.round(rate * 2 ** (63 - exp)));
  const e = exp + 16383;
  return [e >> 8, e & 255, ...u32be(Number(mant >> 32n)), ...u32be(Number(mant & 0xffffffffn))];
}
function aiff(rate: number, kind = "AIFF") {
  return bytes(
    ascii("FORM"),
    u32be(46),
    ascii(kind),
    ascii("COMM"),
    u32be(18),
    [0, 2],
    u32be(1000),
    [0, 16],
    ext80(rate),
  );
}
function flac(rate: number) {
  // STREAMINFO: 10 bytes of block / frame sizes, then 20 bits of sample rate, 3 of channels − 1, 5 of bits − 1
  const packed = [(rate >> 12) & 255, (rate >> 4) & 255, ((rate & 15) << 4) | (1 << 1)];
  return bytes(ascii("fLaC"), [0x80, 0, 0, 34], pad(10), packed, pad(21));
}
function ogg(payload: number[]) {
  return bytes(ascii("OggS"), [0, 2], pad(8), pad(4), pad(4), pad(4), [1, payload.length], payload);
}
const vorbis = (rate: number) => ogg([1, ...ascii("vorbis"), ...u32le(0), 2, ...u32le(rate), ...pad(13)]);
const opus = (rate: number) => ogg([...ascii("OpusHead"), 1, 2, 0, 0, ...u32le(rate), 0, 0, 0]);
const box = (type: string, body: number[]) => [...u32be(8 + body.length), ...ascii(type), ...body];
function m4a(rate: number, codec = "mp4a", moovLast = false) {
  const ftyp = box("ftyp", [...ascii("M4A "), ...u32be(0), ...ascii("isom")]);
  const mdhd = box("mdhd", [...u32be(0), ...u32be(0), ...u32be(0), ...u32be(rate), ...u32be(rate * 180)]);
  const stsd = box("stsd", [...u32be(0), ...u32be(1), ...box(codec, pad(28))]);
  const moov = box("moov", box("trak", box("mdia", [...mdhd, ...box("minf", box("stbl", stsd))])));
  const mdat = box("mdat", pad(64));
  return bytes(ftyp, ...(moovLast ? [mdat, moov] : [moov, mdat]));
}
/** an ID3v2.3 tag of `body` bytes (sync-safe size) */
const id3 = (body: number) => [...ascii("ID3"), 3, 0, 0, 0, 0, (body >> 7) & 127, body & 127, ...pad(body)];

describe("sniffFormat: the real format from the header bytes", () => {
  it("MP3 from a bare frame sync (0xFFEx) and after an ID3v2 tag", () => {
    expect(sniffFormat(bytes(MP3_FRAME, pad(32)), "a.bin")).toBe("mp3");
    expect(sniffFormat(bytes(id3(300), MP3_FRAME, pad(32)), "a.bin")).toBe("mp3");
  });
  it("an ID3 tag longer than the bytes in hand is still an MP3 unless the name says otherwise", () => {
    const head = bytes(id3(300)).subarray(0, 64);
    expect(sniffFormat(head, "a.bin")).toBe("mp3");
    expect(sniffFormat(head, "a.aac")).toBe("aac");
  });
  it("AAC from an ADTS sync (layer bits 00), not mistaken for MP3", () => {
    expect(sniffFormat(bytes(ADTS_FRAME, pad(32)), "a.mp3")).toBe("aac");
  });
  it("FLAC from fLaC, also behind an ID3 tag", () => {
    expect(sniffFormat(flac(44100), "a.mp3", "audio/mpeg")).toBe("flac");
    expect(sniffFormat(bytes(id3(20), ...flac(44100)), "a.mp3")).toBe("flac");
  });
  it("WAV from RIFF....WAVE; another RIFF file is not a WAV", () => {
    expect(sniffFormat(wav(44100), "a.bin")).toBe("wav");
    expect(sniffFormat(bytes(ascii("RIFF"), u32le(4), ascii("AVI "), pad(16)), "a.bin")).toBe("unknown");
  });
  it("AIFF from FORM....AIFF and FORM....AIFC", () => {
    expect(sniffFormat(aiff(44100), "a.bin")).toBe("aiff");
    expect(sniffFormat(aiff(44100, "AIFC"), "a.bin")).toBe("aiff");
  });
  it("Ogg Vorbis and Opus from OggS and the first packet", () => {
    expect(sniffFormat(vorbis(44100), "a.bin")).toBe("ogg");
    expect(sniffFormat(opus(48000), "a.ogg")).toBe("opus");
  });
  it("M4A from ftyp; Apple Lossless inside it is told apart from AAC", () => {
    expect(sniffFormat(m4a(44100), "a.bin")).toBe("m4a");
    expect(sniffFormat(m4a(44100, "alac"), "a.m4a")).toBe("alac");
    expect(sniffFormat(m4a(44100, "alac", true), "a.m4a")).toBe("alac");
  });
  it("falls back to the MIME type, then the extension, when the bytes say nothing", () => {
    const none = bytes(pad(64));
    expect(sniffFormat(none, "a.bin", "audio/flac")).toBe("flac");
    expect(sniffFormat(none, "a.bin", "audio/mpeg")).toBe("mp3");
    expect(sniffFormat(none, "a.bin", "audio/x-m4a")).toBe("m4a");
    expect(sniffFormat(none, "Song.AIF")).toBe("aiff");
    expect(sniffFormat(none, "song.opus")).toBe("opus");
    expect(sniffFormat(none, "song.wav")).toBe("wav");
    expect(sniffFormat(none, "song")).toBe("unknown");
    expect(sniffFormat(new Uint8Array(0), "song.mp3")).toBe("mp3");
  });
});

describe("readHeader: the file's own sample rate (the decoder resamples, so the buffer cannot tell)", () => {
  it.each([
    ["mp3", bytes(MP3_FRAME, pad(32)), 44100],
    ["mp3 behind ID3", bytes(id3(300), MP3_FRAME, pad(32)), 44100],
    ["mp3 MPEG-2 22.05 kHz", bytes([0xff, 0xf3, 0x80, 0x64], pad(32)), 22050],
    ["aac", bytes(ADTS_FRAME, pad(32)), 44100],
    ["flac 96 kHz", flac(96000), 96000],
    ["wav 22.05 kHz", wav(22050), 22050],
    ["aiff", aiff(44100), 44100],
    ["aiff 48 kHz", aiff(48000), 48000],
    ["vorbis", vorbis(32000), 32000],
    ["opus", opus(48000), 48000],
    ["m4a", m4a(44100), 44100],
    ["m4a, moov after mdat", m4a(48000, "mp4a", true), 48000],
  ])("%s", (_n, b, rate) => {
    expect(readHeader(b, "a.bin").sampleRate).toBe(rate);
  });
  it("no rate when the header does not hold one, and never throws on a cut or hostile header", () => {
    expect(readHeader(bytes(pad(64)), "a.mp3")).toEqual({ format: "mp3" });
    expect(readHeader(wav(44100).subarray(0, 20), "a.wav")).toEqual({ format: "wav" });
    expect(readHeader(bytes(ascii("fLaC")), "a.flac")).toEqual({ format: "flac" });
    // a box that claims no size must not loop
    expect(readHeader(bytes(box("ftyp", ascii("M4A ")), u32be(0), ascii("moov")), "a.m4a").format).toBe(
      "m4a",
    );
    expect(readHeader(bytes(ascii("OggS"), pad(4)), "a.ogg")).toEqual({ format: "ogg" });
  });
});

const M = {
  lufs: -18.2,
  peakDbFS: -1.5,
  truePeakDbTP: -1.1,
  introSec: 0,
  correlation: 0.4,
  headSilenceSec: 0.4,
  tailSilenceSec: 2.1,
};

describe("fileFacts", () => {
  it("lossy and lossless formats", () => {
    for (const f of ["mp3", "aac", "m4a", "ogg", "opus"] as const) expect(isLossy(f)).toBe(true);
    for (const f of ["flac", "wav", "aiff", "alac"] as const) expect(isLossy(f)).toBe(false);
    expect(isLossy("unknown")).toBe(null);
  });
  it("bitrate is size × 8 / duration in kbps, for lossy files only", () => {
    const base = { sizeBytes: 2_880_000, durationSec: 180, measurement: M };
    expect(fileFacts({ ...base, format: "mp3" }).bitrateKbps).toBe(128);
    expect(fileFacts({ ...base, sizeBytes: 7_200_000, format: "m4a" }).bitrateKbps).toBe(320);
    expect(fileFacts({ ...base, format: "flac" }).bitrateKbps).toBeUndefined();
    expect(fileFacts({ ...base, format: "unknown" }).bitrateKbps).toBeUndefined();
    expect(fileFacts({ ...base, format: "mp3", durationSec: 0 }).bitrateKbps).toBeUndefined();
    expect(fileFacts({ ...base, format: "mp3", durationSec: undefined }).bitrateKbps).toBeUndefined();
  });
  it("channels: mono, stereo, and a stereo file whose two channels are the same music", () => {
    const base = { sizeBytes: 1, format: "flac" as const };
    expect(fileFacts({ ...base, channels: 1, measurement: { ...M, correlation: 1 } }).channels).toBe("mono");
    expect(fileFacts({ ...base, channels: 2, measurement: M }).channels).toBe("stereo");
    expect(fileFacts({ ...base, channels: 2, measurement: { ...M, correlation: 0.98 } }).channels).toBe(
      "stereo",
    );
    expect(fileFacts({ ...base, channels: 2, measurement: { ...M, correlation: 0.995 } }).channels).toBe(
      "dualMono",
    );
    expect(fileFacts({ ...base, measurement: M }).channels).toBeUndefined();
  });
  it("carries the measurement and the gain; a silent file has no loudness and no gain", () => {
    const f = fileFacts({ format: "wav", sizeBytes: 1, sampleRate: 44100, measurement: M, gainDb: 2.2 });
    expect(f).toMatchObject({
      format: "wav",
      lossy: false,
      sampleRate: 44100,
      lufs: -18.2,
      gainDb: 2.2,
      peakDbFS: -1.5,
      truePeakDbTP: -1.1,
      headSilenceSec: 0.4,
      tailSilenceSec: 2.1,
    });
    const silent = fileFacts({
      format: "wav",
      sizeBytes: 1,
      gainDb: 0,
      measurement: {
        ...M,
        lufs: Number.NEGATIVE_INFINITY,
        peakDbFS: Number.NEGATIVE_INFINITY,
        truePeakDbTP: Number.NEGATIVE_INFINITY,
      },
    });
    expect(silent.lufs).toBeUndefined();
    expect(silent.gainDb).toBeUndefined();
    expect(silent.peakDbFS).toBeUndefined();
    expect(silent.truePeakDbTP).toBeUndefined();
  });
  it("an old saved record (no format, no silence bounds) still makes a model", () => {
    const old = { lufs: -17, peakDbFS: -2, truePeakDbTP: -1.8, introSec: 0, correlation: 1 };
    const f = fileFacts({ format: sniffFormat(new Uint8Array(0), "x.mp3"), sizeBytes: 1, measurement: old });
    expect(f.format).toBe("mp3");
    expect(f.headSilenceSec).toBeUndefined();
    expect(f.durationSec).toBeUndefined();
    expect(qualityWarning(f)).toBe(null);
  });
});

describe("qualityWarning", () => {
  const good = { format: "mp3" as const, sizeBytes: 7_200_000, durationSec: 180, sampleRate: 44100 };
  it("nothing for a good file", () => {
    expect(qualityWarning(fileFacts({ ...good, measurement: M }))).toBe(null);
    expect(qualityWarning(fileFacts({ ...good, sizeBytes: 3_600_000, measurement: M }))).toBe(null); // 160
  });
  it("a lossy file under 160 kbps", () => {
    expect(qualityWarning(fileFacts({ ...good, sizeBytes: 2_880_000, measurement: M }))).toBe("lowBitrate");
  });
  it("a lossless file is never warned for its size", () => {
    expect(qualityWarning(fileFacts({ ...good, format: "flac", sizeBytes: 1000, measurement: M }))).toBe(
      null,
    );
  });
  it("a sample rate under 32 kHz", () => {
    expect(qualityWarning(fileFacts({ ...good, sampleRate: 22050, measurement: M }))).toBe("lowSampleRate");
    expect(qualityWarning(fileFacts({ ...good, sampleRate: 32000, measurement: M }))).toBe(null);
  });
  it("a true peak above 0 dBTP (a clipped transfer), said first", () => {
    const clipped = { ...M, truePeakDbTP: 0.4 };
    expect(qualityWarning(fileFacts({ ...good, measurement: clipped }))).toBe("clipped");
    expect(qualityWarning(fileFacts({ ...good, measurement: { ...M, truePeakDbTP: 0 } }))).toBe(null);
    expect(
      qualityWarning(fileFacts({ ...good, sizeBytes: 100, sampleRate: 8000, measurement: clipped })),
    ).toBe("clipped");
  });
});
