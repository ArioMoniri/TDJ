/**
 * 2026-12 — the calm modes of the motion system (app/motion.css, lib/motion.ts): under Reduce Motion, and while
 * Battery saver is on, nothing travels on the main surfaces. Checked on Compose (with a set), the Export sheet, a
 * row's menu, Library, Database, Settings, the Booth and Now playing:
 *  - no element has a transition longer than 0.01 s on a property that moves or resizes it (transform, position,
 *    size, margins…) — a colour or opacity cross-fade is the only thing a calm mode may keep;
 *  - no running animation longer than 0.01 s moves anything, except the indicators that are information: a busy
 *    spinner and the hold-to-confirm ring;
 *  - Now playing opens and closes at once (no rise, no travelling cover, no wait before it leaves).
 * And with neither mode on, the same probe does find the motion (the sheet travels, Now playing rises), so the check
 * cannot pass by looking at nothing.
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const BASE = process.env.TDJ_URL ?? "http://localhost:3000";

/** longer than this is motion (seconds) */
const LIMIT = 0.011;

type Found = { what: string; el: string; prop: string; sec: number };

/** every transition and running animation on the page that moves or resizes something for longer than LIMIT */
const probe = (page: Page) =>
  page.evaluate((limit) => {
    const FADES = new Set([
      "opacity",
      "color",
      "background",
      "background-color",
      "border-color",
      "border-top-color",
      "border-right-color",
      "border-bottom-color",
      "border-left-color",
      "outline-color",
      "fill",
      "stroke",
      "box-shadow",
      "text-decoration-color",
      "visibility",
      "filter",
      "backdropFilter",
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
    const out: { what: string; el: string; prop: string; sec: number }[] = [];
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
      const t = fx.getComputedTiming();
      const sec = Number(t.duration) / 1000;
      if (!(sec > limit)) continue;
      // information, not decoration: a busy spinner, the hold-to-confirm ring
      if (el.closest(".animate-spin, .confirm-ring, .booth-fadebtn-run")) continue;
      const moving = [...new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)))].filter(
        (k) => !FADES.has(k),
      );
      if (moving.length) out.push({ what: "animation", el: name(el), prop: moving.join("+"), sec });
    }
    return out;
  }, LIMIT);

const calm = async (page: Page, where: string) => {
  const found: Found[] = await probe(page);
  expect(found, `${where}: ${JSON.stringify(found.slice(0, 8))}`).toEqual([]);
};

/** the main surfaces, one after the other; `check` runs on each, at once and again once settled */
async function tour(page: Page, check: (where: string) => Promise<void>) {
  const both = async (where: string) => {
    await check(`${where} (at once)`);
    await page.waitForTimeout(450);
    await check(`${where} (settled)`);
  };
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("article[id^=tanda-]").first()).toBeVisible();
  await both("Compose");

  // a sheet
  await page
    .getByRole("button", { name: /Export/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await both("Export sheet");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // a menu (a song row's, on a secondary click)
  await page.locator("li[data-song]").nth(1).click({ button: "right" });
  await expect(page.getByTestId("song-menu")).toBeVisible();
  await both("menu");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("song-menu")).toHaveCount(0);

  for (const [path, name] of [
    ["/library", "Library"],
    ["/database", "Database"],
    ["/settings", "Settings"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await both(name);
  }
}

async function openBooth(page: Page) {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60_000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30_000 });
  const fresh = page
    .getByTestId("booth-resume")
    .getByRole("button", { name: /Start from the beginning|Baştan/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
}

const saverOn = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "on");
    } catch {}
  });

for (const mode of ["reduced motion", "battery saver"] as const) {
  test.describe(mode, () => {
    test.setTimeout(240_000);
    const context = async (browser: import("@playwright/test").Browser) => {
      const ctx = await browser.newContext({
        baseURL: BASE,
        viewport: { width: 1280, height: 900 },
        reducedMotion: mode === "reduced motion" ? "reduce" : "no-preference",
      });
      if (mode === "battery saver") await saverOn(ctx);
      return ctx;
    };

    test(`${mode}: nothing travels on Compose, a sheet, a menu, Library, Database or Settings`, async ({
      browser,
    }) => {
      const ctx = await context(browser);
      const page = await ctx.newPage();
      await tour(page, async (where) => {
        if (mode === "battery saver") await expect(page.locator("html")).toHaveClass(/power-saver/);
        await calm(page, where);
      });
      await ctx.close();
    });

    test(`${mode}: the Booth is still, Now playing opens and closes at once`, async ({ browser }) => {
      const ctx = await context(browser);
      const page = await ctx.newPage();
      await openBooth(page);
      if (mode === "battery saver") await expect(page.locator("html")).toHaveClass(/power-saver/);
      await calm(page, "Booth");
      await page.getByTestId("booth-now-full").click();
      const view = page.getByTestId("now-view");
      await expect(view).toBeVisible();
      // at once: opaque, in place, its cover where it belongs, in the very first frame
      const first = await view.evaluate((v) => {
        const cs = getComputedStyle(v);
        const cover = v.querySelector(".now-cover");
        return {
          opacity: cs.opacity,
          transform: cs.transform,
          top: v.getBoundingClientRect().top,
          coverMoves: cover ? cover.getAnimations().length : 0,
        };
      });
      expect(first.opacity).toBe("1");
      expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(first.transform);
      expect(first.top).toBe(0);
      expect(first.coverMoves).toBe(0);
      await calm(page, "Now playing");
      // closed: gone in the same frame (no exit to wait for)
      await page.getByTestId("now-view-close").click();
      expect(await page.evaluate(() => document.querySelectorAll('[data-testid="now-view"]').length)).toBe(0);
      await ctx.close();
    });
  });
}

