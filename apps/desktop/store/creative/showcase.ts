/**
 * Store creative v4 (the look: STYLE below): every App Store picture on one dark stage. A small
 * product line and one plain headline in the system's display face, white, large and tight, above one device: the
 * space-black 3D laptop (apps/video, composition "Showcase"), phone, tablet or foldable (composition
 * "HandheldStill"), with one real capture on its screen.
 *
 * The devices are rendered once per picture size (the laptop also per screen tone: light and dark captures light the
 * deck differently) with the screen a transparent hole; each panel lays its capture under the hole in 2D, at the
 * rectangle the 3D camera was placed for (video/src/three/showcase.ts → appRect, three/handheld.ts → fitHandheld),
 * so the app is pixel-sharp at App Store size.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  fitHandheld,
  type HandheldFit,
  type HandheldKind,
  type Rect,
  stillRect,
} from "../../../video/src/three/handheld";
import { fitLaptop } from "../../../video/src/three/laptop";
import { APP_ASPECT, appRect, PLACE, type Placement } from "../../../video/src/three/showcase";
import { statusBar } from "../compose";
import { esc, fonts, screenChrome } from "./art";
import { CAPTURE, type CaptureId, type Frame, lines, plain, SETS, type SetId } from "./spec";

const REPO = fileURLToPath(new URL("../../../../", import.meta.url));
const VIDEO = join(REPO, "apps/video");

export type Tone = "light" | "dark";

/** what the screen does to the room: its light on the deck, and the menu-bar band around the notch */
export const TONES: Record<Tone, { spill: string; strip: string }> = {
  // the app's paper (the captures average about #f0ece9, their top row #f3efea)
  light: { spill: "#ece8e4", strip: "#f3efea" },
  // the Booth and Now playing (about #2a2830 on average, a near-black top row)
  dark: { spill: "#2c2a33", strip: "#0e0e12" },
};

export { APP_ASPECT, appRect, PLACE };

/** the product line over every headline */
export const KICKER = "T-DJ";

/**
 * The stage's look (v4): the "Midnight Glow Pro" style of the app-store-screenshots skill (MIT,
 * github.com/ParthJadhav/app-store-screenshots), with its one hue set to the brand's rose (brand/README.md):
 * a near-black ink room with film grain, one light from above that is dim behind the words and lands on the device,
 * a headline lit from above (white to grey) with one word lit by the beam, a tracked product line, the device
 * upright. Contrast (WCAG): the headline's greyest stop on the brightest room pixel under it is above 9:1, the lit
 * word's darkest stop above 7:1.
 */
export const STYLE = {
  /** the room, top to bottom (brand ink #0B0A10 in the middle) */
  room: ["#12101A", "#0B0A10", "#08070C", "#050508"],
  /** the beam: brand rose on dark (#E0557A) */
  beam: "224,85,122",
  /** the headline's fill, top to bottom */
  head: ["#FFFFFF", "#FFFFFF", "#BDB9C4"],
  /** the lit word's fill, top to bottom */
  lit: ["#FFD9E2", "#FFA9BD", "#F58CA6"],
  kicker: "#A7A2AD",
  grain: 0.05,
} as const;

/** a headline line as HTML: escaped, the starred word lit by the beam */
export const litHtml = (line: string) => esc(line).replace(/\*([^*]+)\*/g, '<em class="lit">$1</em>');

/**
 * The night's energy arc as one rose line across a whole set (the brand's "tanda arc": warm-up, peak, rest, peak,
 * the last tanda): each panel draws its own part of the same path behind its device, so the line carries across the
 * seams through empty stage and no panel needs its neighbour to be read. `n` panels of W × H; panel `i` shows it.
 */
