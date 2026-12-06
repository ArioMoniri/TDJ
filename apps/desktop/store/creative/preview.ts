/**
 * Store creative, step 3: the app previews. For each device and locale: film the chapters' takes of the bundled app
 * UI in use (record.ts → apps/video/public/raw/store-*.{mp4,json}), render the StorePreview composition with
 * Remotion (the recordings on the flat device of the screenshots, under one headline a chapter; nothing generated,
 * nothing behind the device but paper or ink), re-encode to Apple's delivery spec with ffmpeg (H.264 High ≤ 4.0,
 * 30 fps, ~11 Mbps, stereo AAC 256 kbps 48 kHz), take the poster frame, and check the result with ffprobe.
 * Output: <out>/app_previews/<locale>/<TYPE>_tdj.mp4 and <out>/app_previews_posters/<locale>/<TYPE>_tdj.jpg.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Frame, GEOM } from "../../../video/src/edicion/geometry";
import { pageLayout } from "../../../video/src/edicion/layout";
import { outLength, type Track } from "../../../video/src/edicion/track";
import { PREVIEW_PUSH } from "../../../video/src/preview-timing";
import { tangoBed, wav } from "./audio";
import { REC, recName, record } from "./record";
import {
  CAPTURE,
  type CaptureId,
  type Locale,
  PANELS,
  POSTER_SECONDS,
  PREVIEW_CHAPTER_MIN,
  PREVIEW_CHAPTERS,
  PREVIEW_FPS,
  PREVIEW_INTRO_FRAMES,
  PREVIEW_OUTRO_FRAMES,
  PREVIEW_SECONDS,
  PREVIEWS,
  type PreviewSpec,
  posterFile,
  previewFile,
  SHOTS,
} from "./spec";

const VIDEO = fileURLToPath(new URL("../../../video/", import.meta.url));
const PUB = join(VIDEO, "public/store-creative/");

export interface Probe {
  width: number;
  height: number;
  fps: number;
  duration: number;
  vcodec: string;
  profile: string;
  level: number;
  bitrate: number;
  acodec: string | null;
  channels: number;
  sampleRate: number;
}

export function probe(file: string): Probe {
  const r = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-show_entries",
      "stream=codec_type,codec_name,profile,level,width,height,r_frame_rate,channels,sample_rate:format=duration,bit_rate",
      "-of",
      "json",
      file,
    ],
    { encoding: "utf8" },
  );
  const j = JSON.parse(r.stdout) as {
    streams: Array<Record<string, string | number>>;
    format: { duration: string; bit_rate: string };
  };
  const v = j.streams.find((s) => s.codec_type === "video")!;
  const a = j.streams.find((s) => s.codec_type === "audio");
  const [num, den] = String(v.r_frame_rate).split("/").map(Number);
  return {
    width: Number(v.width),
    height: Number(v.height),
    fps: num! / (den || 1),
    duration: Number(j.format.duration),
    vcodec: String(v.codec_name),
    profile: String(v.profile),
    level: Number(v.level),
    bitrate: Number(j.format.bit_rate),
    acodec: a ? String(a.codec_name) : null,
    channels: a ? Number(a.channels) : 0,
    sampleRate: a ? Number(a.sample_rate) : 0,
  };
}

/** Apple's app preview rules for one file; [] when it passes */
export function previewProblems(p: Probe, spec: Pick<PreviewSpec, "width" | "height">): string[] {
  const out: string[] = [];
  if (p.width !== spec.width || p.height !== spec.height) out.push(`size ${p.width}×${p.height}`);
  if (p.duration < PREVIEW_SECONDS.min || p.duration > PREVIEW_SECONDS.max)
    out.push(`length ${p.duration.toFixed(2)} s`);
  if (p.fps > 30.01) out.push(`${p.fps} fps`);
  if (p.vcodec !== "h264") out.push(`codec ${p.vcodec}`);
  if (!/High|Main/.test(p.profile)) out.push(`profile ${p.profile}`);
  if (p.level > 40) out.push(`level ${p.level}`);
  if (p.acodec !== "aac" || p.channels !== 2 || ![44100, 48000].includes(p.sampleRate))
    out.push(`audio ${p.acodec} ${p.channels} ch ${p.sampleRate} Hz`);
  return out;
}

/** the flat device a preview's recordings play on: the frame, its screen in points, the status bar's height */
export function previewDevice(capture: CaptureId): { frame: Frame; sw: number; sh: number; status: number } {
  const c = CAPTURE[capture];
  const frame: Frame = capture === "mac" ? "laptop" : capture === "tablet" ? "tablet" : "phone";
  return { frame, sw: c.width, sh: c.height, status: c.safe.top };
}

/** where a preview's device and words go, px (the page the composition draws: edicion/layout.ts) */
export function previewLayout(spec: PreviewSpec) {
  const d = previewDevice(spec.capture);
  const L = pageLayout(spec.width, spec.height, d);
  const outer = { x: L.dev.x, y: L.dev.y, w: L.box.w * L.dev.k, h: L.box.h * L.dev.k };
  const e = GEOM[d.frame];
  return {
    text: L.text,
    outer,
    screen: {
      x: outer.x + L.box.screen.x * L.dev.k,
      y: outer.y + L.box.screen.y * L.dev.k,
      w: d.sw * L.dev.k,
      h: d.sh * L.dev.k,
    },
    bezel: (e.bezel + e.band) * L.dev.k,
  };
}

