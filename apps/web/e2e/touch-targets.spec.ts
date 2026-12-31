/**
 * 2026-12 (the DJ walkthrough of 2026-12-05, items 34 and 19–26) — one sweep of every main page on a phone, an iPad
 * and a desktop:
 *   - every visible, enabled control gets a 44 × 44 px hit area (e2e/hit.ts measures the area a finger gets: the
 *     control, its transparent `::after`, its label), with one short allow-list: inline text links;
 *   - no line of text ends in a silent cut: a label that does not fit is a FitText, which slides to its end.
 * Import and Build by hand have their own specs; the Booth's Scrub pill and Compose's Adjust chips are measured by
 * theirs (booth-ui2, wave2-compose).
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";
import { cutText, type SmallTarget, smallTargets } from "./hit";
import { openAllFolds } from "./settingsFolds";

const dev = (name: string): BrowserContextOptions => {
  const { defaultBrowserType: _b, ...rest } = devices[name]!;
  return { ...rest, deviceScaleFactor: 1 };
};
const SIZES: Array<[string, BrowserContextOptions]> = [
  ["phone", dev("iPhone 15 Pro")],
  ["ipad", dev("iPad Pro 11")],
  ["desktop", { viewport: { width: 1440, height: 900 } }],
];

/** owned and measured elsewhere (see the header) */
const ELSEWHERE = ['[data-testid="booth-scrub-toggle"]', "button.chip"];

// (2026-12: nine categories; Appearance and Battery are part of General, Rooms of Connections)
const SETTINGS = ["general", "booth", "audio", "keyboard", "night", "library", "connections", "ai", "about"];

async function quiet(page: Page) {
  // the dev overlay is not the app
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  for (const p of ["spotify", "google", "dropbox"])
    await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (r) =>
    r.fulfill({ status: 404, body: "" }),
  );
}
const report = (list: SmallTarget[]) => list.map((s) => `${s.what} ${s.w}×${s.h}`);

/**
 * 2026-12 (the macOS pass, app/redesign-mac.css): with a mouse or trackpad (`hover: hover` and `pointer: fine`) the
 * sidebar and Settings' category list are the Mac's source lists: 30–36 px rows and a 30 px search capsule, never
 * under 28 px. Under a finger they are 44 px like everything else (the phone and iPad sizes here; the sidebar under
 * a coarse pointer in tr-text.spec.ts). Every other control keeps its 44 px on a desktop too.
 */
const MAC_LISTS = [
  ".side-aside .side-brand-link",
  ".side-aside .side-head-btn",
  ".side-aside .side-search-field input",
];

/** Sizes are read at rest: an entrance still running (a toast dropping in, a sheet rising) scales its controls. */
async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.race([
      Promise.all(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
          .map((a) => a.finished.catch(() => undefined)),
      ),
      new Promise((r) => setTimeout(r, 3000)),
    ]),
  );
}

async function check(page: Page, name: string, scope = "body") {
  await settle(page);
  const fine = await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches);
  const small = await smallTargets(page, { allow: fine ? [...ELSEWHERE, ...MAC_LISTS] : ELSEWHERE });
  expect.soft(report(small), `${name}: controls under 44 px`).toEqual([]);
  if (fine)
    expect
      .soft(
        report(await smallTargets(page, { allow: ELSEWHERE, min: 28 })),
        `${name}: controls under 28 px with a mouse`,
      )
      .toEqual([]);
  expect.soft(await cutText(page, scope), `${name}: text cut without sliding`).toEqual([]);
}

