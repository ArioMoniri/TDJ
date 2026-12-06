/**
 * Store creative v5, "Edición": the App Store pictures as a two-colour print job (docs/store/ART_DIRECTION.md).
 * Warm sleeve paper, record ink and the brand's rose; a fat-face display (Abril Fatface), a condensed grotesque for
 * labels (Archivo, from Buenos Aires) and a mono for call-outs (Chivo Mono). Every panel has its own composition
 * (LAYOUTS below): a cropped device, a tilted one, a split ground, a typed set list, a rose sun, and three things
 * cross the seams between panels (a shellac record, a rose disc, the paper floor of a split panel).
 *
 * Everything is HTML/CSS/SVG drawn by Chromium at the exact upload size: flat device frames with the real corner
 * radii, a real capture on each screen, halftone and paper grain made in CSS and one seeded SVG filter. Nothing is
 * generated imagery and nothing is fetched: the three faces are bundled in ./fonts (SIL Open Font License 1.1).
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { esc, fonts as interFonts, screenChrome } from "./art";
import {
  CAPTURE,
  type CaptureId,
  type Frame,
  HEADER_COPY,
  type HeaderSpec,
  IMPORT_LIST,
  type Locale,
  PANELS,
  type Panel,
  SETS,
  type SetId,
  SHOTS,
} from "./spec";

const HERE = fileURLToPath(new URL("./", import.meta.url));
const REPO = fileURLToPath(new URL("../../../../", import.meta.url));

/* ------------------------------------------------------------------ colour */

/** Three inks on one stock. Rose and ink are the brand's (brand/README.md); paper is the sleeve's. */
export const INK = {
  paper: "#E9DECA",
  /** the stock a slip or a tag is cut from (the brand's cream) */
  cream: "#F6F1E8",
  ink: "#0B0A10",
  /** text ink on paper: the brand ink, a touch warmer so large type does not go blue */
  text: "#15121A",
  /** rose on paper (4.6:1 on white), rose on ink, and the rose a whole panel is printed in */
  rose: "#C9426A",
  roseOnInk: "#E0557A",
  roseGround: "#D24E73",
} as const;

export type Ground = "paper" | "ink" | "rose";

/** what type and line are printed in on each ground */
export const ON: Record<Ground, { bg: string; text: string; accent: string; muted: string; rule: string }> = {
  paper: { bg: INK.paper, text: INK.text, accent: INK.rose, muted: "rgba(21,18,26,.66)", rule: INK.text },
  ink: {
    bg: INK.ink,
    text: INK.cream,
    accent: INK.roseOnInk,
    muted: "rgba(246,241,232,.68)",
    rule: INK.cream,
  },
  rose: { bg: INK.roseGround, text: INK.ink, accent: INK.cream, muted: "rgba(11,10,16,.74)", rule: INK.ink },
};

/* ------------------------------------------------------------------ type */

export const FACE = {
  // unquoted on purpose: these go into style="" and SVG attributes as they are
  display: "TDJ Fatface, Abril Fatface, Georgia, serif",
  label: "TDJ Archivo, Archivo, Helvetica Neue, Arial, sans-serif",
  mono: "TDJ Mono, Chivo Mono, ui-monospace, Menlo, monospace",
} as const;

/** the bundled faces (OFL 1.1; licences beside the files), as data URLs so a page needs no file access */
export const FONT_FILES = [
  { family: "TDJ Fatface", weight: "400", stretch: "", file: "abril-fatface" },
  { family: "TDJ Archivo", weight: "100 900", stretch: "62% 125%", file: "archivo" },
  { family: "TDJ Mono", weight: "400", stretch: "", file: "chivo-mono" },
  { family: "TDJ Mono", weight: "500", stretch: "", file: "chivo-mono" },
] as const;

const fontFile = (f: (typeof FONT_FILES)[number], sub: "latin" | "latin-ext") =>
  join(
    HERE,
    "fonts",
    f.file === "archivo"
      ? `archivo-${sub}-standard-normal.woff2`
      : `${f.file}-${sub}-${f.weight}-normal.woff2`,
  );

let fontCache: string | null = null;
export function printFonts(): string {
  if (fontCache) return fontCache;
  const css: string[] = [];
  for (const f of FONT_FILES)
    for (const sub of ["latin", "latin-ext"] as const) {
      const range =
        sub === "latin"
          ? "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+2116,U+2122,U+2190-2193,U+2212"
          : "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1EFF,U+20A0-20C0";
      css.push(
        `@font-face{font-family:"${f.family}";font-weight:${f.weight};${f.stretch ? `font-stretch:${f.stretch};` : ""}font-display:block;unicode-range:${range};src:url(data:font/woff2;base64,${readFileSync(fontFile(f, sub)).toString("base64")}) format("woff2")}`,
      );
    }
  // Inter, for the devices' own status bars (art.ts)
  fontCache = `${css.join("\n")}\n${interFonts()}`;
  return fontCache;
}

/** `Paste a set list.\nGet a *second opinion.*` → lines, the starred words in the accent ink */
export const markHtml = (s: string) =>
  esc(s)
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");

/* ------------------------------------------------------------------ devices (flat, true proportions) */

/**
 * A device as a printer would draw it: flat, front on, in points. `sw × sh` is the screen (the capture's own CSS
 * size), `r` the display's corner radius, `bezel` the black border under the glass, `band` the metal edge.
 * Phone: the 6.9" iPhone (440 × 956 pt, display radius 62 pt, about 2.4 mm of border and band: 14 pt). Tablet: the
 * 13" iPad (1032 × 1376 pt, radius 18 pt, 8.7 mm of bezel: 45 pt). Laptop: a 1440 × 900 pt window under a menu-bar
 * strip with the camera housing, on a base seen from the front.
 */
export interface Geom {
  sw: number;
  sh: number;
  r: number;
  bezel: number;
  band: number;
  /** laptop only: the menu-bar strip above the app, and the base's lip below the lid */
  menu?: number;
  lip?: number;
}
export const GEOM: Record<Frame, Geom> = {
  phone: { sw: 440, sh: 956, r: 62, bezel: 9, band: 5 },
  tablet: { sw: 1032, sh: 1376, r: 18, bezel: 40, band: 5 },
  duoOuter: { sw: 466, sh: 678, r: 48, bezel: 9, band: 5 },
  duoInner: { sw: 951, sh: 669, r: 42, bezel: 10, band: 5 },
  laptop: { sw: 1440, sh: 900, r: 12, bezel: 12, band: 3, menu: 30, lip: 20 },
};
/** the base of the laptop is this much wider than its lid */
const BASE_OVER = 1.15;

