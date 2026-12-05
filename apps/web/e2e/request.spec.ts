/**
 * 2026-12 (docs/ROADMAP.md Phase 2: "request queue with insert-at-energy"). A dancer asks for an orchestra: the DJ
 * opens "Request", types its name and sees the places it can play tonight; a tap puts it in as that tanda and ⌘Z takes
 * it back. In the Booth the same sheet opens from a tanda's menu and only offers what is still ahead.
 */
import { expect, type Page, test } from "@playwright/test";

const undo = (page: Page) => page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
const quiet = (page: Page) =>
  page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
/** orchestras a default night plays once or not at all (one of them has a place) */
const ASK = ["Fresedo", "Demare", "De Angelis", "Rodriguez", "Agostino"];

/** type names until one has a place; returns [the orchestra as listed, the tanda number of its first place] */
async function ask(page: Page): Promise<[string, number]> {
  const sheet = page.getByTestId("request-sheet");
  await expect(sheet).toBeVisible({ timeout: 20000 });
  for (const q of ASK) {
    await page.getByTestId("request-search").fill(q);
    const row = page.getByTestId("request-orchestra").first();
    await expect(row).toBeVisible({ timeout: 30000 });
    const name = (await row.innerText()).trim().split("\n")[0]!;
    await row.click();
    const place = page.getByTestId("request-place").first();
    await page.waitForTimeout(400);
    await expect(page.getByTestId("request-places")).not.toContainText("Looking for a place", {
      timeout: 60000,
    });
    if (await place.isVisible().catch(() => false)) {
      expect((await place.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const n = Number(/Tanda (\d+):/.exec(await place.innerText())?.[1]);
      expect(n).toBeGreaterThan(0);
      return [name, n];
    }
  }
  throw new Error("no orchestra asked for had a place");
}

test("Compose: a dancer's request — the places it can play, placed, undone", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await quiet(page);
  await page.goto("/");
  await page
    .getByRole("button", { name: /Compose the night/ })
    .first()
    .click();
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.waitForTimeout(1500);
  const cards = page.locator("#result article[data-tanda]");
  const total = await cards.count();
  const open = page.getByTestId("request-open");
  expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await open.click();
  const [name, n] = await ask(page);
  expect(n).toBeLessThan(total); // never the última
  const head = page.locator(`#tanda-${n} h3`).first();
  const was = await head.innerText();
  expect(was).not.toBe(name);
  await page.getByTestId("request-place").first().click();
  const asked = page.getByTestId("rule-sheet");
  await expect
    .poll(
      async () => {
        if (await asked.isVisible().catch(() => false)) await page.getByTestId("rule-as-said").click();
        return head.innerText();
      },
      { timeout: 60000 },
    )
    .toBe(name);
  await expect(page.getByTestId("request-sheet")).toBeHidden();
  expect(await cards.count()).toBe(total);
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await undo(page);
  await expect(head).toHaveText(was, { timeout: 20000 });
});

interface Night {
  tandas: Array<{ orchestraId: string; orchestra: string }>;
}

test("Booth: a dancer's request from the set list — one tanda still ahead changes, ⌘Z takes it back", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await quiet(page);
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
        ? { tandas: p.tandas.map((t) => ({ orchestraId: t.orchestraId, orchestra: t.orchestra })) }
        : null;
    });
  await expect.poll(async () => (await night())?.tandas.length ?? 0, { timeout: 60000 }).toBeGreaterThan(0);
  const before = (await night())!;
  await page.getByRole("button", { name: "Edit tanda 2", exact: true }).first().click();
  await page.getByRole("menuitem", { name: "A dancer's request…" }).click();
  const [, n] = await ask(page);
  expect(n).toBeLessThan(before.tandas.length);
  await page.getByTestId("request-place").first().click();
  const asked = page.getByTestId("rule-sheet");
  const changed = async () => {
    const now = await night();
    return (now?.tandas ?? [])
      .map((t, i) => (t.orchestraId !== before.tandas[i]?.orchestraId ? i + 1 : 0))
      .filter(Boolean);
  };
  await expect
    .poll(
      async () => {
        if (await asked.isVisible().catch(() => false)) await page.getByTestId("rule-as-said").click();
        return changed();
      },
      { timeout: 60000 },
    )
    .toEqual([n]); // that one tanda only
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await undo(page);
  await expect
    .poll(async () => (await night())?.tandas.map((t) => t.orchestraId), { timeout: 20000 })
    .toEqual(before.tandas.map((t) => t.orchestraId));
});
