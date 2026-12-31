/**
 * 2026-12 (r4b) — a phone (393 pt) at 200 % text, the Booth: the large title is never cut to "Bo…", the Now card's
 * title and artist grow with the text and wrap (never a fixed size under growing pills), and the floor-reaction
 * buttons are never under the bottom bar (scrolled to, each stays wholly above the transport).
 * Previews, Spotify and LRCLIB are mocked: no live network.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";

test.describe.configure({ timeout: 240_000 });
const SHOTS = process.env.TEXT200_SHOTS;
const shot = async (page: Page, n: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` });
};
const { defaultBrowserType: _b, ...phone } = devices["iPhone 15 Pro"]!;
const use: BrowserContextOptions = { ...phone, deviceScaleFactor: 1 };

async function openBooth(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important} html{font-size:200%!important}";
      document.head.append(s);
    });
  });
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("https://lrclib.net/**", (r) => r.fulfill({ status: 404, body: "" }));
  for (const p of ["spotify", "google", "dropbox"])
    await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 150000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 60000 });
  const fresh = page.getByTestId("booth-resume").getByRole("button", { name: /Start from the beginning/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
  await page.waitForTimeout(800);
}

test.use(use);

test("phone at 200 % text: whole large title, Now title and artist grow and wrap, reactions clear of the bar", async ({
  page,
}) => {
  await openBooth(page);
  await shot(page, "text200-top");
  // the large title: never an ellipsis
  const big = await page.evaluate(() => {
    const box = document.querySelector<HTMLElement>('[data-testid="page-title-text"]');
    if (!box) return null;
    const inner = box.firstElementChild as HTMLElement | null;
    return {
      overflow: box.dataset.overflow ?? null,
      sw: (inner ?? box).scrollWidth,
      cw: box.clientWidth,
      iw: inner?.getBoundingClientRect().width,
      bw: box.getBoundingClientRect().width,
      fs: getComputedStyle(box).fontSize,
      h1w: box.parentElement!.getBoundingClientRect().width,
      hdr: box.parentElement!.parentElement!.getBoundingClientRect().width,
      trail: (box.parentElement!.nextElementSibling as HTMLElement).getBoundingClientRect().width,
      text: box.textContent,
    };
  });
  console.log("BIG", JSON.stringify(big));
  expect(big, "the Booth large title").not.toBeNull();
  expect(big!.overflow, JSON.stringify(big)).not.toBe("1");
  expect(big!.sw, JSON.stringify(big)).toBeLessThanOrEqual(big!.cw + 1);

  // the Now card's title and artist follow the text size (rem), and wrap instead of cutting
  const now = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>('[data-testid="booth-now-title"]')!;
    const a = document.querySelector<HTMLElement>(".booth-now-artist")!;
    const f = (e: HTMLElement) => parseFloat(getComputedStyle(e).fontSize);
    return {
      title: f(t),
      artist: f(a),
      root: f(document.documentElement),
      tCut: t.scrollWidth > t.clientWidth + 1,
      aCut: a.scrollWidth > a.clientWidth + 1,
    };
  });
  expect(now.root).toBeGreaterThanOrEqual(31);
  expect(now.artist, JSON.stringify(now)).toBeGreaterThanOrEqual(24);
  expect(now.title, JSON.stringify(now)).toBeGreaterThanOrEqual(now.artist);
  expect(now.tCut, JSON.stringify(now)).toBe(false);
  expect(now.aCut, JSON.stringify(now)).toBe(false);

  // Start: the opening note lands clear of the Now card's eyebrow and title
  await page.getByTestId("booth-start").click();
  const toast = page.getByTestId("toast");
  if (await toast.isVisible({ timeout: 3000 }).catch(() => false)) {
    await page.waitForTimeout(500);
    await shot(page, "text200-toast");
    const tb = (await toast.boundingBox())!;
    for (const sel of ['[data-testid="booth-now-title"]', '[data-testid="booth-now"] .booth-eyebrow']) {
      const r = await page.locator(sel).first().boundingBox();
      if (!r) continue;
      const overlap =
        tb.x < r.x + r.width && r.x < tb.x + tb.width && tb.y < r.y + r.height && r.y < tb.y + tb.height;
      expect(overlap, `toast over ${sel}: ${JSON.stringify({ tb, r })}`).toBe(false);
    }
  }

  // the floor reactions: scrolled into view, every button wholly above the bottom bar
  const floor = page.getByTestId("now-floor");
  if (await floor.count()) {
    const btns = floor.locator(".booth-floor-btn");
    const n = await btns.count();
    for (let i = 0; i < n; i++) {
      const b = btns.nth(i);
      await b.scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      const [bb, bar] = await Promise.all([
        b.boundingBox(),
        page.evaluate(() => {
          const s = document.querySelector<HTMLElement>(".booth-strip");
          return s ? s.getBoundingClientRect().top : innerHeight;
        }),
      ]);
      expect(
        bb!.y + bb!.height,
        `reaction ${i} under the bar (${JSON.stringify({ bb, bar })})`,
      ).toBeLessThanOrEqual(bar + 0.5);
      // and the tap lands on the button itself
      const hit = await page.evaluate(
        ([x, y]) => !!document.elementFromPoint(x!, y!)?.closest(".booth-floor-btn"),
        [bb!.x + bb!.width / 2, bb!.y + bb!.height / 2],
      );
      expect(hit, `reaction ${i} pressable`).toBe(true);
    }
    await shot(page, "text200-floor");
  }
});