/** a device's outer box in points, and where its screen (the capture) sits in it */
export function deviceBox(frame: Frame) {
  const g = GEOM[frame];
  const e = g.bezel + g.band;
  const lidW = g.sw + 2 * e;
  const lidH = g.sh + 2 * e + (g.menu ?? 0);
  const w = frame === "laptop" ? lidW * BASE_OVER : lidW;
  const h = lidH + (g.lip ?? 0);
  const sx = (w - lidW) / 2 + e;
  const sy = e + (g.menu ?? 0);
  return { w, h, lidW, lidH, screen: { x: sx, y: sy, w: g.sw, h: g.sh } };
}

export interface Placed {
  frame: Frame;
  /** px per point */
  k: number;
  /** the outer box's centre and size in panel px, and its rotation (degrees, clockwise) */
  cx: number;
  cy: number;
  w: number;
  h: number;
  rot: number;
}

/** A device placed by its centre x, its top and its height (fractions of the panel). */
export function place(
  frame: Frame,
  W: number,
  H: number,
  d: { cx: number; top: number; h: number; rot?: number },
): Placed {
  const box = deviceBox(frame);
  const k = (d.h * H) / box.h;
  return {
    frame,
    k,
    cx: d.cx * W,
    cy: (d.top + d.h / 2) * H,
    w: box.w * k,
    h: box.h * k,
    rot: d.rot ?? 0,
  };
}

/** a point of the capture (CSS px from its top left) in panel px, through the device's placement */
export function screenPoint(p: Placed, x: number, y: number): { x: number; y: number } {
  const box = deviceBox(p.frame);
  const lx = (box.screen.x + x - box.w / 2) * p.k;
  const ly = (box.screen.y + y - box.h / 2) * p.k;
  const a = (p.rot * Math.PI) / 180;
  return { x: p.cx + lx * Math.cos(a) - ly * Math.sin(a), y: p.cy + lx * Math.sin(a) + ly * Math.cos(a) };
}

const BAND: Record<Ground, { band: string; edge: string }> = {
  paper: { band: "#26232B", edge: "rgba(255,255,255,.16)" },
  ink: { band: "#45414D", edge: "rgba(246,241,232,.30)" },
  rose: { band: "#1C1920", edge: "rgba(255,255,255,.14)" },
};

/** the menu-bar strip's colour: the capture's own top row */
const STRIP = { light: "#F3EFEA", dark: "#0E0E12" } as const;

/**
 * The device with one capture on its screen, as an absolutely placed, rotated box. The shadow is a halftone: the
 * device's own outline, moved down and right, printed in dots.
 */
export function deviceHtml(o: {
  p: Placed;
  capture: CaptureId;
  src: string;
  dark: boolean;
  ground: Ground;
  shadow?: boolean;
  z?: number;
}): string {
  const { p } = o;
  const g = GEOM[p.frame];
  const k = p.k;
  const box = deviceBox(p.frame);
  const e = (g.bezel + g.band) * k;
  const c = BAND[o.ground];
  const outerR = (g.r + g.bezel + g.band) * k;
  const lidW = box.lidW * k;
  const lidH = box.lidH * k;
  const lidX = (p.w - lidW) / 2;
  const laptop = p.frame === "laptop";
  const lidRadius = laptop ? `${outerR}px ${outerR}px ${4 * k}px ${4 * k}px` : `${outerR}px`;
  const dots = o.ground === "ink" ? "rgba(224,85,122,.55)" : "rgba(11,10,16,.5)";
  const dot = Math.max(5, Math.round(Math.min(p.w, p.h) * 0.012));
  const off = Math.min(p.w, p.h) * 0.05;
  const shadow =
    o.shadow === false
      ? ""
      : `<i style="position:absolute;left:${lidX + off}px;top:${off}px;width:${lidW}px;height:${p.h}px;border-radius:${lidRadius};background:radial-gradient(circle at center,${dots} 0 34%,transparent 37%) 0 0/${dot}px ${dot}px"></i>`;
  const keys =
    p.frame === "phone"
      ? [
          [-2.2, 172, 3, 34],
          [-2.2, 236, 3, 62],
          [-2.2, 314, 3, 62],
          [box.w - 0.8, 270, 3, 104],
        ]
          .map(
            ([x, y, w, h]) =>
              `<i style="position:absolute;left:${x! * k}px;top:${y! * k}px;width:${w! * k}px;height:${h! * k}px;background:${c.band};border-radius:${1.5 * k}px"></i>`,
          )
          .join("")
      : "";
  const chrome = screenChrome(p.frame, CAPTURE[o.capture], k, o.dark);
  const menu = laptop
    ? `<i style="position:absolute;left:${lidX + e}px;top:${e}px;width:${g.sw * k}px;height:${g.menu! * k + 1}px;background:${o.dark ? STRIP.dark : STRIP.light};border-radius:${g.r * k}px ${g.r * k}px 0 0"></i><i style="position:absolute;left:${p.w / 2 - 92 * k}px;top:${e - 1}px;width:${184 * k}px;height:${24 * k}px;background:#000;border-radius:0 0 ${9 * k}px ${9 * k}px"></i>`
    : "";
  const scrRadius = laptop ? `0 0 ${3 * k}px ${3 * k}px` : `${g.r * k}px`;
  const base = laptop
    ? `<i style="position:absolute;left:0;top:${lidH - 1}px;width:${p.w}px;height:${g.lip! * k + 1}px;background:linear-gradient(${c.band},#17151B);border-radius:${2 * k}px ${2 * k}px ${12 * k}px ${12 * k}px;box-shadow:inset 0 ${1.2 * k}px 0 ${c.edge}"></i><i style="position:absolute;left:${p.w / 2 - 90 * k}px;top:${lidH - 1}px;width:${180 * k}px;height:${6 * k}px;background:#0d0c10;border-radius:0 0 ${6 * k}px ${6 * k}px"></i>`
    : "";
  return `<div class="dev" data-frame="${p.frame}" style="left:${p.cx - p.w / 2}px;top:${p.cy - p.h / 2}px;width:${p.w}px;height:${p.h}px;transform:rotate(${p.rot}deg);z-index:${o.z ?? 3}">
${shadow}${keys}
<i style="position:absolute;left:${lidX}px;top:0;width:${lidW}px;height:${lidH}px;border-radius:${lidRadius};background:${c.band};box-shadow:inset 0 0 0 ${Math.max(1, 0.8 * k)}px ${c.edge}"></i>
<i style="position:absolute;left:${lidX + g.band * k}px;top:${g.band * k}px;width:${lidW - 2 * g.band * k}px;height:${lidH - 2 * g.band * k}px;border-radius:${laptop ? `${(g.r + g.bezel) * k}px ${(g.r + g.bezel) * k}px ${2 * k}px ${2 * k}px` : `${(g.r + g.bezel) * k}px`};background:#050506"></i>
${menu}
<div class="scr" style="left:${box.screen.x * k}px;top:${box.screen.y * k}px;width:${g.sw * k}px;height:${g.sh * k}px;border-radius:${scrRadius}"><img src="${pathToFileURL(o.src).href}" alt="">${chrome}</div>
${base}</div>`;
}