export function arcSvg(W: number, H: number, n: number, i: number): string {
  // one point per half panel, as fractions of the height (the room behind the device's upper half)
  const ys = [
    0.52, 0.5, 0.46, 0.41, 0.37, 0.4, 0.45, 0.43, 0.38, 0.33, 0.31, 0.35, 0.41, 0.45, 0.49, 0.52, 0.54,
  ];
  const pts = Array.from({ length: 2 * n + 1 }, (_, k) => [(k * W) / 2, H * ys[k % ys.length]!] as const);
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let k = 1; k < pts.length; k++) {
    const [x0, y0] = pts[k - 1]!;
    const [x1, y1] = pts[k]!;
    const mx = (x0 + x1) / 2;
    d += ` C${mx},${y0} ${mx},${y1} ${x1},${y1}`;
  }
  const sw = Math.max(2, Math.round(Math.min(W, H) * 0.003));
  return `<svg class="arc" width="${W * n}" height="${H}" viewBox="0 0 ${W * n} ${H}" style="left:${-i * W}px" aria-hidden="true"><path d="${d}" fill="none" stroke="rgba(${STYLE.beam},.22)" stroke-width="${sw * 7}" style="filter:blur(${sw * 5}px)"/><path d="${d}" fill="none" stroke="rgba(${STYLE.beam},.6)" stroke-width="${sw}"/></svg>`;
}

/** the room's light: the beam from above (dim behind the words) and the glow on the floor */
export const roomHtml = () => '<i class="beam"></i><i class="floor"></i>';
/** film grain over the whole picture (it also keeps the beam from banding in 8 bits) */
export const grainHtml = () => '<i class="grain"></i>';

/** the headline's face: SF Pro on a Mac; elsewhere Inter Display if installed, else Inter 600 (embedded) */
export const DISPLAY_STACK =
  '"SF Pro Display", -apple-system, BlinkMacSystemFont, "Inter Display", "TDJ Display", sans-serif';

/** the store headline's lines on one line, without its bold mark */
export const oneLine = (h: string) => lines(plain(h)).join(" ");

/** the vertical grid of a Mac panel, in fractions of its height */
export const MAC_TEXT = { kickerTop: 0.04, kickerSize: 0.022, top: 0.068, size: 0.056 } as const;

/** the handheld each set shows */
export const HANDHELD_OF: Partial<Record<Frame, HandheldKind>> = {
  phone: "phone",
  tablet: "tablet",
  duoOuter: "duoOuter",
  duoInner: "duoInner",
};

/**
 * The words and the device's room in one panel (px): the product line, the headline (one line on landscape panels,
 * the store headline's two lines on portrait ones), the box the device is fitted into below it.
 */
export interface StageGrid {
  kickerTop: number;
  kickerSize: number;
  top: number;
  size: number;
  lines: 1 | 2;
  /** the headline's box width */
  width: number;
  box: { top: number; bottom: number; left: number; right: number };
}

/** line height of the headline */
export const LEADING = 1.05;

export function stageGrid(frame: Frame, W: number, H: number): StageGrid {
  const g = (
    o: Omit<StageGrid, "box" | "width"> & { gap: number; foot: number; side: number },
  ): StageGrid => {
    const textBottom = o.top + o.lines * LEADING * o.size;
    return {
      kickerTop: o.kickerTop,
      kickerSize: o.kickerSize,
      top: o.top,
      size: o.size,
      lines: o.lines,
      width: W * 0.9,
      box: { top: textBottom + o.gap, bottom: H - o.foot, left: o.side, right: W - o.side },
    };
  };
  switch (frame) {
    case "phone":
      return g({
        kickerTop: H * 0.045,
        kickerSize: W * 0.034,
        top: H * 0.066,
        size: W * 0.095,
        lines: 2,
        gap: H * 0.03,
        foot: H * 0.03,
        side: W * 0.05,
      });
    case "tablet":
      return g({
        kickerTop: H * 0.042,
        kickerSize: W * 0.024,
        top: H * 0.062,
        size: W * 0.058,
        lines: 2,
        gap: H * 0.028,
        foot: H * 0.028,
        side: W * 0.06,
      });
    case "duoOuter":
      return g({
        kickerTop: H * 0.045,
        kickerSize: W * 0.03,
        top: H * 0.07,
        size: W * 0.075,
        lines: 2,
        gap: H * 0.03,
        foot: H * 0.035,
        side: W * 0.05,
      });
    case "duoInner":
      return g({
        kickerTop: H * 0.04,
        kickerSize: H * 0.024,
        top: H * 0.07,
        size: H * 0.058,
        lines: 1,
        gap: H * 0.035,
        foot: H * 0.04,
        side: W * 0.06,
      });
    default: {
      const t = MAC_TEXT;
      return g({
        kickerTop: H * t.kickerTop,
        kickerSize: H * t.kickerSize,
        top: H * t.top,
        size: H * t.size,
        lines: 1,
        gap: H * (0.15 - t.top - LEADING * t.size),
        foot: H * 0.035,
        side: W * 0.06,
      });
    }
  }
}

