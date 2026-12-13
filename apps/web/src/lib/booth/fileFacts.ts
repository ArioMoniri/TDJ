/**
 * "This file": the facts of the DJ's own audio file, for the Booth's song sheet. Pure functions: the header bytes
 * name the real format and the file's own sample rate (the decoder resamples to the output's rate, so the decoded
 * buffer cannot tell), the measurement (lib/booth/loudness.ts) gives the levels, and size / duration the bitrate.
 * Nothing here decodes audio, touches the engine or leaves the device.
 */
export type FileFormat =
  | "mp3"
  | "aac"
  | "m4a"
  | "alac"
  | "flac"
  | "wav"
  | "aiff"
  | "ogg"
  | "opus"
  | "unknown";

/** What is saved beside a measurement (lib/booth/persist.ts): all optional, so older records still load. */
export interface StoredFileFacts {
  /** the file's own sample rate, Hz (from its header; absent when the header does not hold one) */
  sampleRate?: number;
  /** channels in the file (before the Booth folds identical channels into one) */
  channels?: number;
  durationSec?: number;
  format?: FileFormat;
}

const LOSSY: readonly FileFormat[] = ["mp3", "aac", "m4a", "ogg", "opus"];
/** true: lossy; false: lossless; null: not known */
export const isLossy = (f: FileFormat): boolean | null => (f === "unknown" ? null : LOSSY.includes(f));

const tag = (b: Uint8Array, at: number, s: string) => {
  if (at < 0 || at + s.length > b.length) return false;
  for (let i = 0; i < s.length; i++) if (b[at + i] !== s.charCodeAt(i)) return false;
  return true;
};
const u32be = (b: Uint8Array, at: number) =>
  at + 4 <= b.length ? ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0 : 0;
const u32le = (b: Uint8Array, at: number) =>
  at + 4 <= b.length ? ((b[at + 3]! << 24) | (b[at + 2]! << 16) | (b[at + 1]! << 8) | b[at]!) >>> 0 : 0;
const rate = (n: number) => (Number.isFinite(n) && n >= 1000 && n <= 768_000 ? Math.round(n) : undefined);

function byName(name: string, mime = ""): FileFormat {
  const m = mime.toLowerCase().split(";")[0]!.trim();
  const fromMime: Record<string, FileFormat> = {
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/aac": "aac",
    "audio/aacp": "aac",
    "audio/mp4": "m4a",
    "audio/x-m4a": "m4a",
    "audio/m4a": "m4a",
    "audio/flac": "flac",
    "audio/x-flac": "flac",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
    "audio/vnd.wave": "wav",
    "audio/aiff": "aiff",
    "audio/x-aiff": "aiff",
    "audio/ogg": "ogg",
    "audio/vorbis": "ogg",
    "audio/opus": "opus",
  };
  if (fromMime[m]) return fromMime[m];
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
  const fromExt: Record<string, FileFormat> = {
    mp3: "mp3",
    aac: "aac",
    m4a: "m4a",
    mp4: "m4a",
    flac: "flac",
    wav: "wav",
    wave: "wav",
    aif: "aiff",
    aiff: "aiff",
    aifc: "aiff",
    ogg: "ogg",
    oga: "ogg",
    opus: "opus",
  };
  return fromExt[ext] ?? "unknown";
}

const MPEG_RATES = [
  [11025, 12000, 8000], // MPEG-2.5
  [],
  [22050, 24000, 16000], // MPEG-2
  [44100, 48000, 32000], // MPEG-1
] as const;
const ADTS_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

/** An MPEG audio frame sync at `at`: MP3 (layer I–III) or ADTS AAC (layer bits 00). */
function mpegAt(b: Uint8Array, at: number): { format: FileFormat; sampleRate?: number } | null {
  if (at + 3 > b.length || b[at] !== 0xff || (b[at + 1]! & 0xe0) !== 0xe0) return null;
  const b1 = b[at + 1]!;
  const b2 = b[at + 2]!;
  if ((b1 & 0x06) === 0) {
    // ADTS: 12 sync bits
    if ((b1 & 0xf0) !== 0xf0) return null;
    return { format: "aac", sampleRate: ADTS_RATES[(b2 >> 2) & 15] };
  }
  const version = (b1 >> 3) & 3;
  if (version === 1 || (b2 & 0xf0) === 0xf0) return null; // reserved version, bad bitrate
  return { format: "mp3", sampleRate: MPEG_RATES[version]?.[(b2 >> 2) & 3] };
}

/** 80-bit IEEE extended (AIFF's sample rate), big-endian. */
function ext80(b: Uint8Array, at: number): number {
  if (at + 10 > b.length) return Number.NaN;
  const exp = (((b[at]! & 0x7f) << 8) | b[at + 1]!) - 16383;
  return u32be(b, at + 2) * 2 ** (exp - 31) + u32be(b, at + 6) * 2 ** (exp - 63);
}