/* ------------------------------------------------------------------ printed matter */

/**
 * A 10-inch shellac record, flat: four bands of grooves (the four songs of a tanda) and a rose label printed a
 * hair out of register against its ink rings. `r` in px; drawn centred on (cx, cy).
 */
export function recordSvg(cx: number, cy: number, r: number, locale: Locale): string {
  const rings: string[] = [];
  const bands = [
    [0.44, 0.555],
    [0.575, 0.69],
    [0.71, 0.825],
    [0.845, 0.955],
  ];
  for (const [a, b] of bands) {
    const n = 9;
    for (let i = 0; i <= n; i++) {
      const rr = (a! + ((b! - a!) * i) / n) * r;
      rings.push(
        `<circle r="${rr.toFixed(1)}" fill="none" stroke="rgba(246,241,232,${i % 3 === 0 ? 0.13 : 0.07})" stroke-width="${(r * 0.0022).toFixed(2)}"/>`,
      );
    }
  }
  const shift = r * 0.007;
  const top = locale === "tr" ? "TANGO · VALS · MİLONGA" : "TANGO · VALS · MILONGA";
  const bottom = locale === "tr" ? "DÖRT ŞARKI · BİR TANDA" : "FOUR SONGS · ONE TANDA";
  const id = `rec${Math.round(cx)}_${Math.round(cy)}`;
  const fs = r * 0.058;
  return `<svg class="art" style="left:${cx - r}px;top:${cy - r}px" width="${2 * r}" height="${2 * r}" viewBox="${-r} ${-r} ${2 * r} ${2 * r}" aria-hidden="true">
<defs><path id="${id}a" d="M${-r * 0.275},0 A${r * 0.275},${r * 0.275} 0 0 1 ${r * 0.275},0"/><path id="${id}b" d="M${-r * 0.315},0 A${r * 0.315},${r * 0.315} 0 0 0 ${r * 0.315},0"/></defs>
<circle r="${r}" fill="${INK.ink}"/><circle r="${r * 0.992}" fill="none" stroke="rgba(246,241,232,.2)" stroke-width="${r * 0.004}"/>
${rings.join("")}
<path d="M0,0 L${r * 0.99},${-r * 0.1} A${r},${r} 0 0 1 ${r * 0.99},${r * 0.1} Z" fill="rgba(246,241,232,.045)"/><path d="M0,0 L${-r * 0.99},${r * 0.1} A${r},${r} 0 0 1 ${-r * 0.99},${-r * 0.1} Z" fill="rgba(246,241,232,.045)"/>
<circle cx="${shift}" cy="${shift}" r="${r * 0.37}" fill="${INK.roseOnInk}"/>
<circle r="${r * 0.37}" fill="none" stroke="${INK.cream}" stroke-opacity=".8" stroke-width="${r * 0.004}"/><circle r="${r * 0.345}" fill="none" stroke="${INK.ink}" stroke-opacity=".7" stroke-width="${r * 0.003}"/>
<g font-family="${FACE.label}" font-weight="800" font-stretch="70%" font-size="${fs}" fill="${INK.ink}" letter-spacing="${fs * 0.14}" text-anchor="middle">
<text><textPath href="#${id}a" startOffset="50%">${esc(top)}</textPath></text>
<text font-weight="600" font-size="${fs * 0.72}" letter-spacing="${fs * 0.16}"><textPath href="#${id}b" startOffset="50%">${esc(bottom)}</textPath></text></g>
<text y="${-r * 0.075}" text-anchor="middle" font-family="${FACE.display}" font-size="${r * 0.15}" fill="${INK.ink}">T-DJ</text>
<line x1="${-r * 0.17}" x2="${r * 0.17}" y1="${r * 0.11}" y2="${r * 0.11}" stroke="${INK.ink}" stroke-width="${r * 0.004}"/>
<text y="${r * 0.19}" text-anchor="middle" font-family="${FACE.mono}" font-size="${r * 0.042}" fill="${INK.ink}" letter-spacing="${r * 0.008}">78 RPM</text>
<circle r="${r * 0.028}" fill="${INK.paper}"/><circle r="${r * 0.028}" fill="none" stroke="${INK.ink}" stroke-opacity=".5" stroke-width="${r * 0.004}"/></svg>`;
}

/** A flat disc of one ink, with a halftone rim that fades outwards (a spot colour running out). */
export function discHtml(cx: number, cy: number, r: number, color: string, halo = true): string {
  const dot = Math.max(6, Math.round(r * 0.03));
  const R = r * 1.28;
  return `${
    halo
      ? `<i class="art" style="left:${cx - R}px;top:${cy - R}px;width:${2 * R}px;height:${2 * R}px;border-radius:50%;background:radial-gradient(circle at center,${color} 0 36%,transparent 39%) 0 0/${dot}px ${dot}px;-webkit-mask-image:radial-gradient(circle closest-side,#000 76%,transparent 100%);mask-image:radial-gradient(circle closest-side,#000 76%,transparent 100%)"></i>`
      : ""
  }<i class="art" style="left:${cx - r}px;top:${cy - r}px;width:${2 * r}px;height:${2 * r}px;border-radius:50%;background:${color}"></i>`;
}

/** A field of halftone dots fading in one direction (a tint laid behind a device or along an edge). */
export function halftoneHtml(o: {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  dot: number;
  fade: string;
  angle?: number;
}): string {
  return `<i class="art" style="left:${o.x}px;top:${o.y}px;width:${o.w}px;height:${o.h}px;background:radial-gradient(circle at center,${o.color} 0 33%,transparent 36%) 0 0/${o.dot}px ${o.dot}px;-webkit-mask-image:${o.fade};mask-image:${o.fade}${o.angle ? `;transform:rotate(${o.angle}deg)` : ""}"></i>`;
}

/**
 * The set list a DJ pastes into Import a night (spec.ts → IMPORT_LIST, the real input of the capture beside it), as
 * a typed slip. One line is ringed in rose: the milonga the review finds inside a tango tanda.
 */
