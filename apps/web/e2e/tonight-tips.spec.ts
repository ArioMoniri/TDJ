/**
 * 2026-12 (the owner, the Mac app): 1 "that tonight should also be crud able from list": the sidebar's Tonight header
 * has a Recent night's "•••" (and right-click) — Open, Rename…, Duplicate, Save to History, Export…, Clear… (asked
 * once, with an Undo); 2 "hover guide appearing out of frame": every help tag (Tip, a `title`, the Booth's hints) stays
 * whole inside the viewport, 8 px in, at 1440 and 1024 px, for the leftmost, rightmost and bottom controls.
 */
import { expect, type Page, test } from "@playwright/test";

test.describe.configure({ timeout: 180_000 });
const SHOTS = process.env.SIDEBAR_SHOTS;

async function tonight(page: Page) {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.getByTestId("sidebar-tonight-head")).toBeVisible({ timeout: 60_000 });
  // the featured night has replaced the form and the page has settled (a host measured before moves under the mouse)
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(500);
}

test("Tonight: the menu's actions, Clear asked once with an Undo", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await tonight(page);
  const head = page.getByTestId("sidebar-tonight-head");
  await head.hover();
  const more = page.getByTestId("sidebar-tonight-more").getByRole("button");
  await expect(more).toBeVisible();
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/after-tonight-hover.png`,
      clip: { x: 0, y: 0, width: 420, height: 600 },
    });
  await more.click();
  for (const id of ["open", "rename", "duplicate", "save", "export", "clear"])
    await expect(page.getByTestId(`tonight-menu-${id}`)).toBeVisible();
  if (SHOTS)
    await page.screenshot({
      path: `${SHOTS}/after-tonight-menu.png`,
      clip: { x: 0, y: 0, width: 520, height: 700 },
    });
  await page.getByTestId("tonight-menu-duplicate").click();
  await expect(page.getByTestId("sidebar-recent-row").filter({ hasText: "(copy)" })).toHaveCount(1);
  // right-click opens the same menu
  await head.click({ button: "right" });
  await expect(page.getByTestId("tonight-menu-clear")).toBeVisible();
  await page.getByTestId("tonight-menu-clear").click();
  await expect(page.getByTestId("tonight-clear-ask")).toBeVisible();
  await page.getByTestId("tonight-clear-confirm").click();
  await expect(page.getByTestId("sidebar-tonight-head")).toHaveCount(0);
  await page.getByRole("button", { name: /Undo/ }).first().click();
  await expect(page.getByTestId("sidebar-tonight-head")).toBeVisible();
});

async function expectInside(page: Page, testId: string) {
  const tag = page.getByTestId(testId).first();
  await expect(tag).toBeVisible({ timeout: 3000 });
  await page.waitForTimeout(200);
  const b = (await tag.boundingBox())!;
  const vw = await page.evaluate(() => document.documentElement.clientWidth);
  const vh = await page.evaluate(() => window.innerHeight);
  expect(b.x).toBeGreaterThanOrEqual(7.5);
  expect(b.y).toBeGreaterThanOrEqual(7.5);
  expect(b.x + b.width).toBeLessThanOrEqual(vw - 7.5);
  expect(b.y + b.height).toBeLessThanOrEqual(vh - 7.5);
}

for (const width of [1440, 1024]) {
  test(`help tags stay whole inside the window at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await tonight(page);
    // every control that carries a tag: the leftmost, the rightmost, the bottom-most
    const groups = await page.evaluate(() => {
      const all = [...document.querySelectorAll<HTMLElement>("[aria-description], [title]")].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.bottom <= innerHeight && r.right <= innerWidth && r.top >= 0;
      });
      const pick = (f: (r: DOMRect) => number) =>
        [...all]
          .sort((x, y) => f(y.getBoundingClientRect()) - f(x.getBoundingClientRect()))
          .slice(0, 4)
          .map((e) => {
            const r = e.getBoundingClientRect();
            return {
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              kind: e.hasAttribute("title") ? "title-tip" : "tip",
            };
          });
      return [pick((r) => -r.left), pick((r) => r.right), pick((r) => r.bottom)];
    });
    // the leftmost, rightmost and bottom-most controls with a tag (the first of each whose tag shows: a text field
    // keeps its tag to hover, a control under an open panel none)
    for (const hosts of groups) {
      let shown = 0;
      for (const h of hosts) {
        await page.mouse.move(600, 400);
        await page.waitForTimeout(150);
        await page.mouse.move(h.x, h.y);
        const tag = page.getByTestId(h.kind).first();
        if (!(await tag.isVisible({ timeout: 0 }).catch(() => false))) await page.waitForTimeout(900);
        if (!(await tag.isVisible())) continue;
        await expectInside(page, h.kind);
        shown++;
        break;
      }
      expect(shown).toBe(1);
    }
    // the Tonight header's ✕, in the sidebar at the window's leading edge
    await page.mouse.move(600, 400);
    await page.waitForTimeout(300);
    await page.getByTestId("sidebar-tonight-head").hover();
    await page.getByTestId("sidebar-tonight-clear").hover();
    await expect(page.getByTestId("tip").filter({ hasText: "Clear Tonight" })).toBeVisible({ timeout: 3000 });
    await expectInside(page, "tip");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/after-tip-${width}.png` });
  });
}
