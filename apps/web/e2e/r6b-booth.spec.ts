/**
 * r6b (2027-01) — the DJ round's Booth and Guide items:
 * 1. the Guide's Tonight factors read as DJ copy in Turkish (no English notes, no "RH>=", ">=195 BPM", "Peak cap");
 * 2. during a cortina the Now card's action says what comes next, not "End tanda after this song";
 * 3. the transport's "0 dB" readout never meets Mute, 1100–1920 px;
 * 4. Mix's cortina length is the number the queue's cortina row shows.
 * Screenshots go to $R6B_SHOTS when it is set.
 */
import { expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.R6B_SHOTS;

async function openBooth(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  const fresh = page.getByTestId("booth-resume").getByRole("button", { name: "Start from the beginning" });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
  await page.mouse.move(1, 1);
}

type BoothWin = { __tdjBooth: { getState: () => any; setState: (p: any) => void } };

test.describe("Guide in Turkish", () => {
  test.use({ locale: "tr-TR" });
  test("the Tonight factors are Turkish DJ copy with units, no developer notes", async ({ page }) => {
    await page.goto("/guide");
    const opt = page.getByTestId("guide-option-weather-humid");
    await expect(opt).toBeVisible({ timeout: 60000 });
    await expect(opt).toContainText("Nemli");
    await expect(opt).toContainText("dakikada 195 vuruş");
    const text = await page.locator("article").innerText();
    for (const bad of [
      "RH>=",
      ">=",
      "<=",
      "Peak cap",
      "Temperature in the room",
      "High humidity",
      "Baseline",
    ])
      expect(text, bad).not.toContain(bad);
    expect(await page.locator('article [lang="en"]').count()).toBe(0);
    if (SHOTS) await opt.screenshot({ path: `${SHOTS}/guide-tr-humid.png` });
  });
});

test.describe("Booth", () => {
  test.use({ viewport: { width: 1180, height: 820 }, hasTouch: true });
  test("during a cortina the main action says the next tanda follows it (iPad 1180)", async ({ page }) => {
    await openBooth(page);
    const ci = await page.evaluate(() => {
      const b = (window as unknown as BoothWin).__tdjBooth;
      const items = b.getState().plan.items as Array<{ kind: string }>;
      const i = items.findIndex((x) => x.kind === "cortina");
      b.setState({ planIndex: i, state: "cortina", started: true });
      return i;
    });
    expect(ci).toBeGreaterThan(0);
    const act = page.getByTestId("booth-end-tanda");
    await expect(act).toContainText("Next tanda starts after the cortina");
    await expect(act).not.toContainText("End tanda after this song");
    await expect(act).toBeDisabled();
    if (SHOTS) await page.getByTestId("booth-now").screenshot({ path: `${SHOTS}/cortina-action-1180.png` });
  });
  test("Mix's cortina length is the queue row's length", async ({ page }) => {
    await openBooth(page);
    const row = await page.evaluate(() => {
      const items = (window as unknown as BoothWin).__tdjBooth.getState().plan.items as Array<{
        kind: string;
        lengthSec: number;
      }>;
      return Math.round(items.find((x) => x.kind === "cortina")!.lengthSec);
    });
    await page.getByTestId("booth-mix").first().click();
    const mix = page.getByTestId("booth-mix-cortina-length");
    await expect(mix).toBeVisible();
    const v = await mix.locator(".booth-mix-value").innerText();
    expect(Number(v.replace(/[^\d]/g, ""))).toBe(row);
  });
});

for (const w of [1100, 1280, 1440, 1600, 1920]) {
  test.describe(`transport at ${w}`, () => {
    test.use({ viewport: { width: w, height: 900 } });
    test(`the master readout and Mute never overlap (${w})`, async ({ page }) => {
      await openBooth(page);
      const m = await page.evaluate(() => {
        const vis = (el: Element | null) => el instanceof HTMLElement && el.getClientRects().length > 0;
        const mute = document.querySelector('[data-testid="booth-mute"]');
        const fader = document.querySelector('.booth-strip [data-testid="booth-master"]');
        const read = fader?.querySelector(":scope > span:last-child");
        const r = (el: Element | null | undefined) => (vis(el ?? null) ? el!.getBoundingClientRect() : null);
        const mr = r(mute);
        const rr = r(read);
        return { mute: mr && { l: mr.left, r: mr.right }, read: rr && { l: rr.left, r: rr.right } };
      });
      if (m.read && m.mute) expect(m.mute.l - m.read.r, JSON.stringify(m)).toBeGreaterThanOrEqual(4);
      if (SHOTS && w === 1440)
        await page.locator(".booth-strip").screenshot({ path: `${SHOTS}/transport-1440.png` });
    });
  });
}

test.describe("Database on a phone, Turkish", () => {
  test.use({ viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true, locale: "tr-TR" });
  test("one total: the rhythm chips add up to the results; one row of filters; the first result in view", async ({
    page,
  }) => {
    await page.goto("/database");
    const field = page.locator("#db-search");
    await expect(field).toBeVisible({ timeout: 60000 });
    await field.fill("darienzo");
    const total = page.getByTestId("db-total");
    await expect(total).toBeVisible({ timeout: 30000 });
    const n = Number((await total.innerText()).replace(/\D/g, ""));
    const counts = await page
      .locator('[data-testid^="db-chip-rhythm-"][data-testid$="-count"]')
      .allInnerTexts();
    const sum = counts.reduce((a, c) => a + Number(c.replace(/\D/g, "")), 0);
    expect(sum, JSON.stringify(counts)).toBe(n);
    const row = await page.getByTestId("db-filter-row").boundingBox();
    expect(row!.height).toBeLessThanOrEqual(60);
    // the results start in the first screen (the count heading sits right above the first row)
    const head = await total.boundingBox();
    expect(head!.y).toBeLessThan(852 - 200);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/db-darienzo-tr.png` });
  });
});