/** a set's handheld, fitted to its panel's grid */
export function handheldFit(setId: SetId): HandheldFit | null {
  const set = SETS[setId];
  const kind = HANDHELD_OF[set.frame];
  if (!kind) return null;
  const { width: W, height: H } = set.out;
  const b = stageGrid(set.frame, W, H).box;
  return fitHandheld(kind, { x: b.left, y: b.top, w: b.right - b.left, h: b.bottom - b.top });
}

/** Inter 600, embedded as "TDJ Display" (the last fallback for SF Pro Display) */
export function displayFontCss(): string {
  const req = createRequire(join(REPO, "apps/web/package.json"));
  const dir = join(dirname(req.resolve("@fontsource/inter/package.json")), "files");
  return ["latin", "latin-ext"]
    .map(
      (sub) =>
        `@font-face{font-family:"TDJ Display";font-weight:600;font-display:block;src:url(data:font/woff2;base64,${readFileSync(join(dir, `inter-${sub}-600-normal.woff2`)).toString("base64")}) format("woff2")}`,
    )
    .join("\n");
}

/** stills made in this process (a run renders each device once) */
const made = new Set<string>();

function still(composition: string, out: string, props: object, what: string): string {
  if (made.has(out) && existsSync(out)) return out;
  const r = spawnSync(
    "pnpm",
    [
      "exec",
      "remotion",
      "still",
      "src/index.ts",
      composition,
      out,
      `--props=${JSON.stringify(props)}`,
      "--gl=swangle",
      "--timeout=240000",
      "--log=error",
    ],
    { cwd: VIDEO, stdio: ["ignore", "inherit", "inherit"] },
  );
  if (r.status !== 0 || !existsSync(out)) throw new Error(`the ${what} still did not render`);
  made.add(out);
  return out;
}

/**
 * Renders the laptop for one picture size and tone (Remotion still, software GL) into `dir`; returns the PNG.
 * `transparent`: no black stage round it (the header images). About 15 s each.
 */
export function renderShowcase(o: {
  width: number;
  height: number;
  place: Placement;
  tone: Tone;
  dir: string;
  transparent?: boolean;
}): string {
  mkdirSync(o.dir, { recursive: true });
  const p = o.place;
  const out = join(
    o.dir,
    `showcase-${o.width}x${o.height}-${p.w.toFixed(4)}-${p.top.toFixed(4)}-${p.deg ?? ""}-${o.tone}${o.transparent ? "-t" : ""}.png`,
  );
  const props = {
    width: o.width,
    height: o.height,
    place: p,
    transparent: !!o.transparent,
    ...TONES[o.tone],
  };
  return still("Showcase", out, props, `laptop (${o.tone})`);
}

/** Renders one handheld at `scale` px per point (transparent ground, the screen a hole) into `dir`. */
export function renderHandheld(o: { kind: HandheldKind; scale: number; dir: string }): string {
  mkdirSync(o.dir, { recursive: true });
  const out = join(o.dir, `handheld-${o.kind}-${o.scale.toFixed(5)}.png`);
  return still("HandheldStill", out, { kind: o.kind, scale: o.scale }, o.kind);
}

const url = (f: string) => pathToFileURL(f).href;
const box = (r: Rect) => `left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px`;

/** the product line and the headline of a panel */
function words(g: StageGrid, W: number, headline: string, size: number): string {
  const text = g.lines === 1 ? [lines(headline).join(" ")] : lines(headline);
  return `<p class="kicker" style="top:${g.kickerTop}px;font-size:${g.kickerSize}px">${esc(KICKER)}</p>
<h1 style="left:${(W - g.width) / 2}px;top:${g.top}px;width:${g.width}px;font-size:${size}px">${text.map((l) => `<span class="ln">${litHtml(l)}</span>`).join("")}</h1>`;
}