export function slipHtml(o: { x: number; y: number; w: number; rot: number; locale: Locale }): string {
  const rows = IMPORT_LIST.split("\n").slice(0, 14);
  const fs = o.w * 0.046;
  const pad = o.w * 0.085;
  const title = o.locale === "tr" ? "CUMARTESİ · SET LİSTESİ" : "SATURDAY · SET LIST";
  const body = rows
    .map((r, i) => {
      const ring = i === 6;
      const t = r === "" ? "&nbsp;" : esc(r);
      return `<div style="position:relative;white-space:nowrap">${t}${
        ring
          ? `<svg viewBox="0 0 100 30" preserveAspectRatio="none" style="position:absolute;left:${-fs * 0.6}px;top:${-fs * 0.3}px;width:${fs * 9.6}px;height:${fs * 1.9}px;overflow:visible"><path d="M6,17 C4,6 30,2 54,3 C82,4 98,9 95,17 C92,26 60,28 38,27 C18,26 3,24 8,12" fill="none" stroke="${INK.rose}" stroke-width="1.6" vector-effect="non-scaling-stroke" style="stroke-width:${Math.max(2, fs * 0.09)}px"/></svg>`
          : ""
      }</div>`;
    })
    .join("");
  return `<div class="slip" style="left:${o.x}px;top:${o.y}px;width:${o.w}px;padding:${pad}px ${pad}px ${pad * 1.4}px;transform:rotate(${o.rot}deg);font:400 ${fs}px/1.52 ${FACE.mono};box-shadow:${o.w * 0.022}px ${o.w * 0.022}px 0 rgba(11,10,16,.16)">
<div style="font:800 ${fs * 0.86}px/1 ${FACE.label};font-stretch:70%;letter-spacing:.16em;padding-bottom:${fs * 0.7}px;margin-bottom:${fs * 0.7}px;border-bottom:${Math.max(2, fs * 0.07)}px solid ${INK.text}">${title}</div>${body}</div>`;
}

/** A round stamp (the closer's "iPhone · iPad · Mac"), printed a hair out of register. */
export function stampSvg(cx: number, cy: number, r: number, rot: number, locale: Locale): string {
  const id = `st${Math.round(cx)}`;
  const ring =
    locale === "tr" ? "HESAP YOK · REKLAM YOK · TAKİP YOK · " : "NO ACCOUNT · NO ADS · NO TRACKING · ";
  const fs = r * 0.155;
  return `<svg class="art" style="left:${cx - r}px;top:${cy - r}px;transform:rotate(${rot}deg);z-index:4" width="${2 * r}" height="${2 * r}" viewBox="${-r} ${-r} ${2 * r} ${2 * r}" aria-hidden="true">
<defs><path id="${id}" d="M0,${-r * 0.76} A${r * 0.76},${r * 0.76} 0 1 1 -0.01,${-r * 0.76}"/></defs>
<circle cx="${r * 0.03}" cy="${r * 0.03}" r="${r * 0.97}" fill="${INK.cream}"/>
<circle r="${r * 0.97}" fill="none" stroke="${INK.ink}" stroke-width="${r * 0.022}"/><circle r="${r * 0.6}" fill="none" stroke="${INK.ink}" stroke-width="${r * 0.012}"/>
<text font-family="${FACE.label}" font-weight="800" font-stretch="68%" font-size="${fs}" fill="${INK.ink}" letter-spacing="${fs * 0.1}"><textPath href="#${id}" textLength="${(2 * Math.PI * r * 0.76 * 0.985).toFixed(1)}">${esc(ring)}</textPath></text>
<text y="${-r * 0.12}" text-anchor="middle" font-family="${FACE.display}" font-size="${r * 0.3}" fill="${INK.rose}">iPhone</text>
<text y="${r * 0.14}" text-anchor="middle" font-family="${FACE.display}" font-size="${r * 0.3}" fill="${INK.ink}">iPad</text>
<text y="${r * 0.4}" text-anchor="middle" font-family="${FACE.display}" font-size="${r * 0.3}" fill="${INK.rose}">Mac</text></svg>`;
}

/* ------------------------------------------------------------------ layouts */

/** tall: the iPhones; page: the iPad and the folded iPhone Duo (about 3:4); wide: the Mac and the open Duo */
export type Family = "portrait" | "page" | "wide";
export const familyOf = (W: number, H: number): Family =>
  W > H ? "wide" : W / H > 0.6 ? "page" : "portrait";

export interface TextBox {
  /** the block's left edge and width (fractions of W); its top, or with `bottom` its bottom edge (fractions of H) */
  x: number;
  w: number;
  y: number;
  bottom?: boolean;
  /** the tallest the headline may be (fraction of H) */
  hh: number;
  /** a larger cap on the headline's size than the grid's (fraction of W): the panels that are mostly type */
  max?: number;
  align?: "left" | "center";
}
export interface DevBox {
  cx: number;
  top: number;
  h: number;
  rot?: number;
}
export interface Callout {
  /** an anchor the capture measured (spec.ts → Shot.anchors) */
  anchor: string;
  words: Record<Locale, string>;
  /** where the tag's nearest corner sits from the anchor's point (fractions of W) */
  dx: number;
  dy: number;
  /** the point on the anchor's box the leader ends at (0–1 across, 0–1 down) */
  at?: [number, number];
}
export interface Layout {
  ground: Ground;
  /** a split panel: below this fraction of the height the ground is paper */
  split?: number;
  text: TextBox;
  dev: DevBox;
  callouts?: Callout[];
  /** the device hangs over the top of the panel: no folio line, the screen's name sits on the headline instead */
  noFolio?: boolean;
}

/**
 * The eight compositions, once for upright panels (iPhone, iPad, iPhone Duo folded) and once for wide ones (Mac,
 * iPhone Duo open). No two are alike: the device is cropped, tilted, hung from the top or stood to one side, and
 * the ground changes ink.
 */
