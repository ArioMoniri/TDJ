/**
 * Store creative v5, step 2: the screenshot sets and the product page header images, drawn as print (print.ts,
 * docs/store/ART_DIRECTION.md): each set is one sheet of eight panels side by side, cut into panels by moving the
 * sheet under a viewport of the exact upload size and taking an opaque JPEG of each.
 *
 * Before a set is cut the page fits every headline to its box and measures what it shows; a headline that would be
 * clipped, run off its panel or lie on a device stops the run. The measurements go into <out>/store-creative.json,
 * which the tests read (test/creative.test.ts).
 * Output: <out>/<set dir>/<locale>/<panel>_<set>.jpg and <out>/product_page/<locale>/<header>.png
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Browser, chromium } from "playwright";
import { flattenAlpha, info, jpegSize } from "../../scripts/png.mjs";
import { RAW } from "./capture";
import {
  FIT_SCRIPT,
  familyOf,
  GRID,
  headerDevices,
  headerSheetHtml,
  MEASURE_SCRIPT,
  sheetHtml,
} from "./print";
import {
  type CaptureId,
  HEADERS,
  type HeaderSpec,
  headerFile,
  type Locale,
  PANELS,
  SETS,
  type SetId,
  SHOTS,
  shotFile,
} from "./spec";

const WORK = fileURLToPath(new URL("../out/creative/work/", import.meta.url));

export const rawPath = (cap: CaptureId, locale: Locale, shot: string, full = false) =>
  `${RAW}${cap}/${locale}/${shot}${full ? "-full" : ""}.png`;

export const darkShot = (id: string) => !!SHOTS.find((s) => s.id === id)?.dark;

/** One set and locale: its eight panels side by side on one sheet. */
export const stripHtml = (setId: SetId, locale: Locale) =>
  sheetHtml(setId, locale, (shot) => rawPath(SETS[setId].capture, locale, shot));

/** The product page header for one locale. */
export const headerHtml = (h: HeaderSpec, locale: Locale) =>
  headerSheetHtml(h, locale, (cap, shot) => rawPath(cap, locale, shot));

/** what the page measured for one panel (px, relative to the panel) */
export interface PanelMeasure {
  id: string;
  /** the headline's size after fitting, and its lines */
  size: number;
  lines: number;
  head: { x: number; y: number; w: number; h: number };
  deck: { x: number; y: number; w: number; h: number };
  overflow: boolean;
  /** sample points of the words that a device, the slip or a tag lies on */
  covered: number;
  tags: Array<{ x: number; y: number; w: number; h: number }>;
}
export interface Manifest {
  sets: Record<string, { width: number; height: number; panels: PanelMeasure[] }>;
  headers: Record<
    string,
    {
      width: number;
      height: number;
      safe: HeaderSpec["safe"];
      boxes: Array<{ x: number; y: number; w: number; h: number }>;
    }
  >;
}
export const MANIFEST = "store-creative.json";

/** the least a headline may be after fitting (a fraction of the panel's shorter side): it must read in search results */
export const MIN_HEAD = { portrait: 0.085, page: 0.07, wide: 0.06 } as const;

/** What is wrong with a measured panel; nothing when it is fit to print. */
export function panelProblems(m: PanelMeasure, W: number, H: number): string[] {
  const fam = familyOf(W, H);
  const out: string[] = [];
  const edge = GRID[fam].margin * W * 0.6;
  if (m.overflow) out.push("a word is wider than the headline's box");
  for (const [name, r] of [
    ["headline", m.head],
    ["deck", m.deck],
  ] as const)
    if (r.x < edge || r.y < edge || r.x + r.w > W - edge || r.y + r.h > H - edge)
      out.push(`the ${name} runs to the panel's edge`);
  if (m.covered) out.push(`a device or a tag lies on the words (${m.covered} points)`);
  if (m.size < MIN_HEAD[fam] * Math.min(W, H))
    out.push(`the headline is set at ${m.size}px, too small to read in search results`);
  if (m.head.y + m.head.h > m.deck.y + 2) out.push("the headline runs into the deck");
  for (const t of m.tags)
    if (t.x < 0 || t.y < 0 || t.x + t.w > W || t.y + t.h > H)
      out.push("a call-out's tag is cut by the panel's edge");
  return out;
}

