/**
 * Store creative v5, "Edición" (store/creative, docs/store/ART_DIRECTION.md): the sizes and limits Apple sets, the
 * print job's rules (three bundled OFL faces, eight different compositions per format, devices drawn to their true
 * proportions with each capture exactly on its screen, the words kept clear of them), what a store picture may show,
 * all checked before anything is rendered; and the rendered files with what the page measured while drawing them
 * (`pnpm store:creative` writes both into fastlane/).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { GEOM as VIDEO_GEOM } from "../../video/src/edicion/geometry";
import { INK as VIDEO_INK } from "../../video/src/edicion/ink";
import { info, jpegSize } from "../scripts/png.mjs";
import { tangoBed, wav } from "../store/creative/audio";
import { HIDE_CSS, isCoverRequest, LYRICS_CSS } from "../store/creative/capture";
import {
  headerHtml,
  MANIFEST,
  type Manifest,
  MIN_HEAD,
  type PanelMeasure,
  panelProblems,
  rawPath,
  stripHtml,
} from "../store/creative/compose";
import { chapterFrames, previewDevice, previewLayout, previewProblems } from "../store/creative/preview";
import {
  deviceBox,
  FACE,
  FONT_FILES,
  familyOf,
  GEOM,
  GRID,
  headerDevices,
  INK,
  LAYOUTS,
  markHtml,
  place,
  screenPoint,
} from "../store/creative/print";
import { TAKES } from "../store/creative/record";
import { PLACE } from "../store/creative/showcase";
import {
  CAPTURE,
  HEADER_COPY,
  HEADERS,
  HYPE,
  headerFile,
  LOCALES,
  PANELS,
  PREVIEW_CHAPTER_MIN,
  PREVIEW_CHAPTERS,
  PREVIEW_FPS,
  PREVIEW_INTRO_FRAMES,
  PREVIEW_OUTRO_FRAMES,
  PREVIEW_SECONDS,
  PREVIEWS,
  plain,
  previewFile,
  SET_IDS,
  SETS,
  SHOTS,
  shotFile,
} from "../store/creative/spec";

const FASTLANE = new URL("../fastlane/", import.meta.url).pathname;

describe("store creative: Apple's sizes", () => {
  it("every set is an App Store Connect size, and its capture multiplies to the same aspect", () => {
    const want: Record<string, [number, number]> = {
      iphone69: [1320, 2868],
      iphone65: [1284, 2778],
      ipad13: [2064, 2752],
      ipad129: [2048, 2732],
      mac: [2880, 1800],
      mac2560: [2560, 1600],
      duoOuter: [1398, 2034],
      duoInner: [2853, 2007],
    };
    for (const id of SET_IDS) {
      expect([SETS[id].out.width, SETS[id].out.height], id).toEqual(want[id]);
      const c = CAPTURE[SETS[id].capture];
      // portrait sets have portrait captures, landscape sets landscape ones
      expect(c.width > c.height, id).toBe(SETS[id].out.width > SETS[id].out.height);
    }
    // the Duo captures are taken at 3x and multiply to Apple's sizes exactly
    expect([CAPTURE.duoOuter.width * 3, CAPTURE.duoOuter.height * 3]).toEqual([1398, 2034]);
    expect([CAPTURE.duoInner.width * 3, CAPTURE.duoInner.height * 3]).toEqual([2853, 2007]);
    expect([CAPTURE.phone.width * 3, CAPTURE.phone.height * 3]).toEqual([1320, 2868]);
    expect([CAPTURE.tablet.width * 2, CAPTURE.tablet.height * 2]).toEqual([2064, 2752]);
  });

  it("one slot holds at most ten images: fallback sizes are kept in their own folders", () => {
    const perDir = new Map<string, number>();
    for (const id of SET_IDS) perDir.set(SETS[id].dir, (perDir.get(SETS[id].dir) ?? 0) + PANELS.length);
    // screenshots/ holds three slots (6.9", 6.5", iPad 13"): eight each
    expect(PANELS.length).toBeLessThanOrEqual(10);
    expect(SETS.ipad129.dir).not.toBe(SETS.ipad13.dir);
    expect(SETS.mac2560.dir).not.toBe(SETS.mac.dir);
    // deliver does not know iPhone Duo yet: those go up by hand
    expect(SETS.duoOuter.deliver).toBe(false);
    expect(SETS.duoInner.dir).not.toMatch(/^screenshots(_mac)?$/);
  });

  it("header assets: Apple's sizes, the safe area inside the image", () => {
    expect(HEADERS.map((h) => [h.width, h.height])).toEqual([
      [3840, 1646],
      [5244, 2950],
    ]);
    for (const h of HEADERS) {
      expect(h.safe.x + h.safe.width).toBeLessThanOrEqual(h.width);
      expect(h.safe.y + h.safe.height).toBeLessThanOrEqual(h.height);
      // key elements centred: the safe area sits on the vertical centre line
      expect(Math.abs(h.safe.x + h.safe.width / 2 - h.width / 2)).toBeLessThanOrEqual(2);
    }
    expect(HEADERS.find((h) => h.width === 5244)!.format).toBe("png");
  });

  it("app previews: Apple's resolutions, 15–30 s, ≤ 30 fps, deliver's file names", () => {
    expect(PREVIEWS.map((p) => [p.id, p.width, p.height])).toEqual([
      ["iphone", 886, 1920],
      ["ipad", 1200, 1600],
      ["mac", 1920, 1080],
    ]);
    // a chapter runs as long as its take, between the least and its own most: both ends are inside Apple's 15–30 s
    const cards = (PREVIEW_INTRO_FRAMES + PREVIEW_OUTRO_FRAMES) / PREVIEW_FPS;
    const most = PREVIEW_CHAPTERS.reduce((n, c) => n + c.seconds, 0) + cards;
    const least = PREVIEW_CHAPTERS.length * PREVIEW_CHAPTER_MIN + cards;
    expect(least).toBeGreaterThanOrEqual(PREVIEW_SECONDS.min);
    expect(most).toBeLessThanOrEqual(PREVIEW_SECONDS.max);
    for (const c of PREVIEW_CHAPTERS) {
      expect(c.seconds, c.shot).toBeGreaterThanOrEqual(PREVIEW_CHAPTER_MIN);
      expect(chapterFrames(500, c.seconds)).toBe(PREVIEW_CHAPTER_MIN * PREVIEW_FPS);
      expect(chapterFrames(60_000, c.seconds)).toBe(Math.round(c.seconds * PREVIEW_FPS));
    }
    expect(PREVIEW_FPS).toBeLessThanOrEqual(30);
    expect(previewFile(PREVIEWS[0]!, "tr")).toBe("app_previews/tr/IPHONE_67_tdj.mp4");
    expect(previewFile(PREVIEWS[1]!, "en-US")).toBe("app_previews/en-US/IPAD_PRO_3GEN_129_tdj.mp4");
    expect(previewFile(PREVIEWS[2]!, "en-US")).toBe("app_previews_mac/en-US/DESKTOP_tdj.mp4");
    // Spaceship's preview_type_from_filename: the first type in its list the upper-cased name contains
    const ALL = [
      "IPHONE_40",
      "IPHONE_47",
      "IPHONE_55",
      "IPHONE_58",
      "IPHONE_61",
      "IPHONE_65",
      "IPHONE_67",
      "IPAD_97",
      "IPAD_105",
      "IPAD_PRO_129",
      "IPAD_PRO_3GEN_11",
      "IPAD_PRO_3GEN_129",
      "DESKTOP",
    ];
    for (const p of PREVIEWS)
      expect(ALL.find((t) => previewFile(p, "en-US").toUpperCase().includes(t))).toBe(p.deliverType);
  });

  it("the preview check catches what App Store Connect refuses", () => {
    const ok = {
      width: 886,
      height: 1920,
      fps: 30,
      duration: 23,
      vcodec: "h264",
      profile: "High",
      level: 40,
      bitrate: 11e6,
      acodec: "aac",
      channels: 2,
      sampleRate: 48000,
    };
    expect(previewProblems(ok, PREVIEWS[0]!)).toEqual([]);
    expect(previewProblems({ ...ok, duration: 31 }, PREVIEWS[0]!)).toHaveLength(1);
    expect(previewProblems({ ...ok, fps: 60 }, PREVIEWS[0]!)).toHaveLength(1);
    expect(previewProblems({ ...ok, level: 51 }, PREVIEWS[0]!)).toHaveLength(1);
    expect(previewProblems({ ...ok, acodec: null, channels: 0, sampleRate: 0 }, PREVIEWS[0]!)).toHaveLength(
      1,
    );
  });
});

describe("store creative: words", () => {
  const chars = (t: string) => [...plain(t).replace(/\n/g, " ")].length;
  it("eight panels: a short headline with its accent, a kicker and one sentence under it, no hype, no dashes", () => {
    expect(PANELS).toHaveLength(8);
    for (const p of PANELS)
      for (const l of LOCALES) {
        const h = p.headline[l];
        const at = `${p.id} ${l}`;
        expect(chars(h), at).toBeLessThanOrEqual(50);
        expect(chars(h), at).toBeGreaterThanOrEqual(8);
        // the accent ink: one run of words, never the whole headline
        expect(h.match(/\*[^*]+\*/g), at).toHaveLength(1);
        expect(chars(h.match(/\*([^*]+)\*/)![1]!), at).toBeLessThan(chars(h));
        expect(chars(p.kicker[l]), at).toBeLessThanOrEqual(24);
        expect(chars(p.deck[l]), at).toBeLessThanOrEqual(120);
        expect(p.deck[l], at).toMatch(/[.?!]$/);
        for (const t of [h, p.kicker[l], p.deck[l]]) {
          expect(plain(t), at).not.toMatch(HYPE);
          expect(t, at).not.toMatch(/[—–]/);
        }
      }
    // the locales are written, not copied
    for (const p of PANELS) expect(p.headline.tr).not.toBe(p.headline["en-US"]);
    for (const l of LOCALES) {
      expect(HEADER_COPY[l].match(/\*[^*]+\*/g)).toHaveLength(1);
      expect(HEADER_COPY[l].split("\n")).toHaveLength(2);
      for (const c of PREVIEW_CHAPTERS) {
        expect([...plain(c.words[l])].length, c.shot).toBeLessThanOrEqual(32);
        expect(plain(c.words[l])).not.toMatch(HYPE);
      }
    }
  });

  it("the first three panels sell the app alone: build the night, play it, hear the transitions", () => {
    expect(PANELS.slice(0, 3).map((p) => p.shot)).toEqual(["compose", "booth", "transition"]);
  });

  it("every panel and chapter names a shot the capture takes; call-outs name anchors the capture measures", () => {
    const shots = new Map(SHOTS.map((s) => [s.id, s]));
    for (const p of PANELS) expect(shots.has(p.shot), p.shot).toBe(true);
    for (const c of PREVIEW_CHAPTERS) expect(shots.has(c.shot), c.shot).toBe(true);
    for (const fam of ["portrait", "page", "wide"] as const)
      LAYOUTS[fam].forEach((L, i) => {
        for (const c of L.callouts ?? [])
          expect(shots.get(PANELS[i]!.shot)!.anchors, `${fam} ${i + 1} ${c.anchor}`).toHaveProperty(c.anchor);
      });
  });

  it("headline HTML is escaped, the starred words in the accent ink", () => {
    expect(markHtml("a *b*\n<img>")).toBe("a <em>b</em><br>&#60;img&#62;");
  });
});