/**
 * The headline's size for a set and locale: the grid's, or smaller so the longest line of any panel fits its box
 * (the display face is about 0.55 em a character), the same on every panel of the set.
 */
export function headlineSize(g: StageGrid, headlines: string[]): number {
  const longest = Math.max(
    ...headlines.flatMap((h) => (g.lines === 1 ? [oneLine(h)] : lines(plain(h)))).map((l) => [...l].length),
  );
  return Math.min(g.size, (g.width * 0.97) / (longest * 0.56));
}

/** one Mac panel: the stage, the capture under the laptop's screen, the vignette, the words */
export function macPanelHtml(o: {
  W: number;
  H: number;
  x0: number;
  capture: string;
  frame: string;
  headline: string;
  size?: number;
  place?: Placement;
  /** the set's arc, this panel's part (arcSvg) */
  arc?: string;
}): string {
  const { W, H, x0 } = o;
  const r = appRect(W, H, o.place ?? PLACE.storeMac);
  const g = stageGrid("laptop", W, H);
  return `<section class="stage" style="left:${x0}px;width:${W}px;height:${H}px">
${roomHtml()}${o.arc ?? ""}
<img class="cap" src="${url(o.capture)}" style="${box(r)}">
<img class="lap" src="${url(o.frame)}" style="width:${W}px;height:${H}px">
<div class="vig"></div>
${words(g, W, o.headline, o.size ?? g.size)}
${grainHtml()}
</section>`;
}

/**
 * One handheld panel: the screen's glow on the stage (the capture, blurred, behind the device), the capture on the
 * screen with the status bar the device draws, a faint sheen across the glass, the device over it, the words.
 */
export function handheldPanelHtml(o: {
  W: number;
  H: number;
  x0: number;
  frame: Frame;
  capture: CaptureId;
  src: string;
  still: string;
  fit: HandheldFit;
  dark: boolean;
  headline: string;
  size?: number;
  /** the set's arc, this panel's part (arcSvg) */
  arc?: string;
}): string {
  const { W, H, x0 } = o;
  const g = stageGrid(o.frame, W, H);
  return `<section class="stage" style="left:${x0}px;width:${W}px;height:${H}px">
${roomHtml()}${o.arc ?? ""}
${handheldHtml({ ...o, cls: "dev" })}
<div class="vig soft"></div>
${words(g, W, o.headline, o.size ?? g.size)}
${grainHtml()}
</section>`;
}

/** a handheld with its capture, absolutely placed (its still at `stillRect(fit)`) */
export function handheldHtml(o: {
  frame: Frame;
  capture: CaptureId;
  src: string;
  still: string;
  fit: HandheldFit;
  dark: boolean;
  cls?: string;
}): string {
  const { fit } = o;
  const s = fit.screen;
  const cap = CAPTURE[o.capture];
  const k = s.w / cap.width;
  const sr = stillRect(fit);
  const glow = Math.max(s.w, s.h) * 0.06;
  return `<div class="glow" style="${box({ x: s.x + s.w * 0.06, y: s.y + s.h * 0.06, w: s.w * 0.88, h: s.h * 0.88 })};border-radius:${s.r}px;background:url('${url(o.src)}') center/cover;filter:blur(${glow}px) saturate(1.3);opacity:${o.dark ? 0.55 : 0.3}"></div>
<div class="scr" style="${box(s)};border-radius:${s.r}px"><img src="${url(o.src)}">${chrome(o.frame, o.capture, k, o.dark)}</div>
<img class="${o.cls ?? "dev"}" src="${url(o.still)}" style="position:absolute;${box(sr)}">
<i class="gloss" style="${box(fit.body)};border-radius:${fit.body.r}px"></i>`;
}

/** the screen's own drawing over the capture: the status bar and home indicator (the island is the 3D model's) */
function chrome(frame: Frame, capture: CaptureId, k: number, dark: boolean): string {
  const cap = CAPTURE[capture];
  if (frame === "phone") return statusBar({ kind: "phone", safe: cap.safe }, k, dark);
  if (frame === "tablet") return statusBar({ kind: "tablet", safe: cap.safe }, k, dark);
  return screenChrome(frame, cap, k, dark);
}