/** a chapter's length in frames: its take and the push into the next page, between the least and its own most */
export const chapterFrames = (takeMs: number, most: number) =>
  Math.round(
    Math.min(most, Math.max(PREVIEW_CHAPTER_MIN, takeMs / 1000 + (PREVIEW_PUSH * 1.5) / PREVIEW_FPS)) *
      PREVIEW_FPS,
  );

const run = (cmd: string, args: string[], cwd?: string) => {
  const r = spawnSync(cmd, args, { cwd, stdio: ["ignore", "inherit", "inherit"] });
  if (r.status !== 0) throw new Error(`${cmd} ${args.slice(0, 3).join(" ")} … failed (${r.status})`);
};

export async function previews(o: {
  out: string;
  locales: Locale[];
  ids?: PreviewSpec["id"][];
  /** use the takes already in apps/video/public/raw (a second run while working on the composition) */
  reuseTakes?: boolean;
  keepTakes?: boolean;
}): Promise<string[]> {
  const written: string[] = [];
  const specs = PREVIEWS.filter((p) => !o.ids || o.ids.includes(p.id));
  const takes = PREVIEW_CHAPTERS.map((c) => c.shot);
  const have = (spec: PreviewSpec, locale: Locale) =>
    takes.every((t) => existsSync(`${REC}${recName(spec.capture, locale, t)}.json`));
  if (!(o.reuseTakes && specs.every((s) => o.locales.every((l) => have(s, l)))))
    await record({ captures: specs.map((s) => s.capture), locales: o.locales, takes });
  mkdirSync(PUB, { recursive: true });
  try {
    for (const spec of specs) {
      for (const locale of o.locales) {
        const chapters = PREVIEW_CHAPTERS.map((c) => {
          const rec = recName(spec.capture, locale, c.shot);
          const track = JSON.parse(readFileSync(`${REC}${rec}.json`, "utf8")) as Track;
          return {
            rec,
            kicker: PANELS.find((p) => p.shot === c.shot)?.kicker[locale] ?? "",
            words: c.words[locale],
            frames: chapterFrames(outLength(track), c.seconds),
            dark: !!SHOTS.find((s) => s.id === c.shot)?.dark,
          };
        });
        const frames =
          PREVIEW_INTRO_FRAMES + PREVIEW_OUTRO_FRAMES + chapters.reduce((n, c) => n + c.frames, 0);
        const seconds = frames / PREVIEW_FPS;
        writeFileSync(join(PUB, "bed.wav"), wav(tangoBed(seconds + 0.2), 48000));
        const props = {
          width: spec.width,
          height: spec.height,
          fps: PREVIEW_FPS,
          lang: locale === "tr" ? "tr" : "en",
          intro: PREVIEW_INTRO_FRAMES,
          outro: PREVIEW_OUTRO_FRAMES,
          outroWords: locale === "tr" ? "Tango DJ'leri *için*" : "For tango *DJs*",
          device: previewDevice(spec.capture),
          chapters,
          audio: "store-creative/bed.wav",
        };
        const propsFile = join(PUB, "props.json");
        writeFileSync(propsFile, JSON.stringify(props));
        const tmp = join(PUB, "render.mp4");
        run(
          "npx",
          [
            "remotion",
            "render",
            "src/index.ts",
            "StorePreview",
            tmp,
            `--props=${propsFile}`,
            "--codec=h264",
            "--crf=14",
            `--concurrency=${process.env.REMOTION_CONCURRENCY ?? 2}`,
            "--log=error",
          ],
          VIDEO,
        );
        const target = join(o.out, previewFile(spec, locale));
        mkdirSync(dirname(target), { recursive: true });
        run("ffmpeg", [
          "-y",
          "-v",
          "error",
          "-i",
          tmp,
          "-c:v",
          "libx264",
          "-profile:v",
          "high",
          "-level:v",
          "4.0",
          "-pix_fmt",
          "yuv420p",
          "-r",
          String(PREVIEW_FPS),
          "-b:v",
          "11M",
          "-maxrate",
          "12M",
          "-bufsize",
          "24M",
          "-preset",
          "slow",
          "-c:a",
          "aac",
          "-b:a",
          "256k",
          "-ar",
          "48000",
          "-ac",
          "2",
          "-movflags",
          "+faststart",
          target,
        ]);
        rmSync(tmp, { force: true });
        const problems = previewProblems(probe(target), spec);
        if (problems.length) throw new Error(`${target}: ${problems.join(", ")}`);
        const poster = join(o.out, posterFile(spec, locale));
        mkdirSync(dirname(poster), { recursive: true });
        run("ffmpeg", [
          "-y",
          "-v",
          "error",
          "-ss",
          String(POSTER_SECONDS),
          "-i",
          target,
          "-frames:v",
          "1",
          "-q:v",
          "2",
          poster,
        ]);
        written.push(target, poster);
        console.log(`preview ${spec.id} ${locale}: ${seconds.toFixed(1)} s → ${target}`);
      }
    }
  } finally {
    rmSync(PUB, { recursive: true, force: true });
    if (!o.keepTakes && existsSync(REC))
      for (const f of readdirSync(REC)) if (f.startsWith("store-")) rmSync(join(REC, f), { force: true });
  }
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k: string) =>
    process.argv
      .find((a) => a.startsWith(`--${k}=`))
      ?.split("=")[1]
      ?.split(",");
  previews({
    out: arg("out")?.[0] ?? fileURLToPath(new URL("../../fastlane/", import.meta.url)),
    locales: (arg("locales") as Locale[] | undefined) ?? ["en-US", "tr"],
    ids: arg("previews") as PreviewSpec["id"][] | undefined,
    reuseTakes: process.argv.includes("--reuse-takes"),
    keepTakes: process.argv.includes("--keep-takes"),
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
