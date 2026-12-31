/**
 * DJ round 2 (F1, F2, F5, F6, F7) — Tell the DJ changes the night and is learned. After composing, "more D'Arienzo,
 * less vals" plays fewer vals tandas and either more D'Arienzo tandas or says honestly why not; the note shows in
 * Settings → Night rules → "From your notes"; the change line names orchestras, never ids; no "Why this tanda" line
 * says "played less"; the progress panel claims no estimate before this device has composed.
 */
import { expect, type Page, test } from "@playwright/test";

const count = (page: Page, sel: string) => page.locator(`#result .tanda-card${sel}`).count();

test("Tell the DJ: more D'Arienzo, less vals changes the counts and is learned", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page
    .getByRole("button", { name: /Compose the night/ })
    .first()
    .click();
  // F7: before this device has measured a compose there is no "usually about" claim
  const time = page.getByTestId("compose-progress-time");
  if (await time.isVisible().catch(() => false)) await expect(time).not.toContainText(/usually/);
  await expect(page.locator("#result")).toBeVisible({ timeout: 120_000 });
  await expect(page.locator("#result .tanda-card").first()).toBeVisible();
  await page.waitForTimeout(1500);
  const vals0 = await count(page, '[data-rhythm="vals"]');
  const da0 = await count(page, '[data-orchestra="juan-d-arienzo"]');
  expect(vals0).toBeGreaterThan(1);

  // F6: no self-contradictory reason
  await expect(page.locator('[data-testid="tanda-why"]', { hasText: /played less/ })).toHaveCount(0);

  const field = page.locator("#tell-dj");
  // F7 (padding): the text sits inside the field
  const pad = await field.evaluate((e) => Number.parseFloat(getComputedStyle(e).paddingLeft));
  expect(pad).toBeGreaterThanOrEqual(8);
  await field.fill("more D'Arienzo, less vals");
  await field.press("Enter");
  // DJ round 4 (R4a §1): the note is an edit of this night — fewer vals, or the honest reason why not — and it
  // says how many tandas changed (a few, never the whole night)
  const changedLine = page
    .locator("main")
    .getByText(/\b(\d+ tandas? changed|No tanda changed)/)
    .first();
  await expect(changedLine).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(1500);
  const vals1 = await count(page, '[data-rhythm="vals"]');
  const da1 = await count(page, '[data-orchestra="juan-d-arienzo"]');
  const body = await page.locator("main").innerText();
  const n = Number(/(\d+) tandas? changed/.exec(body)?.[1] ?? 0);
  expect(n).toBeLessThanOrEqual(6);
  if (vals1 >= vals0) expect(body).toMatch(/fewer vals: no vals tanda could change rhythm/);
  else expect(vals1).toBeLessThan(vals0);
  // the note never shows an id, and says why when D'Arienzo could not grow
  expect(body).not.toMatch(/juan-d-arienzo/);
  expect(body).not.toMatch(/Not applied: "less vals"/);
  if (da1 <= da0) expect(body).toMatch(/already plays Juan D'Arienzo/);
  else expect(da1).toBeGreaterThan(da0);

  // F2: the note is learned
  await page.goto("/settings?section=night");
  // (the learned records sit under one folded row, "What T-DJ has learned")
  const fold = page.getByTestId("settings-fold-learned");
  const asks = page.getByTestId("learning-asks");
  if (!(await asks.isVisible().catch(() => false))) await fold.getByRole("button").first().click();
  await asks.scrollIntoViewIfNeeded();
  await expect(asks).not.toContainText("Nothing yet");
  // one ask per part of the note, each with the note it came from
  await expect(asks.getByTestId("learning-ask")).toHaveCount(2);
  await expect(asks.getByText("more D'Arienzo", { exact: true })).toBeVisible();
  await expect(asks.getByText("less vals", { exact: true })).toBeVisible();
});