const TALL: Layout[] = [
  {
    ground: "paper",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.27 },
    dev: { cx: 0.585, top: 0.47, h: 0.7, rot: -5 },
    callouts: [
      {
        anchor: "score",
        words: { "en-US": "scored, with reasons", tr: "puanı ve gerekçesi" },
        dx: 0.19,
        dy: 0,
      },
    ],
  },
  {
    ground: "ink",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.2 },
    dev: { cx: 0.54, top: 0.395, h: 0.72 },
    callouts: [
      {
        anchor: "ttc",
        words: { "en-US": "left in this song", tr: "şarkının bitmesine" },
        dx: -0.3,
        dy: 0.07,
        at: [0.2, 0.9],
      },
    ],
  },
  {
    ground: "ink",
    split: 0.5,
    noFolio: true,
    text: { x: 0.07, w: 0.86, y: 0.955, bottom: true, hh: 0.14 },
    dev: { cx: 0.5, top: -0.045, h: 0.745 },
    callouts: [
      {
        anchor: "audition",
        words: { "en-US": "hear it first", tr: "önce dinleyin" },
        dx: 0.2,
        dy: -0.085,
        at: [0.8, 0.2],
      },
    ],
  },
  {
    ground: "paper",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.2 },
    dev: { cx: 0.64, top: 0.43, h: 0.68, rot: 4 },
  },
  {
    ground: "ink",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.3, max: 0.215 },
    dev: { cx: 0.56, top: 0.54, h: 0.62 },
  },
  {
    ground: "paper",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.22 },
    dev: { cx: 0.44, top: 0.435, h: 0.7, rot: -3 },
  },
  {
    ground: "ink",
    text: { x: 0.07, w: 0.86, y: 0.955, bottom: true, hh: 0.13, align: "center" },
    dev: { cx: 0.5, top: 0.085, h: 0.66 },
  },
  {
    ground: "rose",
    text: { x: 0.07, w: 0.86, y: 0.088, hh: 0.25 },
    dev: { cx: 0.46, top: 0.5, h: 0.66, rot: 3 },
  },
];

/**
 * A page is shorter for its width than a phone: the two panels with the words at the foot give them more room. The
 * first two carry no call-out: a tablet's screen is dense there, and a tag would sit on something worth reading.
 */
const PAGE: Layout[] = TALL.map((l, i) => {
  if (i === 2)
    return { ...l, split: 0.47, dev: { cx: 0.5, top: -0.06, h: 0.7 }, text: { ...l.text, hh: 0.13 } };
  if (i === 6) return { ...l, dev: { cx: 0.5, top: 0.092, h: 0.6 }, text: { ...l.text, hh: 0.12 } };
  if (i < 2) {
    const { callouts: _none, ...rest } = l;
    return rest;
  }
  return l;
});

const WIDE: Layout[] = [
  {
    ground: "paper",
    text: { x: 0.045, w: 0.6, y: 0.135, hh: 0.21 },
    dev: { cx: 0.6, top: 0.43, h: 0.8, rot: -2 },
    callouts: [
      {
        anchor: "score",
        words: { "en-US": "scored, with reasons", tr: "puanı ve gerekçesi" },
        dx: -0.05,
        dy: -0.045,
      },
    ],
  },
  {
    ground: "ink",
    text: { x: 0.4, w: 0.555, y: 0.135, hh: 0.2 },
    dev: { cx: 0.52, top: 0.44, h: 0.76 },
    callouts: [
      {
        anchor: "ttc",
        words: { "en-US": "left in this song", tr: "şarkının bitmesine" },
        dx: 0.05,
        dy: 0.04,
        at: [0.8, 0.9],
      },
    ],
  },
  {
    ground: "ink",
    split: 0.5,
    noFolio: true,
    text: { x: 0.045, w: 0.7, y: 0.945, bottom: true, hh: 0.17 },
    dev: { cx: 0.5, top: -0.17, h: 0.74 },
    callouts: [
      {
        anchor: "audition",
        words: { "en-US": "hear it first", tr: "önce dinleyin" },
        dx: -0.06,
        dy: 0.05,
        at: [0.2, 0.8],
      },
    ],
  },
  {
    ground: "paper",
    text: { x: 0.045, w: 0.6, y: 0.135, hh: 0.2 },
    dev: { cx: 0.64, top: 0.44, h: 0.8, rot: 2 },
  },
  {
    ground: "ink",
    text: { x: 0.045, w: 0.8, y: 0.135, hh: 0.3, max: 0.094 },
    dev: { cx: 0.7, top: 0.57, h: 0.62 },
  },
  {
    ground: "paper",
    text: { x: 0.5, w: 0.455, y: 0.135, hh: 0.21 },
    dev: { cx: 0.4, top: 0.47, h: 0.76, rot: -2 },
  },
  {
    ground: "ink",
    text: { x: 0.15, w: 0.7, y: 0.95, bottom: true, hh: 0.11, align: "center" },
    dev: { cx: 0.5, top: 0.105, h: 0.62 },
  },
  {
    ground: "rose",
    text: { x: 0.045, w: 0.6, y: 0.135, hh: 0.21 },
    dev: { cx: 0.62, top: 0.45, h: 0.78, rot: 2 },
  },
];

export const LAYOUTS: Record<Family, Layout[]> = { portrait: TALL, page: PAGE, wide: WIDE };

/** the grid every panel shares (fractions): the folio line at the top, the side margin */
export const GRID = {
  portrait: { margin: 0.07, folio: 0.036, rule: 0.058, label: 0.027, deck: 0.039, maxHead: 0.16, tag: 0.027 },
  page: { margin: 0.07, folio: 0.04, rule: 0.064, label: 0.02, deck: 0.03, maxHead: 0.118, tag: 0.02 },
  wide: {
    margin: 0.045,
    folio: 0.052,
    rule: 0.088,
    label: 0.0125,
    deck: 0.0165,
    maxHead: 0.072,
    tag: 0.0125,
  },
} as const;

/** a capture's measured anchors (capture.ts writes them beside the picture); none when the file is not there */
export type Anchors = Record<string, { x: number; y: number; w: number; h: number }>;
export function readAnchors(captureFile: string): Anchors {
  const f = captureFile.replace(/\.png$/, ".json");
  if (!existsSync(f)) return {};
  try {
    return JSON.parse(readFileSync(f, "utf8")) as Anchors;
  } catch {
    return {};
  }
}

export const isDark = (shot: string) => !!SHOTS.find((s) => s.id === shot)?.dark;

const grainSvg = (seed: number) =>
  `url("data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='2' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.1 -.32'/></filter><rect width='600' height='600' filter='url(%23n)'/></svg>`.replace(
      /%23/g,
      "#",
    ),
  )}")`;

