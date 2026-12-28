/**
 * 2026-12 — the iPhone shell (app/redesign-phone.css, Nav.tsx, MiniPlayer.tsx, PageHeader.tsx), at 393 and 320 px:
 *  - the mini player is a glass capsule 8 px above the tab capsule (cover, title, play / pause, next, close; every
 *    target 44 px); a tap on its title opens the rest (Previous, the badge, the seek bar) and a second tap folds it;
 *    the controls are the ones they were (pause pauses, close closes);
 *  - scrolling down, the tab bar becomes one round tab and (from 360 px) the capsule comes down beside it; scrolling
 *    up, both return; nothing ever scrolls sideways;
 *  - the large title gives way to the small centred one in the bar;
 *  - under Reduce Motion and Battery saver nothing of the shell travels (the probe of e2e/motion-calm.spec.ts, on a
 *    phone, with the capsule folded, open and beside the tab).
 */
import { type Browser, expect, type Page, test } from "@playwright/test";

const BASE = process.env.TDJ_URL ?? "http://localhost:3000";

function wav(sec = 30): Buffer {
  const rate = 8000;
  const n = rate * sec;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++)
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 0.2 * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
const WAV = wav();

async function open(
  browser: Browser,
  width: number,
  opts: { reducedMotion?: "reduce"; saver?: boolean; colorScheme?: "light" | "dark" } = {},
) {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width, height: width < 360 ? 568 : 852 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: opts.reducedMotion ?? "no-preference",
    colorScheme: opts.colorScheme ?? "light",
  });
  if (opts.saver)
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem("tdj-power", "on");
      } catch {}
    });
  const page = await ctx.newPage();
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "audio/wav",
      body: WAV,
      headers: { "access-control-allow-origin": "*" },
    }),
  );
  await page.route(/\/api\/resolve$/, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        candidates: [
          {
            provider: "deezer",
            id: "dz-1",
            title: "x",
            artist: "",
            previewUrl: "https://preview.test/clip.wav",
            confidence: 0.9,
          },
        ],
        suggestions: {},
      }),
    }),
  );
  await page.route(/\/api\/spotify\/me/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"hosted":false,"user":null}' }),
  );
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 150_000 });
  await page.waitForTimeout(600);
  return { ctx, page };
}

async function play(page: Page) {
  const row = page.locator("#tanda-1 li[data-song]").first().getByTestId("row-play");
  await row.scrollIntoViewIfNeeded();
  await row.click();
  await expect(page.getByTestId("mini-player")).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(page.getByTestId("tab-bar")).not.toHaveAttribute("data-min", "true");
  await page.waitForTimeout(700);
}

const shell = (page: Page) =>
  page.evaluate(() => {
    const box = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return {
        x: r.left,
        y: r.top,
        r: r.right,
        b: r.bottom,
        w: r.width,
        h: r.height,
        seen: cs.visibility !== "hidden" && cs.display !== "none" && r.width > 0 && r.height > 0,
      };
    };
    const mini = '[data-testid="mini-player"]';
    return {
      vw: innerWidth,
      sideways: document.documentElement.scrollWidth - innerWidth,
      tab: box('[data-testid="tab-bar"]'),
      mini: box(mini),
      radius: parseFloat(getComputedStyle(document.querySelector(mini)!).borderTopLeftRadius),
      cover: box(`${mini} [data-testid="mini-cover"]`),
      more: box(`${mini} [data-testid="mini-more"]`),
      toggle: box(`${mini} [data-testid="mini-toggle"]`),
      next: box(`${mini} [data-testid="mini-next"]`),
      prev: box(`${mini} [data-testid="mini-prev"]`),
      close: box(`${mini} .mini-close`),
      seek: box(`${mini} [data-testid="mini-seek"]`),
      badge: box(`${mini} [data-testid="player-badge"]`),
      grip: box(`${mini} [data-testid="player-grip"]`),
    };
  });

