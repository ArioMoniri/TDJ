/**
 * Store creative, the app previews' footage: real recordings of the bundled app UI in use (Apple's rule for a
 * preview: the app itself, nothing staged), one per chapter, device and locale. The same recorder as the README
 * clips (apps/web/scripts/media/recorder.ts): the page filmed with CDP screencast at 2× pixels in slow motion, every
 * tap an eased glide to the control, and an event track beside the frames that the composite reads for its cursor,
 * touch ripples and zooms. The native side is mocked and the safe areas emulated exactly as for the screenshots
 * (capture.ts → newContext), with motion left on.
 * Output: apps/video/public/raw/store-<capture>-<locale>-<chapter>.{mp4,json} (removed again by preview.ts).
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, renameSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { installWarp, Recorder } from "../../../web/scripts/media/recorder";
import { run } from "../capture";
import type { Step } from "../scenes";
import { startPreview } from "../serve";
import { newContext, PORT } from "./capture";
import { CAPTURE, type CaptureId, type Locale } from "./spec";

export const REC = fileURLToPath(new URL("../../../video/public/raw/", import.meta.url));
export const recName = (capture: CaptureId, locale: Locale, chapter: string) =>
  `store-${capture}-${locale}-${chapter}`;

const T = (id: string) => `[data-testid="${id}"]`;
const featured: Step[] = [{ waitFor: "#result" }, { wait: 1500 }];
const booth: Step[] = [
  ...featured,
  { click: T("play-the-night") },
  { waitFor: T("booth-now-title") },
  { waitFor: `${T("booth-ttc")}:not([data-resolving="1"])`, optional: true },
  { wait: 1000 },
];

export interface Take {
  id: string;
  path: string;
  dark?: boolean;
  /** what is done before the camera rolls (not filmed) */
  prep: (capture: CaptureId) => Step[];
  /** what is filmed */
  act: (r: Recorder, page: Page, capture: CaptureId) => Promise<void>;
}

const phone = (c: CaptureId) => c === "phone";

/** one take per chapter of the preview (spec.ts → PREVIEW_CHAPTERS names them) */
export const TAKES: Take[] = [
  {
    id: "compose",
    path: "/",
    prep: () => [{ wait: 1500 }],
    async act(r, page) {
      await r.wait(500);
      const go = page
        .locator(`${T("hero-compose")}, ${T("bar-compose")}, ${T("toolbar-compose")}`)
        .locator("visible=true")
        .first();
      await r.click(go, { settle: 0 });
      await r.wait(900);
      await r.fast(() => page.locator("#result").waitFor({ timeout: 120_000 }), 700);
      await r.wait(1400);
      await r.glide({ x: page.viewportSize()!.width * 0.6, y: page.viewportSize()!.height * 0.6 });
      await r.scroll(page.viewportSize()!.height * 0.5, 1300);
      await r.wait(1500);
    },
  },
  {
    id: "booth",
    path: "/?featured=golden-double-peak",
    dark: true,
    prep: () => [...booth, { click: T("sidebar-hide"), optional: true }, { wait: 600 }],
    async act(r, page) {
      await r.wait(500);
      await r.click(page.locator(T("booth-start")).first(), { settle: 1500 });
      const full = page.locator(T("now-floor-full")).locator("visible=true").first();
      if (await full.isVisible().catch(() => false)) await r.click(full, { settle: 1200 });
      await r.wait(1500);
    },
  },
  {
    id: "transition",
    path: "/?featured=golden-double-peak",
    dark: true,
    prep: (c) => [
      ...booth,
      ...(phone(c)
        ? ([
            { click: T("booth-more") },
            { waitFor: T("booth-menu") },
            { wait: 900 },
            { tap: `${T("booth-menu")} ${T("booth-set-open")}` },
          ] as Step[])
        : ([
            { click: T("sidebar-hide"), optional: true },
            { click: T("booth-set-open"), optional: true },
          ] as Step[])),
      { wait: 900 },
      { scroll: `${T("booth-gap")} >> nth=3`, block: "center" },
      { wait: 600 },
    ],
    async act(r, page) {
      await r.wait(400);
      await r.click(page.locator(T("booth-gap")).nth(3), { settle: 0 });
      const sheet = page.locator(T("booth-transition-sheet"));
      await r.fast(async () => {
        await sheet.waitFor({ timeout: 15_000 });
        await page.waitForTimeout(700);
      }, 450);
      await r.wait(900);
      await r.click(sheet.locator(T("booth-tr-preset-fade")), { settle: 1500 });
      await r.wait(900);
    },
  },
  {
    id: "build",
    path: "/build",
    prep: () => [{ waitFor: T("build-guide") }, { wait: 1500 }],
    async act(r, page) {
      await r.wait(500);
      await r.click(page.locator(T("build-fix")).first(), { settle: 1100 });
      const said = page.locator(`${T("rule-sheet")} ${T("rule-as-said")}`);
      if (await said.isVisible().catch(() => false)) await r.click(said, { settle: 700 });
      await r.wait(700);
      const again = page.locator(T("build-fix")).first();
      if (await again.isVisible().catch(() => false)) await r.click(again, { settle: 900 });
      await r.wait(1200);
    },
  },
  {
    id: "dna",
    path: "/library",
    // the search is typed before the camera rolls: the chapter is the song's sheet and its DNA
    prep: () => [
      { wait: 1500 },
      { fill: "#library-search", text: "malena demare" },
      { waitFor: T("library-row") },
      { wait: 1200 },
      { blur: true },
      { wait: 500 },
    ],
    async act(r, page) {
      await r.wait(500);
      await r.click(page.locator(`${T("library-row")} ${T("song-info")}`).first(), { settle: 0 });
      await r.fast(() => page.locator(T("song-details-sheet")).waitFor({ timeout: 15_000 }), 400);
      await r.wait(900);
      await r.click(page.locator(T("song-dna-link")).first(), { settle: 0 });
      await r.fast(() => page.locator(T("dna-title")).waitFor({ timeout: 15_000 }), 400);
      await r.wait(2400);
    },
  },
];

