#!/usr/bin/env node
/**
 * `pnpm video`: the launch film, both cuts, from the recordings the README clips are made of.
 *   media/video/launch.mp4           1920 × 1080 (composition "Launch")
 *   media/video/launch-vertical.mp4  1080 × 1920 (composition "LaunchVertical")
 *   media/video/launch.jpg           the poster (the opening page)
 * The app's screens are the real recordings in public/raw/<clip>.{mp4,json} (`pnpm media` films them and removes
 * nothing; `pnpm listing:media --clips` films them, runs this and cleans up). The three atmospheric shots in
 * public/atmos are committed and never made again here. Flags: --only=wide|vertical  --concurrency=N
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, statSync } from "node:fs";

const dir = new URL("../", import.meta.url).pathname;
const out = new URL("../../../media/video/", import.meta.url).pathname;
const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1];
const only = arg("only");
const NEEDS = ["compose", "booth", "build", "search", "rooms", "rooms-phone"];
const ATMOS = ["record", "mixer", "floor"];

const missing = NEEDS.filter(
  (n) => !existsSync(`${dir}public/raw/${n}.mp4`) || !existsSync(`${dir}public/raw/${n}.json`),
);
if (missing.length) {
  console.error(
    `launch video: no recording for ${missing.join(", ")} in apps/video/public/raw.\n` +
      "Film them first: `pnpm listing:media --clips` does everything in one go, or, with the web app served,\n" +
      "`TDJ_URL=http://localhost:<port> pnpm media --skip=stills,render` and then `pnpm video`.",
  );
  process.exit(1);
}
for (const a of ATMOS)
  if (!existsSync(`${dir}public/atmos/${a}.mp4`)) {
    console.error(`launch video: public/atmos/${a}.mp4 is missing (it is committed; restore it from git)`);
    process.exit(1);
  }

const ffmpeg = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args], { stdio: "inherit" });
/** a decoded frame of a 2× capture is large: 2048 px across is more than a page shows of it */
for (const n of NEEDS) {
  const raw = `${dir}public/raw/${n}.mp4`;
  const w = Number(
    execFileSync(
      "ffprobe",
      ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width"].concat([
        "-of",
        "csv=p=0",
        raw,
      ]),
    )
      .toString()
      .trim(),
  );
  if (!(w > 2048)) continue;
  const tmp = raw.replace(/\.mp4$/, ".fit.mp4");
  ffmpeg([
    "-i",
    raw,
    "-vf",
    "scale=2048:-2:flags=lanczos",
    "-c:v",
    "libx264",
    "-crf",
    "15",
    "-g",
    "30",
    "-pix_fmt",
    "yuv420p",
    "-threads",
    "2",
    tmp,
  ]);
  renameSync(tmp, raw);
}

mkdirSync(out, { recursive: true });
// the bed: the store previews' own synthesised one (apps/desktop/store/creative/audio.ts; no recorded music)
const bed = `${out}.bed.wav`;
const CUTS = [
  ["wide", "Launch", "launch"],
  ["vertical", "LaunchVertical", "launch-vertical"],
].filter(([id]) => !only || only === id);
for (const [, comp, name] of CUTS) {
  const t = Date.now();
  const master = `${out}.${name}.master.mp4`;
  execFileSync(
    "npx",
    ["remotion", "render", "src/index.ts", comp, master, "--codec=h264", "--crf=14"].concat([
      `--concurrency=${arg("concurrency") ?? 2}`,
      "--timeout=180000",
      "--offthreadvideo-cache-size-in-bytes=300000000",
      "--log=error",
    ]),
    { stdio: "inherit", cwd: dir },
  );
  const seconds = Number(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", master])
      .toString()
      .trim(),
  );
  execFileSync(
    "pnpm",
    [
      "--filter",
      "@tdj/desktop",
      "exec",
      "tsx",
      "store/creative/audio.ts",
      `--out=${bed}`,
      `--seconds=${seconds}`,
    ],
    { stdio: "inherit", cwd: dir },
  );
  // Remotion's encode is quick and large: a slower x264 pass, with the bed faded out under the last page
  ffmpeg(
    ["-i", master, "-i", bed, "-shortest", "-c:v", "libx264"].concat([
      "-af",
      `volume=0.8,afade=t=in:d=0.4,afade=t=out:st=${(seconds - 1.6).toFixed(2)}:d=1.6`,
      "-preset",
      "slow",
      "-crf",
      "28",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "160k",
      "-movflags",
      "+faststart",
      "-threads",
      "2",
      `${out}${name}.mp4`,
    ]),
  );
  if (name === "launch")
    ffmpeg(["-ss", "2.4", "-i", master, "-frames:v", "1", "-q:v", "3", `${out}launch.jpg`]);
  execFileSync("rm", ["-f", master, bed]);
  const mb = (statSync(`${out}${name}.mp4`).size / 1048576).toFixed(1);
  console.log(`${name}.mp4: ${mb} MB (${((Date.now() - t) / 1000).toFixed(0)} s)`);
}
