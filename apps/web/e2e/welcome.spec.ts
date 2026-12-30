/**
 * First-launch welcome (components/Welcome.tsx, lib/welcome.ts): shown once, Skip works, dragging the needle starts
 * the record, Reduce Motion is still (no spin), never on the Booth, and no overflow at 1440 / 1024 / 393 px.
 * Playwright's browser is automated, so the welcome only shows when the spec sets the force flag.
 */
import { expect, type Page, test } from "@playwright/test";

const SHOTS = process.env.TDJ_WELCOME_SHOTS;

async function force(page: Page) {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem("w-init")) {
      sessionStorage.setItem("w-init", "1");
      localStorage.setItem("tdj-welcome-force", "1");
    }
  });
}

test("without the force flag an automated browser never sees it", async ({ page }) => {
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("welcome")).toHaveCount(0);
});

test("shows once; Skip closes it and it never comes back", async ({ page }) => {
  await force(page);
  await page.goto("/");
  const w = page.getByTestId("welcome");
  await expect(w).toBeVisible();
  await expect(page.getByRole("dialog", { name: /T-DJ/ })).toBeVisible();
  await page.getByTestId("welcome-skip").click();
  await expect(w).toHaveCount(0);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(w).toHaveCount(0);
});

test("drag the needle onto the record: it spins, Begin hands over to the app", async ({ page }) => {
  await force(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("welcome")).toHaveAttribute("data-phase", "play", { timeout: 5000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome-1440-play.png` });
  const head = page.locator(".welcome-head");
  const hb = (await head.boundingBox())!;
  const art = (await page.locator(".welcome-art").boundingBox())!;
  await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
  await page.mouse.down();
  // sweep down onto the record (left of the pivot, level with it)
  for (let i = 1; i <= 8; i++)
    await page.mouse.move(hb.x - i * 4, hb.y + (art.y + art.height * 0.63 - hb.y) * (i / 8), { steps: 2 });
  await page.mouse.up();
  await expect(page.getByTestId("welcome")).toHaveAttribute("data-phase", "spin");
  await expect(page.locator(".welcome-record")).toHaveAttribute("data-spin", "true");
  await expect(page.getByTestId("welcome-sound")).toHaveAttribute("aria-pressed", "false"); // sound off by default
  await page.waitForTimeout(500);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome-1440-spin.png` });
  await page.getByTestId("welcome-begin").click();
  await expect(page.getByTestId("welcome")).toHaveCount(0, { timeout: 3000 });
});

test("Reduce Motion: no intro, no spin; the button drops the needle and it fades out", async ({
  browser,
}) => {
  const ctx = await browser.newContext({ reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await force(page);
  await page.goto("/");
  const w = page.getByTestId("welcome");
  await expect(w).toHaveAttribute("data-phase", "play");
  await expect(w).toHaveAttribute("data-still", "true");
  await page.getByTestId("welcome-drop").click();
  await expect(w).toHaveAttribute("data-phase", "spin");
  await expect(page.locator(".welcome-record")).not.toHaveAttribute("data-spin", /.*/);
  await page.getByTestId("welcome-begin").click();
  await expect(w).toHaveCount(0);
  await ctx.close();
});

test("never on the Booth", async ({ page }) => {
  await force(page);
  await page.goto("/booth");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("welcome")).toHaveCount(0);
});

for (const [width, height] of [
  [1440, 900],
  [1024, 768],
  [393, 852],
]) {
  test(`no overflow, 44 px targets at ${width}px`, async ({ page }) => {
    await force(page);
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.getByTestId("welcome")).toHaveAttribute("data-phase", "play", { timeout: 5000 });
    const over = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const bad: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(".welcome-body *, .welcome-skip")) {
        if (el.closest("svg") && el.tagName !== "svg") continue;
        const r = el.getBoundingClientRect();
        if (r.width && (r.left < -1 || r.right > vw + 1 || r.top < -1 || r.bottom > vh + 1))
          bad.push(`${el.className}`);
      }
      return bad;
    });
    expect(over).toEqual([]);
    for (const id of ["welcome-skip", "welcome-drop", "welcome-sound"]) {
      const b = (await page.getByTestId(id).boundingBox())!;
      expect(b.height, id).toBeGreaterThanOrEqual(44);
      expect(b.width, id).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome-${width}.png` });
  });
}
