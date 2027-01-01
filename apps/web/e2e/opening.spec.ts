/**
 * 2026-12 (owner: "allow both"): Compose → Opening. Soft composes a gentle first tanda near energy 44 and says so on
 * tanda 1 ("soft opening, as you chose", the arc asks 44); Classic (the default) is the canon opener and its label is
 * honest about it (the arc asks ≈52). The choice is remembered on this device. The night's seed is fixed (2) so the
 * soft opener is one the golden set can give (packages/core/test/opening.test.ts).
 */
import { expect, type Page, test } from "@playwright/test";

async function quiet(page: Page) {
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
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  // a fixed seed: the same night every run
  await page.route(/\/api\/compose$/, async (r) => {
    const body = JSON.parse(r.request().postData() ?? "{}");
    await r.continue({ postData: JSON.stringify({ ...body, seed: 2, hours: 4 }) });
  });
}

type Night = {
  tandas: Array<{ energy: number; softOpening?: boolean; targetEnergy: number }>;
  options: { openingStyle?: string };
};

async function compose(page: Page): Promise<Night> {
  const res = page.waitForResponse(
    (r) => /\/api\/compose$/.test(r.url()) && r.request().method() === "POST",
    {
      timeout: 120_000,
    },
  );
  const button = page
    .getByRole("button", { name: /Compose the night|Compose with these settings/ })
    .filter({ visible: true })
    .first();
  await button.click();
  const night = (await (await res).json()) as Night;
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  return night;
}

test("Soft opening: tanda 1 near energy 44 with its label; Classic says the arc asks ≈52–58; remembered", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await quiet(page);
  await page.goto("/");
  const group = page.getByRole("radiogroup", { name: "Opening" });
  await expect(group).toBeVisible({ timeout: 30_000 });
  await expect(group.getByRole("radio", { name: "Classic" })).toHaveAttribute("aria-checked", "true");
  await group.getByRole("radio", { name: "Soft" }).click();
  await expect(group.getByRole("radio", { name: "Soft" })).toHaveAttribute("aria-checked", "true");

  const soft = await compose(page);
  expect(soft.options.openingStyle).toBe("soft");
  expect(soft.tandas[0]!.softOpening).toBe(true);
  expect(Math.abs(soft.tandas[0]!.energy - 44)).toBeLessThanOrEqual(4);
  const first = page.locator("article[id^=tanda-]").first();
  await expect(first.getByTestId("tanda-why-opening")).toHaveText(
    "Why this tanda: soft opening, as you chose",
  );
  await expect(first.getByText("energy · the arc asks 44")).toBeVisible();
  // the second tanda never carries the opening's line
  await expect(page.locator("article[id^=tanda-]").nth(1).getByTestId("tanda-why-opening")).toHaveCount(0);

  // remembered on this device
  await page.waitForTimeout(1200);
  await page.reload();
  const group2 = page.getByRole("radiogroup", { name: "Opening" });
  await expect(group2.getByRole("radio", { name: "Soft" })).toHaveAttribute("aria-checked", "true", {
    timeout: 30_000,
  });

  // Classic: the canon opener, the label honest about it (the set-up folds under a night: Edit opens it)
  await page.locator("#setup-summary").getByRole("button", { name: "Edit" }).click();
  await group2.getByRole("radio", { name: "Classic" }).click();
  const classic = await compose(page);
  expect(classic.tandas[0]!.softOpening).toBeUndefined();
  expect(classic.tandas[0]!.energy).toBeGreaterThan(48);
  const c1 = page.locator("article[id^=tanda-]").first();
  await expect(c1.getByText("energy · the arc asks ≈52–58")).toBeVisible();
  await expect(c1.getByTestId("tanda-why-opening")).toHaveCount(0);
});
