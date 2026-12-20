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
  ".side-aside a.side-row",
  ".side-aside .side-brand-link",
  ".side-aside .side-hide",
  ".side-aside .side-head-btn",
  ".side-aside .side-search-field input",
  ".settings-nav .settings-nav-row",
  ".settings-search .search-field input",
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
