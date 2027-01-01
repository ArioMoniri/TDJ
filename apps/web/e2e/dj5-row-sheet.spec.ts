/**
 * DJ round 5 (MAJOR, iPad touch 2/2): before Start, tapping the cortina row's ♪ after tanda 1 opened its song sheet;
 * closing it with Cancel / Esc left the Now card on that cortina and Start began the night there (tanda 1 never
 * played). Opening or closing a song sheet never moves the start position nor the playing item — on iPad touch and a
 * Mac. After it no hover hint stays on touch (round 5 item 2). Screenshots go to $BOOTH_SHOTS.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.BOOTH_SHOTS;
function wav(sec = 30): Buffer {
  const rate = 22050;
  const n = rate * sec;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++)
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 0.3 * 32767), i * 2);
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

/** iPadOS Safari reports a Mac; its touch points tell it apart */
const IPAD_SAFARI =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const dev = (name: string, extra: Partial<BrowserContextOptions> = {}): BrowserContextOptions => {
  const { defaultBrowserType: _b, ...rest } = devices[name]!;
  return { ...rest, deviceScaleFactor: 2, ...extra };
};
const IPAD_L = dev("iPad Pro 11 landscape", {
  viewport: { width: 1180, height: 820 },
  userAgent: IPAD_SAFARI,
});
const DEVICES: Array<[string, BrowserContextOptions, { collapse?: boolean }]> = [
  ["ipad-landscape", IPAD_L, {}],
  ["ipad-landscape-collapsed", IPAD_L, { collapse: true }],
  ["ipad-portrait", dev("iPad Pro 11", { userAgent: IPAD_SAFARI }), {}],
  ["iphone-15-pro", dev("iPhone 15 Pro"), {}],
  ["desktop", { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, {}],
];

async function openBooth(page: Page, o: { light?: boolean; ipad?: boolean } = {}) {
  // 2026-11: the Booth follows the app's appearance (Auto here): the device's scheme picks its theme
  await page.emulateMedia({ colorScheme: o.light ? "light" : "dark" });
  await page.addInitScript(
    ([, ipad]) => {
      if (ipad) Object.defineProperty(Navigator.prototype, "maxTouchPoints", { get: () => 5 });
      document.addEventListener("DOMContentLoaded", () => {
        const s = document.createElement("style");
        s.textContent = "nextjs-portal{display:none!important}";
        document.head.append(s);
      });
    },
    [!!o.light, !!o.ipad] as const,
  );
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (route) =>
    route.request().url().includes("json=1")
      ? route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ url: "https://preview.test/clip.wav" }),
        })
      : route.fulfill({
          status: 200,
          contentType: "audio/wav",
          body: WAV,
          headers: { "access-control-allow-origin": "*" },
        }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("booth-ttc")).not.toHaveAttribute("data-resolving", "1", { timeout: 30000 });
}

type Snap = { planIndex: number; state: string; started: boolean; cur: number | null };
const snap = (page: Page) =>
  page.evaluate(() => {
    const s = (
      window as unknown as {
        __tdjBooth: {
          getState: () => {
            planIndex: number;
            state: string;
            started: boolean;
            current: { planIndex: number } | null;
          };
        };
      }
    ).__tdjBooth.getState();
    return {
      planIndex: s.planIndex,
      state: s.state,
      started: s.started,
      cur: s.current?.planIndex ?? null,
    } as Snap;
  });
type Item = { kind: string; tanda: number; id?: string; title: string; lengthSec: number };
const planOf = (page: Page) =>
  page.evaluate(
    () =>
      (
        window as unknown as { __tdjBooth: { getState: () => { plan: { items: Item[] } } } }
      ).__tdjBooth.getState().plan.items,
  );
const sourcesOf = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __tdjBooth: { getState: () => { sources: string[] } } }).__tdjBooth.getState()
        .sources,
  );

const IPAD_TOUCH = dev("iPad Pro 11 landscape", {
  viewport: { width: 1180, height: 820 },
  userAgent: IPAD_SAFARI,
});
const MAC: BrowserContextOptions = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };

for (const [name, ctx, touch] of [
  ["ipad-touch", IPAD_TOUCH, true],
  ["mac", MAC, false],
] as const) {
  for (const close of ["cancel", "escape"] as const) {
    test.describe(`${name} · ${close}`, () => {
      test.use(ctx);
      test(`the cortina's song sheet opened and closed (${close}) never moves the start; Start plays tanda 1`, async ({
        page,
      }) => {
        test.setTimeout(240_000);
        await openBooth(page, { ipad: touch });
        const items = await planOf(page);
        const before = await snap(page);
        expect(before.started).toBe(false);
        const nowTitle = await page.getByTestId("booth-now-title").innerText();
        const cortina = items.findIndex((x) => x.kind === "cortina" && x.tanda === 1);
        expect(cortina).toBeGreaterThan(0);
        const row = page.locator(`.booth-row[data-plan-index="${cortina}"]`);
        await row.scrollIntoViewIfNeeded();
        const open = row.getByTestId("booth-row-open");
        if (touch) await open.tap();
        else await open.click();
        const sheet = page.getByTestId("booth-play-sheet");
        await expect(sheet).toBeVisible();
        // the sheet open: nothing moved
        expect((await snap(page)).planIndex).toBe(before.planIndex);
        if (close === "escape") await page.keyboard.press("Escape");
        else {
          const btn = sheet.getByRole("button", { name: /^(Cancel|Done|Close)$/ }).first();
          if (touch) await btn.tap();
          else await btn.click();
        }
        await expect(sheet).toHaveCount(0);
        const after = await snap(page);
        expect(after.planIndex).toBe(before.planIndex);
        expect(after.started).toBe(false);
        await expect(page.getByTestId("booth-now-title")).toHaveText(nowTitle);
        // (item 2) no hover hint stays on screen on touch
        if (touch) {
          await page.waitForTimeout(1500);
          await expect(page.locator('[role="tooltip"]:visible')).toHaveCount(0);
        }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/i20-after-${close}-${name}.png` });
        // Start begins where it was (tanda 1's start, never the cortina)
        const startBtn = page.getByTestId("booth-start");
        if (touch) await startBtn.tap();
        else await startBtn.click();
        await expect.poll(async () => (await snap(page)).started, { timeout: 20000 }).toBe(true);
        const cur = (await snap(page)).cur;
        expect(cur).not.toBe(cortina);
        expect(cur === null ? -1 : items[cur]!.kind).not.toBe("cortina");
        expect(cur === null ? -1 : items[cur]!.tanda).toBeLessThanOrEqual(1);
        if (touch) {
          await page.waitForTimeout(1500);
          await expect(page.locator('[role="tooltip"]:visible')).toHaveCount(0);
        }
        if (SHOTS) await page.screenshot({ path: `${SHOTS}/q02-playing-${close}-${name}.png` });
      });
    });
  }
}
