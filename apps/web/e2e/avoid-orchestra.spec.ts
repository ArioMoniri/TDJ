/**
 * 2026-12 (docs/ROADMAP.md Phase 2: "avoid this orchestra tonight"). On Compose, a tanda's menu has
 * "No more {orchestra} tonight": every tanda of that orchestra that may change is replaced, a locked one stays and
 * the toast says so, the orchestra is listed under "Not tonight" with one tap to bring it back, and ⌘Z undoes it.
 */
import { expect, type Page, test } from "@playwright/test";

const undo = (page: Page) => page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
const cards = (page: Page) => page.locator("#result article[data-tanda]");
const orchestraOf = (page: Page, n: number) => page.locator(`#tanda-${n} h3`).first().innerText();

test("Compose: no more of an orchestra tonight — replaced, listed, back again, undone", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: /Compose the night/ })
    .first()
    .click();
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.waitForTimeout(1500);
  const n = await cards(page).count();
  const names: string[] = [];
  for (let i = 1; i <= n; i++) names.push(await orchestraOf(page, i));
  // the orchestra with the most tandas (a default night repeats one or two)
  const count = (x: string) => names.filter((y) => y === x).length;
  const name = [...new Set(names)].sort((a, b) => count(b) - count(a))[0]!;
  const mine = names.map((x, i) => (x === name ? i + 1 : 0)).filter(Boolean);
  expect(mine.length).toBeGreaterThan(1);
  // lock its first tanda: that one stays
  await page.getByRole("button", { name: `Tanda ${mine[0]} actions` }).click();
  await page.getByRole("menuitem", { name: /^Lock/ }).click();
  await expect(page.locator(`#tanda-${mine[0]}`)).toHaveAttribute("data-locked", "true");
  // "No more … tonight" from its second tanda
  await page.getByRole("button", { name: `Tanda ${mine[1]} actions` }).click();
  await page.getByRole("menuitem", { name: `No more ${name} tonight` }).click();
  // the rule check may ask: the DJ said so
  const asked = page.getByTestId("rule-sheet");
  await Promise.race([
    asked.waitFor({ timeout: 30000 }).catch(() => {}),
    page
      .getByTestId("avoided-tonight")
      .waitFor({ timeout: 30000 })
      .catch(() => {}),
  ]);
  if (await asked.isVisible().catch(() => false)) await page.getByTestId("rule-as-said").click();
  const row = page.getByTestId("avoided-tonight");
  await expect(row).toBeVisible({ timeout: 30000 });
  await expect(row).toContainText("Not tonight:");
  await expect(row).toContainText(name);
  // its locked tanda stays; every other one is another orchestra's now
  expect(await orchestraOf(page, mine[0]!)).toBe(name);
  for (const i of mine.slice(1)) expect(await orchestraOf(page, i), `tanda ${i}`).not.toBe(name);
  expect(await cards(page).count()).toBe(n);
  // the chip is a 44 px target; one tap brings the orchestra back (no tanda changes)
  const chip = row.getByRole("button");
  expect((await chip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const after: string[] = [];
  for (let i = 1; i <= n; i++) after.push(await orchestraOf(page, i));
  await chip.click();
  await expect(row).toBeHidden({ timeout: 20000 });
  for (let i = 1; i <= n; i++) expect(await orchestraOf(page, i)).toBe(after[i - 1]);
  // ⌘Z twice: the list again, then the night as it was
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await undo(page);
  await expect(row).toBeVisible({ timeout: 20000 });
  await undo(page);
  await expect(row).toBeHidden({ timeout: 20000 });
  for (const i of mine) expect(await orchestraOf(page, i)).toBe(name);
});

interface Night {
  options: { excludeOrchestras?: string[] };
  tandas: Array<{ orchestraId: string; orchestra: string }>;
}

test("Booth: no more of an orchestra tonight from the set list — its upcoming tandas change, ⌘Z takes it back", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/\/api\/spotify\/me/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"hosted":false,"user":null}' }),
  );
  await page.goto("/");
  await page
    .getByRole("button", { name: /Compose the night/ })
    .first()
    .click();
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  const night = (): Promise<Night | null> =>
    page.evaluate(() => {
      const p = (
        window as unknown as { __tdjBooth: { getState: () => { playlist: Night | null } } }
      ).__tdjBooth.getState().playlist;
      return p
        ? {
            options: { excludeOrchestras: p.options.excludeOrchestras },
            tandas: p.tandas.map((t) => ({ orchestraId: t.orchestraId, orchestra: t.orchestra })),
          }
        : null;
    });
  await expect.poll(async () => (await night())?.tandas.length ?? 0, { timeout: 60000 }).toBeGreaterThan(0);
  const before = (await night())!;
  const second = before.tandas[1]!;
  await page.getByRole("button", { name: "Edit tanda 2", exact: true }).first().click();
  await page.getByRole("menuitem", { name: `No more ${second.orchestra} tonight` }).click();
  const asked = page.getByTestId("rule-sheet");
  await expect
    .poll(
      async () => {
        if (await asked.isVisible().catch(() => false)) await page.getByTestId("rule-as-said").click();
        return (await night())?.options.excludeOrchestras ?? [];
      },
      { timeout: 60000 },
    )
    .toContain(second.orchestraId);
  const after = (await night())!;
  expect(after.tandas.length).toBe(before.tandas.length);
  expect(after.tandas.filter((t) => t.orchestraId === second.orchestraId)).toEqual([]);
  // ⌘Z takes it back
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await undo(page);
  await expect
    .poll(async () => (await night())?.tandas.map((t) => t.orchestraId), { timeout: 20000 })
    .toEqual(before.tandas.map((t) => t.orchestraId));
});
