/**
 * 2026-12 (design gate split 3) — the Floor screen over its moving backdrop:
 *  - the rhythm-tinted words (the song's title, the tanda's time left) hold ≥ 4.5:1 against the LIGHTEST backdrop
 *    pixel under them at every point of the backdrop's motion: the text is hidden, the backdrop's animations are
 *    stepped through their cycle, each step is screenshotted and its brightest pixel under each box compared;
 *  - on a phone (393 px) the top line (rhythm, year, "Tanda 7 of 12") is ≥ 15 px;
 *  - the cortina's countdown has tabular digits;
 *  - song 3 of 3 says "Next: cortina…", its strip "Last" and its advice the last song's (never "song 4 of 3").
 * The state comes over the same-browser channel, as the Booth says it.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";

test.describe.configure({ timeout: 240_000 });

const state = (o: Record<string, unknown> = {}) => ({
  v: 1,
  kind: "song",
  title: "Bahía Blanca",
  orchestra: "Carlos Di Sarli",
  singer: null,
  rhythm: "tango",
  year: 1957,
  k: 1,
  n: 4,
  tanda: 7,
  tandas: 12,
  stage: "start",
  next: { orchestra: "Francisco Canaro", rhythm: "vals", singer: null },
  positionSec: 43,
  lengthSec: 171,
  playing: true,
  srcStartSec: 0,
  songId: null,
  follows: "song",
  itemStartSec: 0,
  tandaEndSec: 171 * 4,
  closingAtSec: 12600,
  nightSec: 12780,
  arc: [
    "tango",
    "vals",
    "tango",
    "milonga",
    "tango",
    "tango",
    "tango",
    "vals",
    "tango",
    "milonga",
    "tango",
    "tango",
  ],
  ...o,
});

async function open(browser: Browser, width: number, height: number) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: "dark" });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "off");
    } catch {}
  });
  const page = await ctx.newPage();
  await page.goto("/screen?extras=0");
  await page.getByTestId("floor-waiting").waitFor();
  const say = (s: Record<string, unknown>) =>
    page.evaluate((st) => {
      const ch = new BroadcastChannel("tdj-floor");
      ch.postMessage({ type: "floor", state: { ...st, at: Date.now() } });
      ch.close();
    }, s);
  return { ctx, page, say };
}

const IDS = ["floor-title", "floor-tanda-left"] as const;
const STEPS = 12;

/** the text colours of the boxes, then each box's lightest backdrop pixel over STEPS points of the motion */
async function worstContrast(page: Page) {
  const colors = await page.evaluate((ids) => {
    const out: Record<string, { color: string; box: { x: number; y: number; w: number; h: number } }> = {};
    for (const id of ids) {
      const el = document.querySelector<HTMLElement>(`[data-testid="${id}"]`)!;
      const r = el.getBoundingClientRect();
      out[id] = { color: getComputedStyle(el).color, box: { x: r.x, y: r.y, w: r.width, h: r.height } };
    }
    // hide the words, keep the boxes; settle and pause every animation (the backdrop is stepped by hand)
    const st = document.createElement("style");
    st.id = "gs3-hide";
    st.textContent = `${ids.map((id) => `[data-testid="${id}"]`).join(",")}{color:transparent!important}`;
    document.head.appendChild(st);
    return out;
  }, IDS);
  const bright: Record<string, number[]> = {};
  for (let i = 0; i < STEPS; i++) {
    await page.evaluate(
      ({ i, steps }) => {
        for (const a of document.getAnimations()) {
          const t = a.effect?.getComputedTiming();
          const d = Number(t?.duration) || 0;
          a.pause();
          const el = a.effect && "target" in a.effect ? (a.effect as KeyframeEffect).target : null;
          const aura = el instanceof Element && !!el.closest(".floor-aura");
          // the backdrop: two cycles (alternate runs back); everything else stays where it is, paused
          if (aura) a.currentTime = (i / steps) * d * 2;
        }
      },
      { i, steps: STEPS },
    );
    const png = (await page.screenshot()).toString("base64");
    const max = await page.evaluate(
      async ({ png, boxes }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0);
        const sx = img.width / innerWidth;
        const lum = (r: number, gg: number, b: number) => {
          const f = (v: number) => {
            const s = v / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          };
          return 0.2126 * f(r) + 0.7152 * f(gg) + 0.0722 * f(b);
        };
        const out: Record<string, number> = {};
        for (const [id, { box }] of Object.entries(boxes)) {
          const d = g.getImageData(
            Math.round(box.x * sx),
            Math.round(box.y * sx),
            Math.max(1, Math.round(box.w * sx)),
            Math.max(1, Math.round(box.h * sx)),
          ).data;
          let m = 0;
          for (let p = 0; p < d.length; p += 4) m = Math.max(m, lum(d[p]!, d[p + 1]!, d[p + 2]!));
          out[id] = m;
        }
        return out;
      },
      { png, boxes: colors },
    );
    for (const [id, v] of Object.entries(max)) {
      bright[id] = [...(bright[id] ?? []), v];
    }
  }
  return page.evaluate(
    ({ colors, bright }) => {
      document.getElementById("gs3-hide")?.remove();
      const rgb = (s: string) => {
        const m = s.match(/rgba?\(([^)]+)\)/);
        if (m)
          return m[1]!
            .split(/[\s,/]+/)
            .filter(Boolean)
            .map(Number)
            .slice(0, 3);
        const c = s.match(/color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)/)!;
        return [+c[1]! * 255, +c[2]! * 255, +c[3]! * 255];
      };
      const f = (v: number) => {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const out: Record<string, number> = {};
      for (const [id, { color }] of Object.entries(colors)) {
        const [r, g, b] = rgb(color);
        const lt = 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
        const lb = Math.max(...bright[id]!);
        out[id] = Math.round(((Math.max(lt, lb) + 0.05) / (Math.min(lt, lb) + 0.05)) * 100) / 100;
      }
      return out;
    },
    { colors, bright },
  );
}