test("with motion allowed: the tokens, and Now playing grows from the cover it was opened from", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 900 },
    reducedMotion: "no-preference",
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "off");
    } catch {}
  });
  const page = await ctx.newPage();
  await openBooth(page);
  await expect(page.locator("html")).not.toHaveClass(/power-saver/);
  // the tokens: one small set
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    // (milliseconds, however the build wrote them: "150ms", ".15s")
    return ["--dur-xs", "--dur-s", "--dur-m", "--dur-l"].map((k) => {
      const v = cs.getPropertyValue(k).trim();
      return Math.round(Number.parseFloat(v) * (v.endsWith("ms") ? 1 : 1000));
    });
  });
  expect(tokens).toEqual([150, 250, 350, 500]);

  // Now playing rises (transform + opacity only) and its cover travels from the Booth card's cover
  const src = (await page.getByTestId("booth-now-art").locator(":scope > *").first().boundingBox())!;
  // (the travel is stretched for the probe, so a busy machine cannot miss it; the token's value is checked above)
  await page.evaluate(() => document.documentElement.style.setProperty("--dur-m", "8000ms"));
  await page.getByTestId("booth-now-full").click();
  const view = page.getByTestId("now-view");
  await expect(view).toBeVisible();
  const seen = await view.evaluate((v) => {
    const kinds = (el: Element) =>
      el
        .getAnimations()
        .flatMap((a) => (a.effect as KeyframeEffect).getKeyframes().flatMap((k) => Object.keys(k)))
        .filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k));
    const cover = v.querySelector(".now-cover")!;
    // the first frame of both (the view's rise and the cover's travel are one movement)
    const both = [...v.getAnimations(), ...cover.getAnimations()];
    for (const a of both) {
      a.pause();
      a.currentTime = 0;
    }
    const r = cover.getBoundingClientRect();
    const rise = v.getBoundingClientRect().top;
    const moved = { view: [...new Set(kinds(v))].sort(), cover: [...new Set(kinds(cover))].sort() };
    // then straight to the last frame of both: in place
    for (const a of both) a.finish();
    return {
      ...moved,
      at: { x: r.left, y: r.top, w: r.width },
      rise,
    };
  });
  expect(seen.view).toEqual(["opacity", "transform"]);
  expect(seen.cover).toEqual(["transform", "transformOrigin"]);
  // it starts on the source cover, at its size, while the view starts a little below its place
  expect(seen.rise).toBeGreaterThan(8);
  expect(Math.abs(seen.at.x - src.x)).toBeLessThan(2);
  expect(Math.abs(seen.at.y - src.y)).toBeLessThan(2);
  expect(Math.abs(seen.at.w - src.width)).toBeLessThan(2);
  // settled: in place, nothing left running, no transform left behind (fixed descendants keep the viewport)
  await expect
    .poll(() =>
      view.evaluate(
        (v) =>
          v.getAnimations({ subtree: false }).length +
          (v.querySelector(".now-cover")?.getAnimations().length ?? 0),
      ),
    )
    .toBe(0);
  expect(await view.evaluate((v) => getComputedStyle(v).transform)).toBe("none");
  // the way out: it stays for its exit, takes no taps meanwhile, then leaves (watched from inside the page: the exit
  // is 250 ms, shorter than a busy machine's round trip)
  await page.evaluate(() => {
    document.documentElement.style.removeProperty("--dur-m");
    const v = document.querySelector<HTMLElement>('[data-testid="now-view"]')!;
    const w = window as unknown as { __leaving?: unknown };
    new MutationObserver(() => {
      if (v.dataset.closing && !w.__leaving)
        w.__leaving = {
          inert: v.inert,
          events: getComputedStyle(v).pointerEvents,
          exit: getComputedStyle(v).animationName,
        };
    }).observe(v, { attributes: true });
  });
  await page.getByTestId("now-view-close").click();
  await expect(view).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => (window as unknown as { __leaving?: unknown }).__leaving)).toEqual({
    inert: true,
    events: "none",
    exit: "now-view-out",
  });
  await ctx.close();
});
