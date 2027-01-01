/**
 * r5b — a phone (393 pt) at 200 % text, light and dark: every sheet's title wraps between words only (never
 * "Dro/pbo/x"), keeps clear of its bar buttons, and the Booth's large title is whole ("Booth", never "Bo…"); a
 * collapsed-bar title too narrow to read is not drawn; the set list's Details button is 44 × 44.
 * Previews, Spotify and LRCLIB are mocked: no live network.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";
import { boothAction } from "./confirm";

test.describe.configure({ timeout: 300_000 });
const { defaultBrowserType: _b, ...phone } = devices["iPhone 15 Pro"]!;

async function big(page: Page) {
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
}

/** every word of the open sheet's title lies on one line, and the title is inside the bar, clear of its buttons */
async function titleWhole(page: Page, what: string) {
  const title = page.locator('[role="dialog"] [data-testid="sheet-title"]').last();
  await expect(title, what).toBeVisible();
  await page.waitForTimeout(700);
  const r = await title.evaluate((h) => {
    const words: string[] = [];
    const tn = [...h.childNodes].filter((n) => n.nodeType === 3) as Text[];
    for (const t of tn) {
      const re = /\S+/g;
      let m: RegExpExecArray | null = re.exec(t.data);
      while (m) {
        const rg = document.createRange();
        rg.setStart(t, m.index);
        rg.setEnd(t, m.index + m[0].length);
        const tops = new Set(
          [...rg.getClientRects()].filter((q) => q.width > 0).map((q) => Math.round(q.top)),
        );
        if (tops.size > 1) words.push(m[0]);
        m = re.exec(t.data);
      }
    }
    const b = h.getBoundingClientRect();
    const bar = h.parentElement!;
    const sides = [...bar.children].filter((c) => c !== h).map((c) => c.getBoundingClientRect());
    const hit = sides.some((s) => s.width > 0 && s.left < b.right - 1 && s.right > b.left + 1);
    return {
      text: h.textContent,
      broken: words,
      hit,
      w: Math.round(b.width),
      cs: getComputedStyle(h).overflowWrap,
    };
  });
  console.log("TITLE", what, JSON.stringify(r));
  expect(r.broken, `${what}: words broken inside: ${JSON.stringify(r)}`).toEqual([]);
  expect(r.hit, `${what}: title under a bar button ${JSON.stringify(r)}`).toBe(false);
}

async function closeSheet(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.locator('[role="dialog"] [data-testid="sheet-title"]')).toHaveCount(0, {
    timeout: 10000,
  });
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`phone 200 % ${scheme}`, () => {
    test.use({ ...(phone as BrowserContextOptions), deviceScaleFactor: 1, colorScheme: scheme });

    test("Booth: whole large title, sheet titles wrap by words, Details 44 px", async ({ page }) => {
      await big(page);
      await page.goto("/?featured=golden-double-peak");
      await expect(page.locator("#result")).toBeVisible({ timeout: 150000 });
      await page.getByTestId("play-the-night").first().click();
      await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
      await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 60000 });
      const fresh = page
        .getByTestId("booth-resume")
        .getByRole("button", { name: /Start from the beginning/ });
      if (await fresh.isVisible().catch(() => false)) await fresh.click();
      await page.waitForTimeout(1200);
      // the large title: whole, drawn without an ellipsis
      const t = await page.evaluate(() => {
        const box = document.querySelector<HTMLElement>('[data-testid="page-title-text"]')!;
        const inner = box.firstElementChild as HTMLElement;
        return {
          over: box.dataset.overflow,
          sw: inner.scrollWidth,
          cw: box.clientWidth,
          to: getComputedStyle(inner).textOverflow,
        };
      });
      console.log("BIG", scheme, JSON.stringify(t));
      expect(t.over).toBe("0");
      expect(t.to, JSON.stringify(t)).toBe("clip");
      // the collapsed bar's title, too narrow to read, is not drawn
      const bar = await page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('[data-testid="bar-title"]');
        if (!b) return null;
        return { w: b.getBoundingClientRect().width, vis: getComputedStyle(b).visibility };
      });
      console.log("BAR", JSON.stringify(bar));
      if (bar && bar.w < 32) expect(bar.vis).toBe("hidden");

      // the song sheet
      await page.getByTestId("booth-now-info").first().click();
      await titleWhole(page, "song sheet");
      await closeSheet(page);
      // More
      await page.getByTestId("booth-more").first().click();
      await titleWhole(page, "More");
      // Mix, from More
      const mix = page.getByRole("button", { name: /^Mix/ }).first();
      if (await mix.isVisible().catch(() => false)) {
        await mix.click();
        await titleWhole(page, "Mix");
      }
      await closeSheet(page);
      // the set list: its Details buttons are 44 × 44
      await boothAction(page, "booth-set-open");
      const det = page.locator('[role="dialog"] [data-testid="booth-row-open"]').first();
      await expect(det).toBeVisible({ timeout: 15000 });
      await page.waitForTimeout(700);
      if (process.env.TEXT200_SHOTS)
        await page.screenshot({ path: `${process.env.TEXT200_SHOTS}/r5b-setlist-${scheme}.png` });
      const db = (await det.boundingBox())!;
      console.log("DETAILS", JSON.stringify(db));
      expect(db.width).toBeGreaterThanOrEqual(44);
      expect(db.height).toBeGreaterThanOrEqual(44);
    });

    test("Settings → Connections: each service sheet's title wraps by words", async ({ page }) => {
      await big(page);
      await page.goto("/settings?section=connections");
      const rows = page.locator('[data-testid^="guide-open-"]');
      await page.waitForTimeout(2500);
      const n = Math.min(await rows.count(), 4);
      let opened = 0;
      for (let k = 0; k < n; k++) {
        const b = rows.nth(k);
        if (!(await b.isVisible().catch(() => false))) continue;
        await b.scrollIntoViewIfNeeded();
        await b.click();
        if (!(await page.locator('[role="dialog"] [data-testid="sheet-title"]').count())) continue;
        await titleWhole(page, `connection ${k}`);
        opened++;
        await closeSheet(page);
      }
      console.log("CONNECTIONS opened", opened);
      expect(opened).toBeGreaterThan(0);
    });
  });
}