/** the widest a recording is kept (px): what a preview shows of it, zoomed, and under Chromium's 10 MB a frame */
const KEEP: Record<string, number> = { phone: 880, tablet: 1240, mac: 1920 };

function downscale(file: string, width: number) {
  const tmp = file.replace(/\.mp4$/, ".fit.mp4");
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    file,
    "-vf",
    `scale=${width}:-2:flags=lanczos`,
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
  renameSync(tmp, file);
}

async function take(browser: Browser, capture: CaptureId, locale: Locale, t: Take) {
  const { ctx, page } = await newContext(browser, capture, locale, !!t.dark, undefined, { motion: true });
  try {
    await installWarp(ctx);
    await page.goto(`http://127.0.0.1:${PORT}${t.path}`, { waitUntil: "load", timeout: 90_000 });
    await page.waitForLoadState("networkidle").catch(() => {});
    await run(page, t.prep(capture), `${capture} ${locale} ${t.id} (prep)`);
    const d = CAPTURE[capture];
    const r = new Recorder(page, recName(capture, locale, t.id), REC, {
      kind: capture === "phone" ? "phone" : capture === "tablet" ? "tablet" : "desktop",
      pointer: d.touch ? "touch" : "mouse",
      start: { x: d.width * 0.62, y: d.height * 0.62 },
    });
    await r.start();
    await t.act(r, page, capture);
    await r.stop();
    downscale(`${REC}${recName(capture, locale, t.id)}.mp4`, KEEP[capture] ?? 1600);
  } finally {
    await ctx.close().catch(() => {});
  }
}

export async function record(o: { captures: CaptureId[]; locales: Locale[]; takes?: string[] }) {
  mkdirSync(REC, { recursive: true });
  const server = await startPreview(PORT);
  const exe = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium";
  const browser = await chromium.launch({
    ...(exe ? { executablePath: exe } : {}),
    // the screencast sends frames at the window's pixels: this makes them 2× (deviceScaleFactor alone does not)
    args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--force-device-scale-factor=2"],
  });
  try {
    for (const capture of o.captures)
      for (const locale of o.locales)
        for (const t of TAKES.filter((x) => !o.takes || o.takes.includes(x.id))) {
          // one retry: a renderer that runs out of memory on a busy machine crashes the page, not the run
          for (let attempt = 1; attempt <= 2; attempt++) {
            try {
              await take(browser, capture, locale, t);
              break;
            } catch (e) {
              if (attempt === 2) throw e;
              console.warn(
                `  ${capture} ${locale} ${t.id}: ${(e as Error).message.split("\n")[0]}; once more`,
              );
            }
          }
        }
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k: string) =>
    process.argv
      .find((a) => a.startsWith(`--${k}=`))
      ?.split("=")[1]
      ?.split(",");
  record({
    captures: (arg("captures") as CaptureId[] | undefined) ?? ["phone", "tablet", "mac"],
    locales: (arg("locales") as Locale[] | undefined) ?? ["en-US", "tr"],
    takes: arg("takes"),
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