/** the page's CSS: faces, grounds, type styles, the device's screen, printed matter */
export function printCss(grain = true): string {
  return `${printFonts()}
*{box-sizing:border-box}
html,body{margin:0;overflow:hidden}
body{-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision}
#strip{position:absolute;left:0;top:0;transform:translateX(calc(var(--panel,0) * -1 * var(--W)))}
.ground,.panel{position:absolute;top:0;height:100%}
.panel{overflow:hidden}
.art{position:absolute;display:block;pointer-events:none}
.dev{position:absolute;transform-origin:50% 50%}
.dev i{display:block}
.scr{position:absolute;overflow:hidden;background:#000}
.scr>img{position:absolute;left:0;top:0;width:100%;height:100%;display:block}
.folio{position:absolute;display:flex;justify-content:space-between;align-items:baseline;font-family:${FACE.label};font-weight:800;font-stretch:68%;letter-spacing:.17em;text-transform:uppercase;white-space:nowrap;z-index:6}
.folio b{font-weight:800}
.kick{font-family:${FACE.label};font-weight:800;font-stretch:68%;letter-spacing:.17em;text-transform:uppercase;white-space:nowrap}
.folio span:last-child{font-family:${FACE.mono};font-weight:500;letter-spacing:.06em;font-stretch:100%}
.rule{position:absolute;z-index:6}
.txt{position:absolute;display:flex;flex-direction:column;z-index:5}
.txt h1{margin:0;font-family:${FACE.display};font-weight:400;line-height:.94;letter-spacing:-.012em;text-wrap:balance;overflow-wrap:normal}
.txt h1 em{font-style:normal}
.txt p{margin:0;font-family:${FACE.label};font-weight:500;font-stretch:92%;line-height:1.28;text-wrap:pretty}
.tag{position:absolute;z-index:7;font-family:${FACE.mono};font-weight:500;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap;line-height:1}
.lead{position:absolute;z-index:6;pointer-events:none;overflow:visible}
.slip{position:absolute;background:${INK.cream};color:${INK.text};z-index:2;transform-origin:50% 50%}
.grain{position:absolute;inset:0;z-index:9;pointer-events:none;${grain ? `background:${grainSvg(7)};mix-blend-mode:multiply;opacity:.5` : "display:none"}}
.grain.dk{mix-blend-mode:screen;opacity:.22}`;
}

/** the folio line of a panel: the screen's name, the edition's number, a double rule below */
function folioHtml(W: number, H: number, fam: Family, ground: Ground, left: string, right: string): string {
  const g = GRID[fam];
  const c = ON[ground];
  const m = g.margin * W;
  const fs = g.label * W;
  const y = g.rule * H;
  const thick = Math.max(3, Math.round(fs * 0.16));
  return `<div class="folio" style="left:${m}px;width:${W - 2 * m}px;top:${g.folio * H - fs * 0.5}px;font-size:${fs}px;color:${c.text}"><span><b>T-DJ</b>&ensp;<span style="color:${c.accent}">/</span>&ensp;${esc(left)}</span><span style="font-size:${fs * 0.86}px;color:${c.muted}">${esc(right)}</span></div>
<i class="rule" style="left:${m}px;width:${W - 2 * m}px;top:${y}px;height:${thick}px;background:${c.rule}"></i><i class="rule" style="left:${m}px;width:${W - 2 * m}px;top:${y + thick * 2.2}px;height:${Math.max(1, Math.round(thick / 3))}px;background:${c.rule}"></i>`;
}

/** the words of a panel: the headline (fitted by the page's script to its box) and the deck */
function textHtml(
  W: number,
  H: number,
  fam: Family,
  ground: Ground,
  t: TextBox,
  panel: Panel,
  locale: Locale,
  kicker = false,
) {
  const g = GRID[fam];
  const c = ON[ground];
  const deck = g.deck * W;
  const label = g.label * W;
  const kick = kicker
    ? `<div class="kick" style="font-size:${label}px;margin-bottom:${label * 0.9}px;padding-bottom:${label * 0.7}px;border-bottom:${Math.max(3, Math.round(label * 0.16))}px solid ${c.rule};width:100%"><b>T-DJ</b>&ensp;<span style="color:${c.accent}">/</span>&ensp;${esc(panel.kicker[locale])}</div>`
    : "";
  const pos = t.bottom ? `bottom:${(1 - t.y) * H}px` : `top:${t.y * H}px`;
  const align = t.align === "center" ? "text-align:center;align-items:center" : "";
  return `<div class="txt" style="left:${t.x * W}px;width:${t.w * W}px;${pos};color:${c.text};${align}">
${kick}<h1 data-fit="${Math.round(t.hh * H)}" data-max="${Math.round((t.max ?? g.maxHead) * W)}" style="width:100%;font-size:${Math.round((t.max ?? g.maxHead) * W)}px">${markHtml(panel.headline[locale]).replace(/<em>/g, `<em style="color:${c.accent}">`)}</h1>
<p style="font-size:${deck}px;margin-top:${deck * 0.75}px;color:${c.muted};max-width:${t.align === "center" ? "100%" : `${Math.min(t.w * W, deck * 23)}px`}">${esc(panel.deck[locale])}</p></div>`;
}

/** a call-out: a ring on a real detail of the screen, a hairline, a tag with a few words */
function calloutHtml(
  W: number,
  fam: Family,
  ground: Ground,
  p: Placed,
  a: Anchors,
  c: Callout,
  locale: Locale,
) {
  const r = a[c.anchor];
  if (!r) return "";
  const at = c.at ?? [0.5, 0.5];
  const pt = screenPoint(p, r.x + r.w * at[0], r.y + r.h * at[1]);
  const fs = GRID[fam].tag * W;
  const tx = pt.x + c.dx * W;
  const ty = pt.y + c.dy * W;
  const fg = ground === "ink" ? INK.ink : INK.cream;
  const bg = ground === "ink" ? INK.cream : INK.ink;
  const line = ground === "paper" ? INK.rose : ground === "ink" ? INK.roseOnInk : INK.ink;
  const ring = fs * 0.5;
  const sw = Math.max(2.5, fs * 0.1);
  // the tag hangs from the end of the leader: to its left when the leader runs left, above when it runs up,
  // level with it when the leader is level
  const tr = `translate(${c.dx < 0 ? "-100%" : "0"},${Math.abs(c.dy) < 0.005 ? "-50%" : c.dy < 0 ? "-100%" : "0"})`;
  return `<svg class="lead" style="left:0;top:0" width="1" height="1"><line x1="${pt.x}" y1="${pt.y}" x2="${tx}" y2="${ty}" stroke="${line}" stroke-width="${sw}"/><circle cx="${pt.x}" cy="${pt.y}" r="${ring}" fill="${line}" fill-opacity=".18" stroke="${line}" stroke-width="${sw}"/><circle cx="${pt.x}" cy="${pt.y}" r="${ring * 0.28}" fill="${line}"/></svg>
<span class="tag" style="left:${tx}px;top:${ty}px;transform:${tr};font-size:${fs}px;padding:${fs * 0.55}px ${fs * 0.75}px;background:${bg};color:${fg};box-shadow:${fs * 0.22}px ${fs * 0.22}px 0 ${line}">${esc(c.words[locale])}</span>`;
}