type Found = { what: string; el: string; prop: string; sec: number };
/** e2e/motion-calm.spec.ts's probe: every transition and running animation that moves or resizes something */
const moving = (page: Page) =>
  page.evaluate(() => {
    const limit = 0.011;
    const FADES = new Set([
      "opacity",
      "color",
      "background",
      "background-color",
      "border-color",
      "outline-color",
      "fill",
      "stroke",
      "box-shadow",
      "visibility",
      "filter",
      "backgroundColor",
      "borderColor",
      "boxShadow",
      "offset",
      "easing",
      "composite",
      "computedOffset",
    ]);
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""}.${String(
        (el as HTMLElement).className?.toString?.() ?? "",
      )
        .split(/\s+/)
        .slice(0, 3)
        .join(".")}`;
    const secs = (v: string) =>
      v.split(",").map((s) => Number.parseFloat(s) * (s.trim().endsWith("ms") ? 0.001 : 1));
    const out: Found[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.transitionDuration === "0s" || cs.transitionProperty === "none") continue;
      const props = cs.transitionProperty.split(",").map((p) => p.trim());
      const durs = secs(cs.transitionDuration);
      props.forEach((prop, i) => {
        const sec = durs[i % durs.length] ?? 0;
        if (sec > limit && !FADES.has(prop)) out.push({ what: "transition", el: name(el), prop, sec });
      });
    }
    for (const a of document.getAnimations()) {
      const fx = a.effect as KeyframeEffect | null;
      const el = fx?.target;
      if (!fx || !el || a.playState !== "running") continue;
      const sec = Number(fx.getComputedTiming().duration) / 1000;
      if (!(sec > limit)) continue;
      if (el.closest(".animate-spin, .confirm-ring")) continue;
      const keys = [...new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)))].filter(
        (k) => !FADES.has(k),
      );
      if (keys.length) out.push({ what: "animation", el: name(el), prop: keys.join("+"), sec });
    }
    return out;
  });

for (const width of [393, 320])
  test(`${width} px: the mini player is a capsule above the tab bar; it opens, folds, pauses and closes`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, width);
    await play(page);
    const mini = page.getByTestId("mini-player");
    await expect(mini).toHaveAttribute("data-capsule", "true");
    let s = await shell(page);
    expect(s.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
    // its own capsule, 8 px above the tab capsule, inset 16 px, inside the window
    expect(Math.abs(s.tab!.y - s.mini!.b - 8)).toBeLessThanOrEqual(1);
    expect(s.mini!.x).toBeGreaterThanOrEqual(16);
    expect(s.mini!.r).toBeLessThanOrEqual(s.vw - 16);
    expect(s.mini!.h).toBeLessThanOrEqual(60);
    expect(s.radius).toBeGreaterThanOrEqual(s.mini!.h / 2 - 1);
    // folded: cover, title, play / pause, next, close — each a 44 px target, none over another; the rest waits
    const row = [s.cover!, s.more!, s.toggle!, s.next!, s.close!];
    for (const b of row) {
      expect(b.seen).toBe(true);
      expect(b.h).toBeGreaterThanOrEqual(44);
    }
    for (const b of [s.cover!, s.toggle!, s.next!, s.close!]) expect(b.w).toBeGreaterThanOrEqual(44);
    for (let i = 1; i < row.length; i++) expect(row[i]!.x).toBeGreaterThanOrEqual(row[i - 1]!.r - 0.5);
    expect(row[row.length - 1]!.r).toBeLessThanOrEqual(s.mini!.r);
    expect(s.prev?.seen ?? false).toBe(false);
    expect(s.seek!.seen).toBe(false);
    expect(s.badge!.seen).toBe(false);
    // the grabber's target stays clear of the title under it
    expect(s.grip!.b).toBeLessThanOrEqual(s.more!.y + 0.5);
    expect(s.grip!.h).toBeGreaterThanOrEqual(44);

    // open: Previous, the badge and the seek bar are there, inside the card, the card inside the window
    await page.getByTestId("mini-more").click();
    await expect(mini).toHaveAttribute("data-open", "true");
    await expect(page.getByTestId("mini-more")).toHaveAttribute("aria-expanded", "true");
    await page.waitForTimeout(700);
    s = await shell(page);
    for (const b of [s.prev!, s.toggle!, s.next!, s.seek!, s.close!]) {
      expect(b.seen).toBe(true);
      expect(b.h).toBeGreaterThanOrEqual(44);
      expect(b.x).toBeGreaterThanOrEqual(s.mini!.x - 0.5);
      expect(b.r).toBeLessThanOrEqual(s.mini!.r + 0.5);
      expect(b.b).toBeLessThanOrEqual(s.mini!.b + 0.5);
    }
    expect(s.badge!.seen).toBe(true);
    expect(s.prev!.r).toBeLessThanOrEqual(s.toggle!.x + 0.5);
    expect(s.toggle!.r).toBeLessThanOrEqual(s.next!.x + 0.5);
    expect(Math.abs(s.tab!.y - s.mini!.b - 8)).toBeLessThanOrEqual(1);
    expect(s.mini!.y).toBeGreaterThan(0);
    expect(s.sideways).toBeLessThanOrEqual(0);
    // the controls are the ones they were: pause pauses, play plays
    const toggle = page.getByTestId("mini-toggle");
    await expect(toggle).toHaveAttribute("data-playing", "true");
    await toggle.click();
    await expect(toggle).not.toHaveAttribute("data-playing", "true");
    await expect(toggle).toHaveAccessibleName("Play");
    await toggle.click();
    await expect(toggle).toHaveAttribute("data-playing", "true");
    // fold, then close
    await page.getByTestId("mini-more").click();
    await expect(mini).not.toHaveAttribute("data-open", "true");
    await page.waitForTimeout(600);
    expect((await shell(page)).mini!.h).toBeLessThanOrEqual(60);
    await page.getByRole("button", { name: "Close player" }).click();
    await expect(mini).toBeHidden();
    await ctx.close();
  });

for (const width of [393, 320])
  test(`${width} px: scrolling down the tab bar is one tab${width >= 360 ? " with the capsule beside it" : ""}; scrolling up both return; the title collapses`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(browser, width);
    await play(page);
    const tab = page.getByTestId("tab-bar");
    const full = (await shell(page)).tab!;
    // (2026-12: the Search circle sits beside the tab bar on every tab; the two together span the width)
    const search = (await page.locator(".tab-search").boundingBox())!;
    expect(full.w + 8 + search.width).toBeGreaterThan(width - 40);
    expect(search.x).toBeGreaterThan(full.x + full.w);
    await expect(page.getByTestId("collapsed-bar")).not.toHaveAttribute("data-collapsed", "true");
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(200);
    await page.mouse.wheel(0, 500);
    await expect(tab).toHaveAttribute("data-min", "true");
    await page.waitForTimeout(800);
    const s = await shell(page);
    // one round tab at the leading edge, still a 44 px target
    expect(Math.abs(s.tab!.w - s.tab!.h)).toBeLessThanOrEqual(1);
    expect(s.tab!.x).toBe(full.x);
    const one = await tab
      .locator(".tab-item:not([data-gone])")
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.width, r.height]));
    expect(one.length).toBe(1);
    expect(one[0]![0]).toBeGreaterThanOrEqual(44);
    expect(one[0]![1]).toBeGreaterThanOrEqual(44);
    if (width >= 360) {
      // the capsule beside it, on its row, 8 px clear
      expect(Math.abs(s.mini!.x - s.tab!.r - 8)).toBeLessThanOrEqual(1);
      expect(s.mini!.y).toBeGreaterThanOrEqual(s.tab!.y - 1);
      expect(s.mini!.b).toBeLessThanOrEqual(s.tab!.b + 1);
    } else expect(Math.abs(s.tab!.y - s.mini!.b - 8)).toBeLessThanOrEqual(1);
    expect(s.mini!.r).toBeLessThanOrEqual(s.vw - 16);
    expect(s.sideways).toBeLessThanOrEqual(0);
    // the small centred title is in the bar
    const bar = page.getByTestId("collapsed-bar");
    await expect(bar).toHaveAttribute("data-collapsed", "true");
    const title = (await bar.getByTestId("bar-title").boundingBox())!;
    expect(Math.abs(title.x + title.width / 2 - width / 2)).toBeLessThanOrEqual(width >= 360 ? 2 : 40);
    // back up: the whole bar, the capsule above it
    await page.mouse.wheel(0, -300);
    await expect(tab).not.toHaveAttribute("data-min", "true");
    await page.waitForTimeout(800);
    const back = await shell(page);
    expect(Math.abs(back.tab!.w - full.w)).toBeLessThanOrEqual(1);
    expect(Math.abs(back.tab!.y - back.mini!.b - 8)).toBeLessThanOrEqual(1);
    await ctx.close();
  });

for (const mode of ["reduced motion", "battery saver"] as const)
  test(`${mode}: nothing of the phone shell travels (capsule folded, open, beside the tab)`, async ({
    browser,
  }) => {
    test.setTimeout(240_000);
    const { ctx, page } = await open(
      browser,
      393,
      mode === "reduced motion" ? { reducedMotion: "reduce" } : { saver: true },
    );
    if (mode === "battery saver") await expect(page.locator("html")).toHaveClass(/power-saver/);
    await play(page);
    expect(await moving(page), `${mode}: folded`).toEqual([]);
    await page.getByTestId("mini-more").click();
    expect(await moving(page), `${mode}: opening`).toEqual([]);
    // it is open at once: the card has its whole height in the same frame
    expect((await shell(page)).seek!.seen).toBe(true);
    await page.getByTestId("mini-toggle").click();
    expect(await moving(page), `${mode}: paused`).toEqual([]);
    await page.getByTestId("mini-more").click();
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(150);
    await page.mouse.wheel(0, 500);
    await page.waitForTimeout(150);
    expect(await moving(page), `${mode}: scrolled`).toEqual([]);
    await page.locator('[data-testid="tab-bar"] a[href="/library"]').dispatchEvent("click");
    await expect(page).toHaveURL(/\/library/);
    expect(await moving(page), `${mode}: the next tab`).toEqual([]);
    await ctx.close();
  });

test("with motion allowed the same probe finds the shell's motion (so the calm check looks at something)", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { ctx, page } = await open(browser, 393);
  await play(page);
  const found = await moving(page);
  expect(found.some((f) => f.el.includes("tab-bar") && f.prop === "right")).toBe(true);
  expect(found.some((f) => f.el.includes("mini-player") && f.prop === "grid-template-rows")).toBe(true);
  await ctx.close();
});
