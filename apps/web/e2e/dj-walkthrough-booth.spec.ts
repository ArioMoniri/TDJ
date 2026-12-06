/**
 * 2026-12 — the DJ walkthrough (docs/reviews/2026-12-05-dj-walkthrough.md), the Booth and Compose behaviour:
 *  1 with "Confirm actions that change the song" on, Pause arms like Space does (tap again or hold), and the hint
 *    for a key press says "Press again or hold";
 *  2 Swap while a tanda plays lists the songs that fit that tanda first, under "Fits this tanda";
 * 11 the undo history survives a reload;
 * 18 an Adjust chip is a 44 px target and offers Undo in a toast at once, with no question.
 */
import { expect, type Page, test } from "@playwright/test";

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

async function route(page: Page) {
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (r) =>
    r.request().url().includes("json=1")
      ? r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ url: "https://preview.test/clip.wav" }),
        })
      : r.fulfill({
          status: 200,
          contentType: "audio/wav",
          body: WAV,
          headers: { "access-control-allow-origin": "*" },
        }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
}
const quiet = (page: Page) =>
  page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
const state = (page: Page) =>
  page.evaluate(
    () =>
      (window as unknown as { __tdjBooth: { getState: () => { state: string } } }).__tdjBooth.getState()
        .state,
  );

test.use({ viewport: { width: 1440, height: 900 } });

test("the Booth: Pause arms like Space, a key press is told to press again, Swap lists what fits the tanda first", async ({
  page,
}) => {
  test.setTimeout(240000);
  await page.emulateMedia({ colorScheme: "dark" });
  await quiet(page);
  await route(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("booth-ttc")).not.toHaveAttribute("data-resolving", "1", { timeout: 30000 });
  const fresh = page.getByTestId("booth-resume").getByRole("button", { name: /Start from the beginning/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
  await page.getByTestId("booth-start").click();
  await expect.poll(() => state(page), { timeout: 20000 }).toBe("playing");

  // 1: one tap on Pause does not stop the room: it arms, says so, and the second tap pauses
  const pause = page.getByTestId("booth-pause");
  await pause.click();
  const nudge = page.getByTestId("booth-pause-nudge");
  await expect(nudge).toBeVisible();
  await expect(nudge).toContainText(/Tap again/);
  expect(await state(page)).toBe("playing");
  await pause.click();
  await expect.poll(() => state(page)).toBe("paused");
  // Resume never waits
  await page.getByTestId("booth-play").first().click();
  await expect.poll(() => state(page), { timeout: 20000 }).toBe("playing");
  // the keyboard: Space arms the same control, and its hint speaks of a key
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("Space");
  await expect(nudge).toBeVisible();
  await expect(nudge).toContainText(/Press again or hold/);
  expect(await state(page)).toBe("playing");
  await page.keyboard.press("Space");
  await expect.poll(() => state(page)).toBe("paused");
  await page.getByTestId("booth-play").first().click();
  await expect.poll(() => state(page), { timeout: 20000 }).toBe("playing");

  // 2: Swap on the next song of the tanda that plays: what fits the tanda comes first, under its own heading
  await page.getByTestId("booth-next-swap").click();
  const sheet = page.getByTestId("booth-swap-sheet");
  await expect(sheet).toBeVisible();
  const fits = sheet.getByTestId("booth-swap-fits");
  await expect(fits).toBeVisible({ timeout: 20000 });
  await expect(fits).toContainText("Fits this tanda");
  await expect(fits.getByTestId("booth-swap-suggestion").first()).toBeVisible({ timeout: 20000 });
  const order = await sheet.evaluate((el) =>
    [...el.querySelectorAll('[data-testid="booth-swap-fits"], [data-testid="booth-swap-results"]')].map((x) =>
      x.getAttribute("data-testid"),
    ),
  );
  expect(order[0]).toBe("booth-swap-fits");
});

test("Compose: an Adjust chip is a 44 px target with Undo at once, and the undo history survives a reload", async ({
  page,
}) => {
  test.setTimeout(240000);
  await quiet(page);
  await route(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  const totals = async () =>
    (await page.locator('#result [data-testid="tanda-total"]').allInnerTexts()).join("|");
  await expect(page.locator('#result [data-testid="tanda-total"]').first()).toBeVisible({ timeout: 30000 });
  const before = await totals();

  // 18: every chip is a 44 px target
  const chips = page.getByTestId("adjust-chip");
  await expect(chips.first()).toBeVisible();
  for (const b of await chips.all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // one tap composes the night again: no question, and Undo is in the toast at once
  await chips.first().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const undo = page.getByTestId("toast").getByRole("button", { name: "Undo" });
  await expect(undo).toBeVisible({ timeout: 3000 });
  // …and again when the night is there
  await expect(page.getByTestId("toast")).toContainText("the night was composed again", { timeout: 120000 });
  await expect.poll(totals, { timeout: 20000 }).not.toBe(before);
  const after = await totals();

  // 11: a reload, and Undo still puts the night back as it was before the chip
  await page.waitForTimeout(1500);
  // (the shipped example is not fetched again: lib/featuredSync would put it back over a night that shares most of
  // its sides, which is another matter than the undo history)
  await page.route(/\/featured\/.*\.json/, (r) => r.abort());
  await page.goto("/");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await expect.poll(totals, { timeout: 30000 }).toBe(after);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(totals, { timeout: 20000 }).toBe(before);
});