/** the page's styles for stage panels */
export function stageCss(): string {
  return `${displayFontCss()}
${fonts()}
.stage,.room{background:linear-gradient(180deg,${STYLE.room[0]} 0%,${STYLE.room[1]} 38%,${STYLE.room[2]} 70%,${STYLE.room[3]} 100%)}
.stage{position:absolute;top:0;overflow:hidden}
.beam,.floor,.grain,.arc{position:absolute;display:block;pointer-events:none}
.beam{inset:0;background:radial-gradient(42% 30% at 50% 0%,rgba(${STYLE.beam},.2),rgba(${STYLE.beam},0) 100%),conic-gradient(from 160deg at 50% -8%,rgba(${STYLE.beam},0) 0deg,rgba(${STYLE.beam},.1) 12deg,rgba(${STYLE.beam},.17) 20deg,rgba(${STYLE.beam},.1) 28deg,rgba(${STYLE.beam},0) 40deg);-webkit-mask:linear-gradient(180deg,rgba(0,0,0,.5) 0%,rgba(0,0,0,.55) 16%,#000 30%,#000 55%,transparent 92%);mask:linear-gradient(180deg,rgba(0,0,0,.5) 0%,rgba(0,0,0,.55) 16%,#000 30%,#000 55%,transparent 92%)}
.floor{left:8%;right:8%;bottom:-6%;height:16%;background:radial-gradient(50% 50% at 50% 50%,rgba(${STYLE.beam},.2),rgba(${STYLE.beam},0) 100%)}
.arc{top:0}
.grain{inset:0;z-index:9;opacity:${STYLE.grain};mix-blend-mode:overlay;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 1.4 -.2'/></filter><rect width='240' height='240' filter='url(%23n)'/></svg>")}
.stage .cap,.stage .lap{position:absolute;display:block}
.stage .lap{left:0;top:0}
.glow{position:absolute}
.scr{position:absolute;overflow:hidden;background:#000}
.scr>img{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.gloss{position:absolute;background:linear-gradient(122deg,rgba(255,255,255,.075) 0%,rgba(255,255,255,.03) 30%,rgba(255,255,255,0) 44%,rgba(255,255,255,0) 82%,rgba(255,255,255,.025) 100%);pointer-events:none}
.vig{position:absolute;inset:0;background:radial-gradient(120% 95% at 50% 42%,rgba(0,0,0,0) 58%,rgba(0,0,0,.42) 86%,rgba(0,0,0,.7) 100%);pointer-events:none}
.vig.soft{background:radial-gradient(130% 110% at 50% 45%,rgba(0,0,0,0) 70%,rgba(0,0,0,.35) 100%)}
.kicker{position:absolute;left:0;width:100%;margin:0;text-align:center;color:${STYLE.kicker};font-family:${DISPLAY_STACK};font-weight:600;letter-spacing:.16em;text-indent:.16em;z-index:5}
h1{position:absolute;margin:0;padding-bottom:.1em;text-align:center;font-family:${DISPLAY_STACK};font-weight:600;line-height:${LEADING};letter-spacing:-.035em;z-index:5;color:transparent;background:linear-gradient(180deg,${STYLE.head[0]} 0%,${STYLE.head[1]} 38%,${STYLE.head[2]} 100%);-webkit-background-clip:text;background-clip:text}
h1 .ln{display:block;white-space:nowrap}
h1 .lit{font-style:normal;color:transparent;background:linear-gradient(180deg,${STYLE.lit[0]} 0%,${STYLE.lit[1]} 55%,${STYLE.lit[2]} 100%);-webkit-background-clip:text;background-clip:text}`;
}

/** the header's laptop: the largest that fits `box` of a W × H canvas, Apple's near-level view */
export const headerLaptop = (W: number, H: number, b: StageGrid["box"]) =>
  fitLaptop(W, H, b, { deg: PLACE.storeMac.deg, fov: PLACE.storeMac.fov });
