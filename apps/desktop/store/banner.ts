/**
 * The README and social banners, cut from the store's own header image so the repository and the App Store page
 * show one picture: `fastlane/product_page/en-US/universal-16x9.png` (5244×2950, `pnpm store:creative`; the real
 * app on a Mac, an iPad and an iPhone, the lockup and the line in the middle), its middle 2:1 band.
 *   media/store-banner.webp   2560×1280 README hero and anywhere a wide banner is needed
 *   media/social-preview.png  1280×640  GitHub → Settings → Social preview (PNG, under 1 MB)
 * Run after `pnpm store:creative` (ffmpeg only, no browser). docs/design/store-assets.md.
 */
import { execFileSync } from "node:child_process";
import { existsSync, renameSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SOURCE = fileURLToPath(new URL("../fastlane/product_page/en-US/universal-16x9.png", import.meta.url));
/** the source's size and the 2:1 band cut from its middle (every device and Apple's safe area lie inside it) */
export const BANNER = {
  source: { width: 5244, height: 2950 },
  band: { width: 5244, height: 2622, y: 164 },
} as const;

const ffmpeg = (args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...args]);
const cut = (w: number, h: number) =>
  `crop=${BANNER.band.width}:${BANNER.band.height}:0:${BANNER.band.y},scale=${w}:${h}:flags=lanczos`;

function main() {
  if (!existsSync(SOURCE)) throw new Error(`no ${SOURCE}: run pnpm store:creative first`);
  const banner = `${ROOT}media/store-banner.webp`;
  const social = `${ROOT}media/social-preview.png`;
  ffmpeg(["-i", SOURCE, "-vf", cut(2560, 1280), "-c:v", "libwebp", "-quality", "88", banner]);
  ffmpeg(["-i", SOURCE, "-vf", cut(1280, 640), social]);
  if (statSync(social).size > 1024 * 1024) {
    // GitHub's limit is 1 MB: fewer colours keep the PNG under it
    const tmp = `${social}.tmp.png`;
    ffmpeg([
      "-i",
      social,
      "-vf",
      "split[a][b];[a]palettegen=max_colors=256[p];[b][p]paletteuse=dither=sierra2_4a",
      tmp,
    ]);
    renameSync(tmp, social);
  }
  const kb = (f: string) => `${(statSync(f).size / 1024).toFixed(0)} KB`;
  console.log(`media/store-banner.webp ${kb(banner)} · media/social-preview.png ${kb(social)}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