describe("store creative: the print job", () => {
  const HERE = new URL("../store/creative/", import.meta.url).pathname;

  it("three faces, bundled, each with its OFL licence beside it; nothing fetched", () => {
    const fonts = readdirSync(join(HERE, "fonts"));
    for (const f of ["abril-fatface", "archivo", "chivo-mono"])
      for (const sub of ["latin-", "latin-ext-"])
        expect(
          fonts.some((n) => n.startsWith(`${f}-${sub}`) && n.endsWith(".woff2")),
          `${f} ${sub}`,
        ).toBe(true);
    for (const lic of ["OFL-AbrilFatface.txt", "OFL-Archivo.txt", "OFL-ChivoMono.txt"])
      expect(readFileSync(join(HERE, "fonts", lic), "utf8"), lic).toMatch(
        /SIL OPEN FONT LICENSE Version 1\.1/i,
      );
    expect(new Set(FONT_FILES.map((f) => f.family))).toEqual(
      new Set(["TDJ Fatface", "TDJ Archivo", "TDJ Mono"]),
    );
    // the stacks go into style="" and SVG attributes as they are
    for (const stack of Object.values(FACE)) expect(stack).not.toMatch(/["']/);
    const html = stripHtml("iphone69", "tr");
    expect(html).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).not.toContain("Fraunces");
  });

  it("two inks and one paper: the palette is the brand rose, ink and a warm paper", () => {
    expect(INK.paper.toUpperCase()).toBe("#E9DECA");
    expect(INK.ink.toUpperCase()).toBe("#0B0A10");
    expect(INK.rose.toUpperCase()).toBe("#C9426A");
  });

  it("devices are drawn to their true proportions: the screen has the capture's aspect, the radii are the device's", () => {
    for (const id of SET_IDS) {
      const set = SETS[id];
      const c = CAPTURE[set.capture];
      const g = GEOM[set.frame];
      expect(g.sw / g.sh, id).toBeCloseTo(c.width / c.height, 2);
      const box = deviceBox(set.frame);
      expect(box.screen.x + box.screen.w, id).toBeLessThanOrEqual(box.w);
      expect(box.screen.y + box.screen.h, id).toBeLessThanOrEqual(box.h);
    }
    // 6.9" iPhone: 440 × 956 pt, display corner radius 62 pt; 13" iPad: 1032 × 1376 pt, 18 pt
    expect([GEOM.phone.sw, GEOM.phone.sh, GEOM.phone.r]).toEqual([440, 956, 62]);
    expect([GEOM.tablet.sw, GEOM.tablet.sh, GEOM.tablet.r]).toEqual([1032, 1376, 18]);
    // the outer corner is concentric with the display's
    expect(GEOM.phone.r + GEOM.phone.bezel + GEOM.phone.band).toBe(76);
  });

  it("a point of the capture lands on the same point of the drawn screen, rotation included", () => {
    const p = place("phone", 1320, 2868, { cx: 0.5, top: 0.3, h: 0.6 });
    const c = screenPoint(p, 220, 478);
    expect(c.x).toBeCloseTo(p.cx, 6);
    expect(c.y).toBeCloseTo(p.cy, 6);
    const q = place("phone", 1320, 2868, { cx: 0.5, top: 0.3, h: 0.6, rot: 90 });
    const top = screenPoint(q, 220, 0);
    expect(top.x).toBeGreaterThan(q.cx);
    expect(top.y).toBeCloseTo(q.cy, 6);
  });

  it("every format has eight compositions and no two are the same; neighbours never share a ground and a device position", () => {
    for (const fam of ["portrait", "page", "wide"] as const) {
      const L = LAYOUTS[fam];
      expect(L, fam).toHaveLength(PANELS.length);
      const sig = L.map((l) => JSON.stringify([l.ground, l.split ?? 0, l.text, l.dev]));
      expect(new Set(sig).size, fam).toBe(L.length);
      for (let i = 1; i < L.length; i++) {
        const [a, b] = [L[i - 1]!, L[i]!];
        const same =
          a.ground === b.ground && !a.split && !b.split && a.dev.cx === b.dev.cx && a.dev.top === b.dev.top;
        expect(same, `${fam} ${i}|${i + 1}`).toBe(false);
      }
      // the swipe changes ground at least five times
      expect(
        L.filter((l, i) => i && (l.ground !== L[i - 1]!.ground || l.split)).length,
        fam,
      ).toBeGreaterThanOrEqual(5);
      // a restrained tilt: a printed page, not a carousel of effects
      for (const l of L) expect(Math.abs(l.dev.rot ?? 0), fam).toBeLessThanOrEqual(8);
      expect(GRID[fam].margin, fam).toBeGreaterThanOrEqual(0.04);
    }
    expect(familyOf(1320, 2868)).toBe("portrait");
    expect(familyOf(2064, 2752)).toBe("page");
    expect(familyOf(1398, 2034)).toBe("page");
    expect(familyOf(2880, 1800)).toBe("wide");
    expect(familyOf(2853, 2007)).toBe("wide");
  });

  it("each sheet: eight panels, each with its own capture exactly on the device's screen", () => {
    for (const id of SET_IDS) {
      const set = SETS[id];
      const html = stripHtml(id, "tr");
      expect(html.match(/<section class="panel"/g), id).toHaveLength(PANELS.length);
      for (const p of PANELS)
        expect(html, `${id} ${p.id}`).toContain(
          `<img src="${pathToFileURL(rawPath(set.capture, "tr", p.shot)).href}"`,
        );
      // the screen box has the capture's aspect: nothing cropped or stretched
      const c = CAPTURE[set.capture];
      const scr = [
        ...html.matchAll(
          /class="scr" style="left:[-\d.]+px;top:[-\d.]+px;width:([\d.]+)px;height:([\d.]+)px/g,
        ),
      ];
      expect(scr.length, id).toBeGreaterThanOrEqual(PANELS.length);
      for (const m of scr) expect(Number(m[1]) / Number(m[2]), id).toBeCloseTo(c.width / c.height, 2);
      // one headline per panel, fitted in the page; the product name on every panel
      expect(html.match(/<h1 /g), id).toHaveLength(PANELS.length);
      expect(html).toContain("T-DJ");
    }
  });

  it("the check that guards the words: clipped, covered, too small or colliding text fails the run", () => {
    const [W, H] = [1320, 2868];
    const ok: PanelMeasure = {
      id: "01_compose",
      size: 150,
      lines: 3,
      head: { x: 100, y: 300, w: 1000, h: 450 },
      deck: { x: 100, y: 800, w: 900, h: 120 },
      overflow: false,
      covered: 0,
      tags: [{ x: 200, y: 1500, w: 300, h: 80 }],
    };
    expect(panelProblems(ok, W, H)).toEqual([]);
    expect(panelProblems({ ...ok, overflow: true }, W, H)).toHaveLength(1);
    expect(panelProblems({ ...ok, covered: 2 }, W, H)).toHaveLength(1);
    expect(panelProblems({ ...ok, size: Math.floor(MIN_HEAD.portrait * W) - 1 }, W, H)).toHaveLength(1);
    expect(panelProblems({ ...ok, head: { ...ok.head, w: 1300 } }, W, H)).toHaveLength(1);
    expect(panelProblems({ ...ok, deck: { ...ok.deck, y: 700 } }, W, H)).toHaveLength(1);
    expect(panelProblems({ ...ok, tags: [{ x: 1200, y: 10, w: 300, h: 80 }] }, W, H)).toHaveLength(1);
  });

  it("the header keeps the lockup and the words in Apple's safe area, every device outside it", () => {
    for (const h of HEADERS) {
      const html = headerHtml(h, "tr");
      expect(html).toContain(
        `left:${h.safe.x}px;top:${h.safe.y}px;width:${h.safe.width}px;height:${h.safe.height}px`,
      );
      // the lockup reads T-DJ, hyphen included
      expect(html).toContain('id="hyphen"');
      const devs = headerDevices(h);
      expect(devs.map((d) => d.frame).sort()).toEqual(["laptop", "phone", "tablet"]);
      for (const d of devs) {
        const p = place(d.frame, h.width, h.height, d.d);
        // the rotated box's horizontal reach
        const a = (Math.abs(p.rot) * Math.PI) / 180;
        const half = (p.w * Math.cos(a) + p.h * Math.sin(a)) / 2;
        const [l, r] = [p.cx - half, p.cx + half];
        // a corner may enter the safe area; the middle of it, where the words are, stays free (the run itself
        // checks that no device lies on a word, and the manifest test below reads what it measured)
        const [fl, fr] = [h.safe.x + h.safe.width * 0.2, h.safe.x + h.safe.width * 0.8];
        expect(r < fl || l > fr, `${h.id}: ${d.frame} at ${Math.round(l)}–${Math.round(r)}`).toBe(true);
      }
    }
  });
});

describe("store creative: app previews", () => {
  it("app previews: the device whole under the words, its screen readable", () => {
    for (const spec of PREVIEWS) {
      const L = previewLayout(spec);
      expect(L.outer.y, spec.id).toBeGreaterThan(spec.id === "mac" ? 0 : L.text.y + L.text.h);
      expect(L.outer.y + L.outer.h, spec.id).toBeLessThanOrEqual(spec.height);
      expect(L.outer.x, spec.id).toBeGreaterThanOrEqual(0);
      expect(L.outer.x + L.outer.w, spec.id).toBeLessThanOrEqual(spec.width);
      // beside the words on the Mac's wide page, under them on the others
      if (spec.id === "mac") expect(L.outer.x, spec.id).toBeGreaterThan(L.text.x + L.text.w);
      expect(L.screen.w / spec.width, spec.id).toBeGreaterThan(spec.id === "mac" ? 0.5 : 0.6);
    }
  });

  it("app previews are the app in use: every chapter has a take, filmed on the device of its screenshots", () => {
    const takes = new Set(TAKES.map((t) => t.id));
    for (const c of PREVIEW_CHAPTERS) expect(takes.has(c.shot), c.shot).toBe(true);
    for (const t of TAKES) expect(!!t.dark, t.id).toBe(!!SHOTS.find((s) => s.id === t.id)?.dark);
    expect(previewDevice("phone")).toEqual({ frame: "phone", sw: 440, sh: 956, status: 62 });
    expect(previewDevice("mac").frame).toBe("laptop");
  });

  it("the videos print with the store creative's inks and draw its devices", () => {
    for (const k of Object.keys(INK) as Array<keyof typeof INK>)
      if (k in VIDEO_INK) expect(VIDEO_INK[k as keyof typeof VIDEO_INK], k).toBe(INK[k]);
    for (const f of ["phone", "tablet", "laptop"] as const) expect(GEOM[f], f).toMatchObject(VIDEO_GEOM[f]);
  });

  it("the bed is an original synth: stereo, the right length, never clipping", () => {
    const b = tangoBed(2, 8000);
    expect(b.l.length).toBe(16000);
    let peak = 0;
    for (let i = 0; i < b.l.length; i++) peak = Math.max(peak, Math.abs(b.l[i]!), Math.abs(b.r[i]!));
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThanOrEqual(1);
    const w = wav(b, 8000);
    expect(w.readUInt16LE(22)).toBe(2);
    expect(w.readUInt32LE(24)).toBe(8000);
  });
});

describe("store creative: the rendered files (when there)", () => {
  const present = (rel: string) => existsSync(join(FASTLANE, rel));
  const manifest: Manifest | null = present(MANIFEST)
    ? (JSON.parse(readFileSync(join(FASTLANE, MANIFEST), "utf8")) as Manifest)
    : null;
  // a v5 run is told by what it alone writes
  const v5 = (id: string, l: string) => !!manifest?.sets[`${id}/${l}`];

  it("screenshots: exact size, opaque JPEG (no alpha channel)", () => {
    for (const id of SET_IDS)
      for (const l of LOCALES)
        for (const p of PANELS) {
          const rel = shotFile(id, l, p.id);
          if (!present(rel)) continue;
          const got = jpegSize(readFileSync(join(FASTLANE, rel)));
          expect({ width: got.width, height: got.height }, rel).toEqual(SETS[id].out);
          expect(got.components, rel).toBe(3);
        }
  });

  it("every panel of a set is a different picture", () => {
    for (const id of SET_IDS)
      for (const l of LOCALES) {
        const files = PANELS.map((p) => shotFile(id, l, p.id)).filter(present);
        const hashes = files.map((f) =>
          createHash("sha1")
            .update(readFileSync(join(FASTLANE, f)))
            .digest("hex"),
        );
        expect(new Set(hashes).size, `${id} ${l}`).toBe(files.length);
      }
  });

  it("what the page measured: every headline and deck inside its panel, clear of the devices, large enough to read", () => {
    if (!manifest) return;
    for (const id of SET_IDS)
      for (const l of LOCALES) {
        if (!v5(id, l)) continue;
        const m = manifest.sets[`${id}/${l}`]!;
        expect([m.width, m.height], `${id} ${l}`).toEqual([SETS[id].out.width, SETS[id].out.height]);
        expect(
          m.panels.map((p) => p.id),
          `${id} ${l}`,
        ).toEqual(PANELS.map((p) => p.id));
        for (const p of m.panels) {
          expect(panelProblems(p, m.width, m.height), `${id} ${l} ${p.id}`).toEqual([]);
          expect(p.lines, `${id} ${l} ${p.id}`).toBeLessThanOrEqual(5);
        }
      }
  });

  it("no image in a deliver folder that this pipeline does not make (a stale set would go up beside the new one)", () => {
    if (!manifest) return;
    const made = new Set<string>();
    for (const id of SET_IDS)
      for (const l of LOCALES) for (const p of PANELS) made.add(shotFile(id, l, p.id));
    for (const dir of new Set(SET_IDS.map((s) => SETS[s].dir)))
      for (const l of LOCALES) {
        const d = join(FASTLANE, dir, l);
        if (!existsSync(d)) continue;
        for (const f of readdirSync(d)) expect(made.has(`${dir}/${l}/${f}`), `${dir}/${l}/${f}`).toBe(true);
      }
  });

  it("header images: exact size, no alpha, the lockup and every line of the words inside Apple's safe area", () => {
    for (const h of HEADERS)
      for (const l of LOCALES) {
        const rel = headerFile(h, l);
        if (!present(rel)) continue;
        const buf = readFileSync(join(FASTLANE, rel));
        expect(info(buf), rel).toMatchObject({ width: h.width, height: h.height, alpha: false });
        const m = manifest?.headers[`${h.id}/${l}`];
        if (!m) continue;
        // the lockup, two lines, the small line
        expect(m.boxes.length, rel).toBeGreaterThanOrEqual(4);
        for (const b of m.boxes) {
          expect(b.x, rel).toBeGreaterThanOrEqual(h.safe.x);
          expect(b.x + b.w, rel).toBeLessThanOrEqual(h.safe.x + h.safe.width);
          expect(b.y, rel).toBeGreaterThanOrEqual(h.safe.y);
          expect(b.y + b.h, rel).toBeLessThanOrEqual(h.safe.y + h.safe.height);
        }
      }
  });
});

describe("store creative: what a store picture shows", () => {
  it("the README hero at rest keeps the app readable at 840 px (the screen ≥ 3/4 of the frame's width)", () => {
    expect(PLACE.heroRest.w).toBeGreaterThanOrEqual(0.75);
    expect(PLACE.heroWide.w).toBeLessThan(PLACE.heroRest.w);
  });

  it("no full lyrics in a store picture: lyrics blocks are blurred, the Floor keeps two lines", () => {
    expect(LYRICS_CSS).toMatch(/\[data-testid=song-lyrics-text\][^{]*\{filter:blur\(\d+px\)/);
    expect(LYRICS_CSS).toContain(".floor-lyrics p:nth-of-type(n+3){display:none");
  });

  it("no passing tips or toasts (the Rehearsal opening note), no labels' cover art", () => {
    for (const sel of ["[data-testid=toast]", "[data-testid=booth-opening-note]", "[role=tooltip]"])
      expect(HIDE_CSS).toContain(sel);
    expect(HIDE_CSS).toMatch(/\{display:none!important\}$/);
    // covers from the catalogue's hosts fail, so every tile shows the app's own generated art
    expect(isCoverRequest("https://cdn-images.dzcdn.net/images/cover/x/250x250.jpg", "image")).toBe(true);
    expect(isCoverRequest("https://i.scdn.co/image/ab67616d", "image")).toBe(true);
    expect(isCoverRequest("https://open.spotify.com/oembed?url=x", "fetch")).toBe(true);
    expect(isCoverRequest("http://127.0.0.1:3986/_next/static/media/logo.png", "image")).toBe(false);
    expect(isCoverRequest("http://127.0.0.1:9/preview/1.wav", "media")).toBe(false);
  });

  it("the Floor panel captures the Floor screen itself, not Now playing", () => {
    const floor = SHOTS.find((s) => s.id === "floor")!;
    const steps = JSON.stringify(floor.steps);
    expect(steps).toContain("floor-screen");
    // the Floor mode's button in Now playing (the Booth's floor feedback shares the test id)
    expect(steps).toContain('[data-testid=\\"now-view\\"] button[data-testid=\\"now-floor\\"]');
    expect(floor.steps!.find((s) => "waitFor" in s && s.waitFor.includes("floor-screen"))).not.toHaveProperty(
      "optional",
    );
  });
});