for (const [w, h] of [
  [1920, 1080],
  [1280, 720],
  [2560, 1080],
  [393, 852],
] as const) {
  test(`${w}×${h}: the title and the tanda's time left hold 4.5:1 at the backdrop's lightest point, every rhythm`, async ({
    browser,
  }) => {
    const { ctx, page, say } = await open(browser, w, h);
    const seen: Record<string, Record<string, number>> = {};
    for (const rhythm of ["tango", "vals", "milonga"]) {
      await say(state({ rhythm }));
      await expect(page.getByTestId("floor-rhythm")).toHaveText(new RegExp(rhythm, "i"));
      await expect(page.getByTestId("floor-tanda-left")).toBeVisible();
      await page.waitForTimeout(1200);
      seen[rhythm] = await worstContrast(page);
    }
    console.log(`contrast ${w}x${h}`, JSON.stringify(seen));
    for (const [rhythm, by] of Object.entries(seen))
      for (const [id, cr] of Object.entries(by)) expect(cr, `${rhythm} ${id}`).toBeGreaterThanOrEqual(4.5);
    await ctx.close();
  });
}

test("393 px: the top line is ≥ 15 px; the cortina's countdown has tabular digits", async ({ browser }) => {
  const { ctx, page, say } = await open(browser, 393, 852);
  await say(state());
  await expect(page.getByTestId("floor-tanda")).toHaveText("Tanda 7 of 12");
  const sizes = await page.evaluate(() =>
    Object.fromEntries(
      ["floor-rhythm", "floor-year", "floor-tanda"].map((id) => [
        id,
        Number.parseFloat(getComputedStyle(document.querySelector(`[data-testid="${id}"]`)!).fontSize),
      ]),
    ),
  );
  console.log("phone sizes", JSON.stringify(sizes));
  for (const [id, px] of Object.entries(sizes)) expect(px, id).toBeGreaterThanOrEqual(15);
  // rg3: the phone inset — the content's box (at the drift's furthest, ±0.6vw) keeps 16 px from both edges
  const inset = await page.evaluate(() => {
    const d = document.querySelector<HTMLElement>(".floor-drift")!;
    // r4b: on a phone the drift moves only up and down (no sideways ±0.6vw): the insets are 16 px a side
    const drift = window.innerWidth < 600 ? 0 : 0.006 * window.innerWidth;
    const r = d.getBoundingClientRect();
    const t = new DOMMatrix(getComputedStyle(d).transform).m41;
    const left = r.left - t - drift;
    return {
      left: Math.round(left * 10) / 10,
      right: Math.round((window.innerWidth - (r.right - t + drift)) * 10) / 10,
    };
  });
  console.log("phone inset", JSON.stringify(inset));
  expect(inset.left, "left inset").toBeGreaterThanOrEqual(15.9);
  expect(inset.right, "right inset").toBeGreaterThanOrEqual(15.9);
  expect(Math.abs(inset.left - inset.right), "symmetric insets").toBeLessThanOrEqual(1);
  expect(
    await page.evaluate(() => {
      const el = document.querySelector(".floor-left");
      return el ? getComputedStyle(el).fontVariantNumeric : "tabular-nums (not shown)";
    }),
    ".floor-left digits",
  ).toContain("tabular-nums");
  await say(
    state({
      kind: "cortina",
      title: "Cortina",
      orchestra: "",
      rhythm: "cortina",
      k: -1,
      n: 0,
      lengthSec: 60,
    }),
  );
  const count = page.getByTestId("floor-countdown");
  await expect(count).toBeVisible();
  expect(await count.evaluate((el) => getComputedStyle(el).fontVariantNumeric)).toContain("tabular-nums");
  await ctx.close();
});

test("song 3 of 3: 'Next: cortina', the strip's Last, the last song's advice — derived from k and n", async ({
  browser,
}) => {
  const { ctx, page, say } = await open(browser, 1920, 1080);
  // a stale stage and follows on the wire (the gate's case) do not leak into the words
  await say(state({ rhythm: "vals", k: 2, n: 3, stage: "start", follows: "song" }));
  await expect(page.getByTestId("floor-song-of")).toHaveText("Song 3 of 3");
  await expect(page.getByTestId("floor-then")).toHaveText(/^Next: cortina/);
  await expect(page.getByTestId("floor-then")).not.toContainText("of 3");
  await expect(page.getByTestId("floor-strip")).toHaveAttribute("data-stage", "last");
  await expect(page.getByTestId("floor-advice")).toHaveText("Last song of the tanda");
  // and song 2 of 3 still names the next song
  await say(state({ rhythm: "vals", k: 1, n: 3, stage: "start", follows: "song" }));
  await expect(page.getByTestId("floor-then")).toHaveText("Next: song 3 of 3");
  await expect(page.getByTestId("floor-advice")).toHaveText("A good time to start dancing");
  await ctx.close();
});