/** How far into a `moov` box the track header and the codec's name are looked for. */
const MOOV_SCAN = 256 * 1024;

function mp4(b: Uint8Array): { format: FileFormat; sampleRate?: number } {
  let at = 0;
  // top-level boxes: a jump per box, whatever the file's size (the audio itself, `mdat`, is one box)
  for (let n = 0; n < 64 && at + 8 <= b.length; n++) {
    let size = u32be(b, at);
    let head = 8;
    if (size === 1) {
      // 64-bit size: the high word is 0 for any file a browser can hold
      if (u32be(b, at + 8) !== 0) break;
      size = u32be(b, at + 12);
      head = 16;
    } else if (size === 0) size = b.length - at;
    if (size < head) break;
    if (tag(b, at + 4, "moov")) {
      const end = Math.min(b.length, at + size, at + MOOV_SCAN);
      let sampleRate: number | undefined;
      let alac = false;
      for (let i = at + head; i + 8 <= end; i++) {
        if (b[i] === 0x6d && sampleRate === undefined && tag(b, i, "mdhd")) {
          // version 0: created, modified (4 + 4) then the timescale; version 1: 8 + 8
          sampleRate = rate(u32be(b, i + 4 + 4 + (b[i + 4] === 1 ? 16 : 8)));
        } else if (b[i] === 0x61 && tag(b, i, "alac")) alac = true;
      }
      return { format: alac ? "alac" : "m4a", ...(sampleRate ? { sampleRate } : {}) };
    }
    at += size;
  }
  return { format: "m4a" };
}

/**
 * The format and, where the header holds it, the file's own sample rate. `bytes` is the start of the file (or all
 * of it: only headers are read — a few bytes, plus a bounded look inside an M4A's `moov`). Never throws.
 */
export function readHeader(
  bytes: Uint8Array,
  name: string,
  mime?: string,
): { format: FileFormat; sampleRate?: number } {
  const out = (format: FileFormat, sr?: number) => {
    const sampleRate = sr === undefined ? undefined : rate(sr);
    return sampleRate ? { format, sampleRate } : { format };
  };
  const named = byName(name, mime);
  let at = 0;
  let hadId3 = false;
  if (tag(bytes, 0, "ID3") && bytes.length >= 10) {
    hadId3 = true;
    const size =
      ((bytes[6]! & 127) << 21) | ((bytes[7]! & 127) << 14) | ((bytes[8]! & 127) << 7) | (bytes[9]! & 127);
    at = 10 + size + (bytes[5]! & 0x10 ? 10 : 0);
    // padding after the tag
    for (let n = 0; n < 4096 && at < bytes.length && bytes[at] === 0; n++) at++;
  }
  if (tag(bytes, at, "fLaC")) {
    // the STREAMINFO block: 4 (block header) + 10 (block and frame sizes), then 20 bits of sample rate
    const i = at + 18;
    return out(
      "flac",
      i + 3 <= bytes.length ? (bytes[i]! << 12) | (bytes[i + 1]! << 4) | (bytes[i + 2]! >> 4) : undefined,
    );
  }
  if (tag(bytes, at, "RIFF")) {
    if (!tag(bytes, at + 8, "WAVE")) return out(named === "wav" ? "unknown" : named);
    for (let i = at + 12, n = 0; n < 64 && i + 8 <= bytes.length; n++) {
      const size = u32le(bytes, i + 4);
      if (tag(bytes, i, "fmt ")) return out("wav", i + 16 <= bytes.length ? u32le(bytes, i + 12) : undefined);
      i += 8 + size + (size & 1);
    }
    return out("wav");
  }
  if (tag(bytes, at, "FORM") && (tag(bytes, at + 8, "AIFF") || tag(bytes, at + 8, "AIFC"))) {
    for (let i = at + 12, n = 0; n < 64 && i + 8 <= bytes.length; n++) {
      const size = u32be(bytes, i + 4);
      // COMM: channels (2), frames (4), bits (2), then the rate
      if (tag(bytes, i, "COMM")) return out("aiff", ext80(bytes, i + 16));
      i += 8 + size + (size & 1);
    }
    return out("aiff");
  }
  if (tag(bytes, at, "OggS")) {
    const segments = bytes[at + 26] ?? 0;
    const p = at + 27 + segments;
    // Opus always decodes at 48 kHz; its header names the rate of what was encoded (0: not said)
    if (tag(bytes, p, "OpusHead")) return out("opus", u32le(bytes, p + 12) || 48000);
    if (bytes[p] === 1 && tag(bytes, p + 1, "vorbis")) return out("ogg", u32le(bytes, p + 12));
    if (bytes[p] === 0x7f && tag(bytes, p + 1, "FLAC")) return out("flac");
    return out(named === "opus" ? "opus" : "ogg");
  }
  if (tag(bytes, at + 4, "ftyp")) return mp4(at ? bytes.subarray(at) : bytes);
  const frame = mpegAt(bytes, at);
  if (frame) return out(frame.format, frame.sampleRate);
  // an ID3 tag whose end is past the bytes in hand: an MP3 unless the name says another format
  if (hadId3) return out(named === "unknown" ? "mp3" : named);
  return out(named);
}

