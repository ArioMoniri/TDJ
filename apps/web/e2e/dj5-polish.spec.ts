/**
 * DJ round 5 — the smaller findings: the Featured night's score note (5), the sidebar's ••• on iPad touch and a
 * Regenerate as a History version (7), the sync code's fixed prefix and Join (8), the phone in Turkish with the
 * Controls panel open, the iPad Tracks panel's meta and the 404 page in Turkish (9), Moments in an iPad's More (R6)
 * and Tres Esquinas' one length (R4). Screenshots go to $BOOTH_SHOTS.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.BOOTH_SHOTS;
const IPAD_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const dev = (name: string, extra: Partial<BrowserContextOptions> = {}): BrowserContextOptions => {
  const { defaultBrowserType: _b, ...rest } = devices[name]!;
  return { ...rest, deviceScaleFactor: 2, ...extra };
};
const IPAD = dev("iPad Pro 11 landscape", { viewport: { width: 1180, height: 820 }, userAgent: IPAD_SAFARI });
const PHONE = dev("iPhone 15 Pro");

async function quiet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
}
async function booth(page: Page) {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
}

test.describe("iPad touch", () => {
  test.use(IPAD);
  test("5 + 9: the featured night's score says why; the Tracks panel's meta is whole", async ({ page }) => {
    test.setTimeout(180_000);
    await quiet(page);
    await page.goto("/?featured=golden-double-peak");
    await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
    await expect(page.getByTestId("score-note")).toContainText(
      "A hand-picked example night: scored by T-DJ's composing rules",
    );
    await page.locator("article[id^=tanda-]").first().locator("h3, [data-testid^=tanda-head]").first().tap();
    const rows = page.getByTestId("inspector-row");
    if (await rows.count()) {
      await expect(rows.first()).toBeVisible();
      const cut = await rows.evaluateAll((els) =>
        els
          .flatMap((e) => [...e.querySelectorAll<HTMLElement>(".marquee.text-footnote")])
          .filter((m) => m.offsetParent !== null && m.scrollWidth > m.clientWidth + 1)
          .map((m) => m.innerText),
      );
      expect(cut).toEqual([]);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/p05-featured-score.png` });
  });

  test("7: the Recent row's ••• shows and opens on touch; Regenerate is a version of the night", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await quiet(page);
    await page.goto("/");
    await page
      .getByRole("button", { name: /Compose the night/ })
      .first()
      .tap();
    await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
    await page.waitForTimeout(1500);
    const rows = page.getByTestId("sidebar-recent-row");
    await expect(rows).toHaveCount(1, { timeout: 20000 });
    const regen = page.locator('[data-testid="toolbar-regenerate"], [data-testid="bar-regenerate"]').first();
    await regen.tap();
    await expect(page.getByText(/Composing|Regenerat/).first())
      .toBeVisible({ timeout: 5000 })
      .catch(() => {});
    await page.waitForTimeout(2500);
    await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
    // one night, two versions
    await expect(rows).toHaveCount(1);
    const versions = () =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((ok, ko) => {
          const r = indexedDB.open("keyval-store");
          r.onsuccess = () => ok(r.result);
          r.onerror = () => ko(r.error);
        });
        const all = await new Promise<unknown[]>((ok) => {
          const tx = db.transaction("keyval").objectStore("keyval").getAll();
          tx.onsuccess = () => ok(tx.result);
        });
        const snaps = all.filter(
          (x): x is { versions?: unknown[]; playlist: unknown } =>
            !!x && typeof x === "object" && !Array.isArray(x) && "playlist" in x,
        );
        if (snaps.length !== 1) return -snaps.length;
        return snaps[0]!.versions?.length ?? 0;
      });
    await expect.poll(versions, { timeout: 90000 }).toBeGreaterThanOrEqual(1);
    // the ••• is drawn on touch (no hover there) and opens the night's menu
    const more = rows.first().getByRole("button", { name: /: actions$/ });
    const box = await more.boundingBox();
    expect(box && box.width >= 20 && box.height >= 20).toBe(true);
    await more.tap();
    await expect(page.getByRole("menuitem", { name: /Rename/ })).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/p07-recent-menu.png` });
  });

  test("R6: Moments is in More on an iPad; R4: Tres Esquinas has one length in the row and its sheet", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await quiet(page);
    await booth(page);
    await page.getByTestId("booth-more").tap();
    const item = page.getByRole("menuitem", { name: "Moments" });
    await expect(item).toBeVisible();
    await item.tap();
    await expect(page.getByTestId("booth-moments-sheet")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("booth-moments-sheet")).toHaveCount(0);
    const rows = page.locator(".booth-row", { hasText: "Tres Esquinas" });
    const n = await rows.count();
    for (let k = 0; k < n; k++) {
      const row = rows.nth(k);
      await row.scrollIntoViewIfNeeded();
      const len = (await row.getByTestId("booth-row-len").innerText()).trim();
      await row.getByTestId("booth-row-open").tap();
      const sheet = page.getByTestId("booth-play-sheet");
      await expect(sheet).toBeVisible();
      await expect(sheet.locator("p.text-subhead").first()).toContainText(len);
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }
  });
});

test.describe("phone in Turkish", () => {
  test.use({ ...PHONE, locale: "tr-TR" });
  test("9: the open Controls panel stays under the Now title; the start point's label is whole; 404 in Turkish", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await quiet(page);
    await booth(page);
    await page.waitForTimeout(1000);
    await page.getByTestId("booth-more").tap();
    await page.getByRole("menuitem", { name: "Kontroller" }).tap();
    const panel = page.getByTestId("booth-controls");
    await expect(panel).toBeVisible();
    await page.waitForTimeout(600);
    const r = await page.evaluate(() => {
      const t = document.querySelector('[data-testid="booth-now-title"]')!.getBoundingClientRect();
      const c = document.querySelector('[data-testid="booth-controls"]')!.getBoundingClientRect();
      const sp = document.querySelector<HTMLElement>('[data-testid="ctl-start-point"]');
      const cut = sp
        ? [...sp.querySelectorAll<HTMLElement>(".marquee, .marquee-inner")].some(
            (e) => e.scrollWidth > e.clientWidth + 1,
          )
        : false;
      return { titleBottom: t.bottom, panelTop: c.top, cut };
    });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/p09-phone-tr-controls.png` });
    expect(r.panelTop).toBeGreaterThanOrEqual(r.titleBottom);
    expect(r.cut).toBe(false);
    await page.goto("/no-such-page");
    await expect(page.getByRole("heading", { name: "Sayfa bulunamadı" })).toBeVisible({ timeout: 20000 });
    await expect(page.getByText("This page could not be found")).toHaveCount(0);
  });
});

test.describe("iPad (sync)", () => {
  test.use(IPAD);
  test("8: the sync code's prefix is fixed text and Join waits for a valid code", async ({ page }) => {
    await quiet(page);
    await page.goto("/settings#settings-sync");
    const input = page.getByTestId("sync-join-input");
    await expect(input).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(800);
    await expect(page.getByTestId("sync-join-prefix")).toHaveText("tango-");
    await input.pressSequentially("k7m2");
    await expect(input).toHaveValue("k7m2");
    await expect(page.getByTestId("sync-join")).toBeDisabled();
    await expect(page.getByTestId("sync-join-hint")).toContainText("24");
  });
});