for (const [size, use] of SIZES)
  test.describe(`44 px and no silent cuts (${size})`, () => {
    test.use(use);

    test("Compose: the first launch and a finished night", async ({ page }) => {
      await quiet(page);
      await page.goto("/");
      await expect(page.locator("main")).toBeVisible();
      await page.waitForTimeout(800);
      await check(page, "compose form");
      await page.goto("/?featured=golden-double-peak");
      await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
      await page.waitForTimeout(800);
      await check(page, "compose night");
    });

    test("the Booth with a night loaded", async ({ page }) => {
      await quiet(page);
      await page.goto("/?featured=golden-double-peak");
      await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
      await page.getByTestId("play-the-night").first().click();
      await expect(page).toHaveURL(/\/booth/, { timeout: 60_000 });
      await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30_000 });
      await page.waitForTimeout(1500);
      await check(page, "booth");
      // the Mix sheet (its steppers) where the bar has the button
      const mix = page.getByTestId("booth-mix").first();
      if (await mix.isVisible().catch(() => false)) {
        await mix.click();
        await page.waitForTimeout(700);
        await check(page, "booth mix");
      }
    });

    for (const path of ["/history", "/library", "/database", "/rooms"])
      test(`${path}`, async ({ page }) => {
        await quiet(page);
        // a night in History and in the sidebar's recent nights
        await page.goto("/?featured=golden-double-peak");
        await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
        await page.goto(path);
        await expect(page.locator("main")).toBeVisible();
        await page.waitForTimeout(1500);
        await check(page, path);
      });

    test("Settings, every category", async ({ page }) => {
      test.setTimeout(240_000);
      await quiet(page);
      for (const s of SETTINGS) {
        await page.goto(`/settings?section=${s}`);
        await expect(page.getByTestId("settings")).toBeVisible();
        await page.waitForTimeout(700);
        // (2026-12: what the pane folds away is measured too)
        await openAllFolds(page);
        await check(page, `settings/${s}`);
      }
    });
  });

/**
 * DJ round 4 (R4a §5–6): Compose on a 393 px phone at 200 % text — the tanda card's text takes the card's width (it
 * was a 109 px column with "Os…" and a six-line Why), the score and the actions sit above it; and on an iPad the
 * per-track Swap buttons and the Cohesion chips are 44 px boxes themselves, not only their hit areas.
 */
test.describe("Compose at 200 % text and on an iPad (R4a)", () => {
  test.describe("phone 393 at 200 %", () => {
    test.use(dev("iPhone 15 Pro"));
    test("the tanda card stacks its score and actions above a full-width text", async ({ page }) => {
      await quiet(page);
      await page.goto("/?featured=golden-double-peak");
      await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
      await page.addStyleTag({ content: "html{font-size:200%!important}" });
      await page.waitForTimeout(800);
      const card = page.locator(".tanda-card").first();
      await card.scrollIntoViewIfNeeded();
      const m = await card.evaluate((el) => {
        const w = (s: string) => el.querySelector(s)?.getBoundingClientRect().width ?? 0;
        return {
          card: el.getBoundingClientRect().width,
          text: w(".tanda-head-text"),
          why: w('[data-testid="tanda-why"]'),
        };
      });
      expect(m.text, JSON.stringify(m)).toBeGreaterThan(0.75 * m.card);
      // the title wraps, never cut
      const cut = await card
        .locator(".tanda-head-text h3 .marquee")
        .first()
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(cut).toBeLessThanOrEqual(1);
      if (m.why) expect(m.why, JSON.stringify(m)).toBeGreaterThan(0.7 * m.card);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(sideways).toBeLessThanOrEqual(1);
      await card.locator(".tanda-head").screenshot({ path: test.info().outputPath("compose-phone-200.png") });
      test.info().annotations.push({ type: "widths", description: JSON.stringify(m) });
    });
  });
  test.describe("iPad", () => {
    test.use(dev("iPad Pro 11"));
    test("Swap and Cohesion are 44 px boxes", async ({ page }) => {
      await quiet(page);
      await page.goto("/?featured=golden-double-peak");
      await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
      await page.waitForTimeout(800);
      const sizes = await page.evaluate(() => {
        const box = (el: Element) => {
          const r = el.getBoundingClientRect();
          return [Math.round(r.width), Math.round(r.height)];
        };
        const swaps = [...document.querySelectorAll('button[aria-label^="Swap track"]')].slice(0, 6).map(box);
        const coh = [...document.querySelectorAll('button[aria-label^="Cohesion"]')].slice(0, 6).map(box);
        return { swaps, coh };
      });
      test.info().annotations.push({ type: "sizes", description: JSON.stringify(sizes) });
      for (const [w, h] of sizes.swaps) expect([w, h], JSON.stringify(sizes)).toEqual([44, 44]);
      for (const [, h] of sizes.coh) expect(h, JSON.stringify(sizes)).toBeGreaterThanOrEqual(44);
    });
  });
});