/** The real format from the magic bytes; the MIME type, then the extension, when the bytes say nothing. */
export function sniffFormat(bytes: Uint8Array, name: string, mime?: string): FileFormat {
  return readHeader(bytes, name, mime).format;
}

/** The part of a measurement this reads (a record saved before 2026-11 has no silence bounds). */
export interface FactsMeasurement {
  lufs: number;
  peakDbFS: number;
  truePeakDbTP?: number;
  correlation?: number;
  headSilenceSec?: number;
  tailSilenceSec?: number;
}

/** A stereo file whose channels correlate above this is one channel of music twice (the Booth's own threshold). */
export const DUAL_MONO_CORRELATION = 0.98;
export const LOW_BITRATE_KBPS = 160;
export const LOW_SAMPLE_RATE_HZ = 32000;

export interface FileFacts {
  format: FileFormat;
  lossy: boolean | null;
  sampleRate?: number;
  channelCount?: number;
  /** `dualMono`: a stereo file, mono music; `multi`: more than two channels */
  channels?: "mono" | "stereo" | "dualMono" | "multi";
  /** size × 8 / duration, lossy files only (the tags and the artwork count: approximate) */
  bitrateKbps?: number;
  durationSec?: number;
  lufs?: number;
  /** what the Booth adds or takes to reach the target (as given: this module computes no gain) */
  gainDb?: number;
  peakDbFS?: number;
  truePeakDbTP?: number;
  headSilenceSec?: number;
  tailSilenceSec?: number;
}

const finite = (n: number | undefined): number | undefined =>
  n !== undefined && Number.isFinite(n) ? n : undefined;

/** Raw inputs → what the "This file" block shows. A fact that is not known is absent, never guessed. */
export function fileFacts(input: {
  format: FileFormat;
  sizeBytes: number;
  sampleRate?: number;
  channels?: number;
  durationSec?: number;
  measurement: FactsMeasurement;
  gainDb?: number;
}): FileFacts {
  const { format, sizeBytes, measurement: m } = input;
  const lossy = isLossy(format);
  const durationSec = input.durationSec && input.durationSec > 0 ? input.durationSec : undefined;
  const n = input.channels;
  const channels: FileFacts["channels"] =
    n === undefined || n < 1
      ? undefined
      : n === 1
        ? "mono"
        : n > 2
          ? "multi"
          : (m.correlation ?? 0) > DUAL_MONO_CORRELATION
            ? "dualMono"
            : "stereo";
  const lufs = finite(m.lufs);
  const out: FileFacts = { format, lossy };
  const put = <K extends keyof FileFacts>(k: K, v: FileFacts[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  put("sampleRate", input.sampleRate && input.sampleRate > 0 ? input.sampleRate : undefined);
  put("channelCount", channels ? n : undefined);
  put("channels", channels);
  put(
    "bitrateKbps",
    lossy && durationSec && sizeBytes > 0 ? Math.round((sizeBytes * 8) / durationSec / 1000) : undefined,
  );
  put("durationSec", durationSec);
  put("lufs", lufs);
  put("gainDb", lufs === undefined ? undefined : finite(input.gainDb));
  put("peakDbFS", finite(m.peakDbFS));
  put("truePeakDbTP", finite(m.truePeakDbTP));
  put("headSilenceSec", finite(m.headSilenceSec));
  put("tailSilenceSec", finite(m.tailSilenceSec));
  return out;
}

export type QualityWarning = "clipped" | "lowBitrate" | "lowSampleRate";

/** The one thing to say about a poor file, the most audible first; null when there is nothing to say. */
export function qualityWarning(f: FileFacts): QualityWarning | null {
  if (f.truePeakDbTP !== undefined && f.truePeakDbTP > 0) return "clipped";
  if (f.lossy && f.bitrateKbps !== undefined && f.bitrateKbps < LOW_BITRATE_KBPS) return "lowBitrate";
  if (f.sampleRate !== undefined && f.sampleRate < LOW_SAMPLE_RATE_HZ) return "lowSampleRate";
  return null;
}