/**
 * One set in one locale: the eight panels side by side as one sheet. Art that crosses a seam is laid on the sheet
 * under the panels; everything else is clipped to its own panel.
 */
export function sheetHtml(setId: SetId, locale: Locale, rawOf: (shot: string) => string): string {
  const set = SETS[setId];
  const { width: W, height: H } = set.out;
  const fam = familyOf(W, H);
  const L = LAYOUTS[fam];
  const n = PANELS.length;
  const u = Math.min(W, H);
  const grounds: string[] = [];
  const cross: string[] = [];
  const panels: string[] = [];

  // what crosses the seams: the record (1 | 2), the rose disc (5 | 6)
  const tall = fam !== "wide";
  const rec = tall
    ? { cx: W, cy: 0.845 * H, r: (fam === "page" ? 0.5 : 0.6) * W }
    : { cx: W, cy: 0.66 * H, r: 0.3 * W };
  cross.push(recordSvg(rec.cx, rec.cy, rec.r, locale));
  const disc =
    fam === "portrait"
      ? { cx: 5 * W, cy: 0.69 * H, r: 0.52 * W }
      : fam === "page"
        ? { cx: 5 * W, cy: 0.74 * H, r: 0.42 * W }
        : { cx: 5 * W, cy: 0.72 * H, r: 0.25 * W };
  cross.push(discHtml(disc.cx, disc.cy, disc.r, INK.roseOnInk, false));

  PANELS.forEach((panel, i) => {
    const lay = L[i]!;
    const x0 = i * W;
    const c = ON[lay.ground];
    grounds.push(`<i class="ground" style="left:${x0}px;width:${W}px;background:${c.bg}"></i>`);
    if (lay.split) {
      const dot = Math.max(8, Math.round(u * 0.011));
      grounds.push(
        `<i class="ground" style="left:${x0}px;width:${W}px;top:${lay.split * H}px;height:${(1 - lay.split) * H}px;background:${INK.paper}"></i>`,
        halftoneHtml({
          x: x0,
          y: lay.split * H - dot * 9,
          w: W,
          h: dot * 9,
          color: INK.paper,
          dot,
          fade: "linear-gradient(to top,#000,transparent)",
        }),
      );
    }
    const src = rawOf(panel.shot);
    const p = place(set.frame, W, H, lay.dev);
    const dark = isDark(panel.shot);
    const inner: string[] = [];
    // each panel's own printed matter
    if (i === 1) {
      // the Booth: a rose tint rising from the floor behind the device
      const dot = Math.max(8, Math.round(u * 0.013));
      inner.push(
        halftoneHtml({
          x: 0,
          y: H * 0.56,
          w: W,
          h: H * 0.44,
          color: "rgba(224,85,122,.5)",
          dot,
          fade: "linear-gradient(to top,#000 5%,transparent 92%)",
        }),
      );
    }
    if (i === 3) {
      const s = tall
        ? { x: 0.035 * W, y: 0.445 * H, w: 0.5 * W, rot: -5 }
        : { x: 0.035 * W, y: 0.5 * H, w: 0.2 * W, rot: -4 };
      inner.push(slipHtml({ ...s, locale }));
    }
    if (i === 6) {
      const r = tall ? 0.47 * W : 0.3 * H;
      inner.push(
        discHtml(p.cx, p.cy + p.h * 0.1, r, "rgba(224,85,122,.9)", true).replace(
          /<i class="art" style="[^"]*border-radius:50%;background:rgba\(224,85,122,\.9\)"><\/i>$/,
          "",
        ),
      );
    }
    if (i === 7) {
      const r = tall ? (fam === "page" ? 0.15 : 0.2) * W : 0.2 * H;
      const at = tall ? { x: 0.8 * W, y: 0.515 * H } : { x: 0.125 * W, y: 0.7 * H };
      inner.push(stampSvg(at.x, at.y, r, 12, locale));
    }
    const text = lay.split && lay.text.bottom ? "paper" : lay.ground;
    const anchors = readAnchors(src);
    inner.push(
      lay.noFolio ? "" : folioHtml(W, H, fam, lay.ground, panel.kicker[locale], `Nº ${i + 1} / ${n}`),
      textHtml(W, H, fam, text, lay.text, panel, locale, !!lay.noFolio),
      deviceHtml({ p, capture: set.capture, src, dark, ground: lay.split ? "ink" : lay.ground }),
      ...(lay.callouts ?? []).map((co) => calloutHtml(W, fam, lay.ground, p, anchors, co, locale)),
      `<i class="grain${lay.ground === "ink" ? " dk" : ""}"></i>`,
    );
    panels.push(
      `<section class="panel" data-panel="${panel.id}" style="left:${x0}px;width:${W}px">${inner.join("\n")}</section>`,
    );
  });

  return `<!doctype html><html lang="${locale === "tr" ? "tr" : "en"}"><head><meta charset="utf-8"><style>
${printCss()}
html,body{width:${W}px;height:${H}px;background:${INK.paper}}
#strip{--W:${W}px;width:${W * n}px;height:${H}px}
</style></head><body><div id="strip">${grounds.join("")}${cross.join("")}${panels.join("\n")}</div></body></html>`;
}

/* ------------------------------------------------------------------ header images */

/** where the header's devices stand (fractions of the image): all of them outside Apple's art safe area */
export function headerDevices(
  h: HeaderSpec,
): Array<{ frame: Frame; capture: CaptureId; shot: string; d: DevBox }> {
  const wide = h.width / h.height > 2;
  return wide
    ? [
        { frame: "laptop", capture: "mac", shot: "compose", d: { cx: 0.13, top: 0.2, h: 0.6, rot: -3 } },
        { frame: "tablet", capture: "tablet", shot: "review", d: { cx: 0.83, top: 0.1, h: 1.0, rot: 4 } },
        { frame: "phone", capture: "phone", shot: "booth", d: { cx: 0.94, top: 0.3, h: 0.9, rot: -5 } },
      ]
    : [
        { frame: "laptop", capture: "mac", shot: "compose", d: { cx: 0.185, top: 0.56, h: 0.36, rot: -3 } },
        { frame: "tablet", capture: "tablet", shot: "review", d: { cx: 0.785, top: 0.44, h: 0.64, rot: 4 } },
        { frame: "phone", capture: "phone", shot: "booth", d: { cx: 0.91, top: 0.52, h: 0.54, rot: -5 } },
      ];
}

/**
 * The product page header: the sleeve itself. Inside Apple's art safe area the lockup and one line; outside it the
 * record, a rose sun and the three devices, which may be cropped on any screen.
 */