const arg = (k: string) =>
  process.argv
    .find((a) => a.startsWith(`--${k}=`))
    ?.split("=")[1]
    ?.split(",");

async function launch(): Promise<Browser> {
  const exe = process.env.CHROMIUM ?? "/opt/pw-browsers/chromium";
  return chromium.launch({
    ...(exe ? { executablePath: exe } : {}),
    args: ["--no-sandbox", "--allow-file-access-from-files", "--font-render-hinting=none"],
  });
}

function readManifest(out: string): Manifest {
  const f = join(out, MANIFEST);
  if (existsSync(f))
    try {
      return JSON.parse(readFileSync(f, "utf8")) as Manifest;
    } catch {}
  return { sets: {}, headers: {} };
}

/** the captures a header needs */
const headerNeeds = (h: HeaderSpec) =>
  headerDevices(h).map((d) => [d.capture, d.shot] as [CaptureId, string]);

/** Draws every panel of the given sets and the header images into `out`. Returns the files written. */
export async function compose(o: {
  out: string;
  sets: SetId[];
  locales: Locale[];
  headers?: boolean;
  quality?: number;
}): Promise<string[]> {
  const written: string[] = [];
  mkdirSync(WORK, { recursive: true });
  mkdirSync(o.out, { recursive: true });
  const manifest = readManifest(o.out);
  const browser = await launch();
  try {
    for (const setId of o.sets) {
      const set = SETS[setId];
      const { width: W, height: H } = set.out;
      const tab = await browser.newPage({ viewport: { width: W, height: H } });
      for (const locale of o.locales) {
        const missing = [...new Set(PANELS.map((p) => p.shot))].filter(
          (s) => !existsSync(rawPath(set.capture, locale, s)),
        );
        if (missing.length) {
          console.warn(`  ${setId} ${locale}: no capture for ${missing.join(", ")} (run capture first)`);
          continue;
        }
        const html = `${WORK}${setId}-${locale}.html`;
        writeFileSync(html, stripHtml(setId, locale));
        await tab.goto(pathToFileURL(html).href, { waitUntil: "load" });
        await tab.evaluate(() => document.fonts.ready);
        await tab.evaluate(FIT_SCRIPT);
        // a call-out whose tag would be cut by its panel (the screen moved under it) is left out, leader and all
        const dropped = await tab.evaluate(() => {
          let n = 0;
          for (const panel of document.querySelectorAll(".panel")) {
            const pr = panel.getBoundingClientRect();
            for (const tag of panel.querySelectorAll(".tag")) {
              const r = tag.getBoundingClientRect();
              if (r.left >= pr.left && r.top >= pr.top && r.right <= pr.right && r.bottom <= pr.bottom)
                continue;
              const lead = tag.previousElementSibling;
              if (lead?.classList.contains("lead")) lead.remove();
              tag.remove();
              n++;
            }
          }
          return n;
        });
        if (dropped)
          console.log(`  ${setId} ${locale}: ${dropped} call-out(s) left out (no room in the panel)`);
        const panels: PanelMeasure[] = [];
        for (let i = 0; i < PANELS.length; i++) {
          await tab.evaluate(
            (k) => document.getElementById("strip")!.style.setProperty("--panel", String(k)),
            i,
          );
          const all = (await tab.evaluate(MEASURE_SCRIPT)) as PanelMeasure[];
          const m = all[i]!;
          const bad = panelProblems(m, W, H);
          if (bad.length) {
            // DRAFT=1: draw it anyway, to look at what is wrong
            if (!process.env.DRAFT) throw new Error(`${setId} ${locale} ${m.id}: ${bad.join("; ")}`);
            console.warn(`  ${setId} ${locale} ${m.id}: ${bad.join("; ")}`);
          }
          panels.push(m);
          const jpg = await tab.screenshot({ type: "jpeg", quality: o.quality ?? 92 });
          const got = jpegSize(jpg);
          if (got.width !== W || got.height !== H || got.components !== 3)
            throw new Error(`${setId} ${PANELS[i]!.id}: ${got.width}×${got.height}×${got.components}`);
          const target = join(o.out, shotFile(setId, locale, PANELS[i]!.id));
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, jpg);
          written.push(target);
        }
        manifest.sets[`${setId}/${locale}`] = { width: W, height: H, panels };
        if (!process.env.KEEP_WORK) rmSync(html, { force: true });
        console.log(`composed ${setId} ${locale}: ${PANELS.length} panels`);
      }
      await tab.close();
    }
    if (o.headers !== false) {
      for (const h of HEADERS) {
        const tab = await browser.newPage({ viewport: { width: h.width, height: h.height } });
        for (const locale of o.locales) {
          const missing = headerNeeds(h).filter(([c, s]) => !existsSync(rawPath(c, locale, s)));
          if (missing.length) {
            console.warn(`  ${h.id} ${locale}: no capture for ${missing.map((m) => m.join("/")).join(", ")}`);
            continue;
          }
          const html = `${WORK}${h.id}-${locale}.html`;
          writeFileSync(html, headerHtml(h, locale));
          await tab.goto(pathToFileURL(html).href, { waitUntil: "load" });
          await tab.evaluate(() => document.fonts.ready);
          await tab.evaluate(FIT_SCRIPT);
          // the lockup, every line of the words and the small line: all inside Apple's art safe area, none clipped
          const boxes = await tab.evaluate(() =>
            [...document.querySelectorAll(".safe > svg, .safe .ln, .safe > p")].map((el) => {
              const r = el.getBoundingClientRect();
              const w = Math.max(r.width, (el as HTMLElement).scrollWidth || 0);
              return {
                x: Math.round(r.left + r.width / 2 - w / 2),
                y: Math.round(r.top),
                w: Math.round(w),
                h: Math.round(r.height),
              };
            }),
          );
          const sa = h.safe;
          const outside = boxes.filter(
            (b) => b.x < sa.x || b.x + b.w > sa.x + sa.width || b.y < sa.y || b.y + b.h > sa.y + sa.height,
          );
          if (outside.length || boxes.length < 4)
            throw new Error(`${h.id} ${locale}: outside the safe area: ${JSON.stringify(outside)}`);
          // and nothing drawn lies on them
          const covered = await tab.evaluate(
            (bs) =>
              bs.filter((b) =>
                [0.02, 0.5, 0.98].some((f) =>
                  document
                    .elementsFromPoint(b.x + b.w * f, b.y + b.h / 2)
                    .some((e) => e.closest(".dev,svg.art")),
                ),
              ).length,
            boxes,
          );
          if (covered) throw new Error(`${h.id} ${locale}: a device or the record lies on the words`);
          // Apple takes no alpha channel: the page is opaque, so dropping it changes no pixel
          const png = flattenAlpha(await tab.screenshot({ type: "png" }), [0, 0, 0]);
          const meta = info(png);
          if (meta.alpha) throw new Error(`${h.id}: alpha channel left`);
          if (meta.width !== h.width || meta.height !== h.height)
            throw new Error(`${h.id}: ${meta.width}×${meta.height}`);
          const target = join(o.out, headerFile(h, locale));
          mkdirSync(dirname(target), { recursive: true });
          writeFileSync(target, png);
          written.push(target);
          manifest.headers[`${h.id}/${locale}`] = { width: h.width, height: h.height, safe: h.safe, boxes };
          if (!process.env.KEEP_WORK) rmSync(html, { force: true });
          console.log(`composed ${h.id} ${locale}`);
        }
        await tab.close();
      }
    }
  } finally {
    await browser.close();
    if (!process.env.KEEP_WORK) rmSync(WORK, { recursive: true, force: true });
  }
  const sorted: Manifest = {
    sets: Object.fromEntries(Object.entries(manifest.sets).sort(([a], [b]) => a.localeCompare(b))),
    headers: Object.fromEntries(Object.entries(manifest.headers).sort(([a], [b]) => a.localeCompare(b))),
  };
  writeFileSync(join(o.out, MANIFEST), `${JSON.stringify(sorted, null, 2)}\n`);
  return written;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  compose({
    out: arg("out")?.[0] ?? fileURLToPath(new URL("../../fastlane/", import.meta.url)),
    // --sets=none: the header images only
    sets: ((arg("sets") as SetId[] | undefined) ?? (Object.keys(SETS) as SetId[])).filter((s) => s in SETS),
    locales: (arg("locales") as Locale[] | undefined) ?? ["en-US", "tr"],
    headers: !process.argv.includes("--no-headers"),
  }).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