export function headerSheetHtml(
  h: HeaderSpec,
  locale: Locale,
  rawOf: (cap: CaptureId, shot: string) => string,
): string {
  const { width: W, height: H, safe } = h;
  const wide = W / H > 2;
  const lockup = readFileSync(join(REPO, "brand/lockup.svg"), "utf8").replace(
    /<title[^>]*>.*?<\/title>/s,
    "",
  );
  const devs = headerDevices(h)
    .map((d, i) =>
      deviceHtml({
        p: place(d.frame, W, H, d.d),
        capture: d.capture,
        src: rawOf(d.capture, d.shot),
        dark: isDark(d.shot),
        ground: "paper",
        z: 3 + i,
      }),
    )
    .join("\n");
  // the record and the sun stop short of the safe area: nothing lies under the words
  const rec = wide ? { cx: 0.115 * W, cy: 0.99 * H, r: 0.5 * H } : { cx: 0.125 * W, cy: 0.5 * H, r: 0.4 * H };
  const sun = wide ? { cx: 0.87 * W, cy: 0.3 * H, r: 0.46 * H } : { cx: 0.83 * W, cy: 0.56 * H, r: 0.3 * H };
  const dot = Math.round(H * 0.0105);
  const size = Math.round(safe.height * (wide ? 0.185 : 0.14));
  const lockH = safe.height * (wide ? 0.2 : 0.15);
  const fs = H * 0.016;
  const m = W * 0.022;
  return `<!doctype html><html lang="${locale === "tr" ? "tr" : "en"}"><head><meta charset="utf-8"><style>
${printCss(false)}
html,body{width:${W}px;height:${H}px;background:${INK.paper}}
.safe{position:absolute;left:${safe.x}px;top:${safe.y}px;width:${safe.width}px;height:${safe.height}px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${safe.height * 0.075}px;z-index:8;text-align:center;color:${INK.text}}
.safe svg{height:${lockH}px;width:auto;display:block;flex:none}
.safe h1{margin:0;font-family:${FACE.display};font-weight:400;line-height:.96;letter-spacing:-.012em;width:100%}
.safe h1 em{font-style:normal;color:${INK.rose}}
.safe .ln{display:table;margin:0 auto;white-space:nowrap}
.safe p{margin:0;font:800 ${safe.height * 0.042}px/1 ${FACE.label};font-stretch:68%;letter-spacing:.2em;text-transform:uppercase;white-space:nowrap}
</style></head><body>
${halftoneHtml({ x: 0, y: H * 0.5, w: W, h: H * 0.5, color: "rgba(11,10,16,.2)", dot, fade: "linear-gradient(to top,#000,transparent 85%)" })}
${discHtml(sun.cx, sun.cy, sun.r, INK.rose, true)}
${recordSvg(rec.cx, rec.cy, rec.r, locale)}
${devs}
<div class="folio" style="left:${m}px;width:${W - 2 * m}px;top:${m * 0.8}px;font-size:${fs}px;color:${INK.text}"><span><b>T-DJ</b></span><span style="color:${ON.paper.muted}">iPhone · iPad · Mac</span></div>
<div class="safe">${lockup}<h1 data-fit="${Math.round(safe.height * 0.5)}" data-max="${size}" style="font-size:${size}px">${HEADER_COPY[
    locale
  ]
    .split("\n")
    .map((l) => `<span class="ln">${markHtml(l)}</span>`)
    .join("")}</h1><p>${esc(locale === "tr" ? "Tango DJ'leri için" : "For tango DJs")}</p></div>
</body></html>`;
}

/**
 * Runs in the page: fits every `[data-fit]` headline to its box (the largest size at which no word is wider than
 * the box and the lines are no taller than `data-fit`), then reports what the page shows: each panel's headline and
 * deck (their rectangles relative to the panel, the size chosen) and whether a device lies over or under them.
 */
export const FIT_SCRIPT = `(() => {
  const fit = (el) => {
    let lo = 8, hi = Number(el.dataset.max);
    const maxH = Number(el.dataset.fit);
    const ok = (s) => {
      el.style.fontSize = s + "px";
      const lines = [...el.querySelectorAll(".ln")];
      return el.scrollWidth <= el.clientWidth + 1 && el.offsetHeight <= maxH && lines.every((l) => l.offsetWidth <= el.clientWidth);
    };
    if (ok(hi)) return hi;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (ok(mid)) lo = mid; else hi = mid; }
    el.style.fontSize = lo + "px";
    return lo;
  };
  const sizes = new Map();
  for (const el of document.querySelectorAll("[data-fit]")) sizes.set(el, fit(el));
  return sizes.size;
})()`;

export const MEASURE_SCRIPT = `(() => {
  const strip = document.getElementById("strip");
  const out = [];
  for (const panel of document.querySelectorAll(".panel")) {
    const pr = panel.getBoundingClientRect();
    const rel = (r) => ({ x: Math.round(r.left - pr.left), y: Math.round(r.top - pr.top), w: Math.round(r.width), h: Math.round(r.height) });
    const h1 = panel.querySelector(".txt h1");
    const deck = panel.querySelector(".txt p");
    const lines = (el) => { const rg = document.createRange(); rg.selectNodeContents(el); return [...rg.getClientRects()]; };
    let covered = 0;
    for (const el of [h1, deck]) for (const r of lines(el)) for (const fx of [0.02, 0.5, 0.98]) for (const fy of [0.2, 0.8]) {
      const x = r.left + r.width * fx, y = r.top + r.height * fy;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      if (document.elementsFromPoint(x, y).some((e) => e.closest(".dev,.slip,.tag"))) covered++;
    }
    const hl = lines(h1);
    const box = hl.reduce((a, r) => ({ l: Math.min(a.l, r.left), t: Math.min(a.t, r.top), r: Math.max(a.r, r.right), b: Math.max(a.b, r.bottom) }), { l: 1e9, t: 1e9, r: -1e9, b: -1e9 });
    const tags = [...panel.querySelectorAll(".tag")].map((t) => rel(t.getBoundingClientRect()));
    out.push({
      id: panel.dataset.panel,
      size: Math.round(parseFloat(getComputedStyle(h1).fontSize)),
      lines: new Set(hl.map((r) => Math.round(r.top))).size,
      head: (() => { const r = h1.getBoundingClientRect(); return rel({ left: box.l, top: r.top, width: box.r - box.l, height: r.height }); })(),
      deck: rel(deck.getBoundingClientRect()),
      overflow: h1.scrollWidth > h1.clientWidth + 1,
      covered,
      tags,
    });
  }
  return out;
})()`;
