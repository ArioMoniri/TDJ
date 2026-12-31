import { expect, type Page, test } from "@playwright/test";

/**
 * 2026-12 — Settings → Model: the provider's own newest models, read with the DJ's key when the DJ opens the picker
 * (answered here by mocked providers), a checkmark on the chosen one, "All models" and search, the choice kept on
 * reload, and the same Model row in the AI guide after the key step. MODEL_SHOTS=<dir> saves the screens.
 */
const SHOTS = process.env.MODEL_SHOTS;
const FAKE = ["sk", "ant", "fake0000fake0000"].join("-");
const SIZES = [
  ["phone", { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ["desktop", { viewport: { width: 1440, height: 900 } }],
] as const;

const anthropic = {
  data: [
    ["claude-opus-5-5", "Claude Opus 5.5", "2026-10-01"],
    ["claude-sonnet-5-5", "Claude Sonnet 5.5", "2026-09-20"],
    ["claude-haiku-5-5", "Claude Haiku 5.5", "2026-09-01"],
    ["claude-3-haiku-20240307", "Claude Haiku 3", "2024-03-07"],
  ].map(([id, display_name, d]) => ({ type: "model", id, display_name, created_at: `${d}T00:00:00Z` })),
  has_more: false,
};
const openrouter = {
  data: Array.from({ length: 14 }, (_, i) => ({
    id: i === 3 ? "anthropic/claude-sonnet-5-5" : `lab${i}/model-${i}`,
    name: i === 3 ? "Anthropic: Claude Sonnet 5.5" : `Lab ${i}: Model ${i}`,
    created: 1795000000 - i * 86400,
    architecture: { output_modalities: ["text"] },
  })),
};

async function mock(page: Page) {
  let reads = 0;
  await page.route("https://api.anthropic.com/v1/models**", (r) => {
    reads++;
    return r.fulfill({ json: anthropic, headers: { "access-control-allow-origin": "*" } });
  });
  await page.route("https://openrouter.ai/api/v1/models**", (r) =>
    r.fulfill({ json: openrouter, headers: { "access-control-allow-origin": "*" } }),
  );
  await page.route("**/api/admin/public", (r) =>
    r.fulfill({
      json: {
        setupNeeded: false,
        providers: { spotify: false, google: false, dropbox: false },
        ownerContact: "",
        seats: { spotify: { used: 0, max: 5 }, google: { used: 0, max: 100 }, dropbox: { used: 0, max: 50 } },
        ai: { shared: false, dailyLimit: 20 },
        keys: { youtube: false },
      },
    }),
  );
  return () => reads;
}

/** every visible control of the picker at least 44 px tall */
async function targets(page: Page) {
  // the sheet grows from its trigger (a scale): its controls are measured at rest, not mid-grow
  await expect
    .poll(() =>
      page.evaluate(() => {
        const sheet = document.querySelector('[data-testid="model-picker"]');
        if (!sheet) return 0;
        return document.getAnimations().filter((a) => {
          const t = (a.effect as KeyframeEffect | null)?.target;
          return (
            a.playState === "running" &&
            a.effect?.getTiming().iterations !== Infinity &&
            !!t &&
            (t.contains(sheet) || sheet.contains(t))
          );
        }).length;
      }),
    )
    .toBe(0);
  const small = await page.evaluate(() => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="model-picker"] button')) {
      const b = el.getBoundingClientRect();
      if (b.width && b.height && b.height < 43.5)
        out.push(`${el.textContent?.trim().slice(0, 30)}: ${b.height}`);
    }
    return out;
  });
  expect(small).toEqual([]);
}

for (const [size, use] of SIZES) {
  test.describe(`model picker (${size})`, () => {
    test.use(use);

    test("lists the newest models, keeps the choice, shows in the guide", async ({ page }) => {
      const reads = await mock(page);
      await page.goto("/settings?section=ai");
      const own = page.locator("#ai-own-key");
      if (await own.isVisible().catch(() => false)) await own.click();
      // no list read before a key, and none in the background
      await expect(page.getByTestId("ai-model-value")).toHaveText(/Default/);
      expect(reads()).toBe(0);
      await page.locator("#ai-key").fill(FAKE);
      // the key just typed reads the list once: the default follows the newest Sonnet
      await expect(page.getByTestId("ai-model-value")).toHaveText("Default (Claude Sonnet 5.5)");

      await page.getByTestId("ai-model").click();
      const sheet = page.getByTestId("model-picker");
      await expect(sheet).toBeVisible();
      await expect(page.getByTestId("model-picker-updated")).toContainText("Updated");
      const opts = sheet.locator('[data-testid^="model-option-"]');
      await expect(opts).toHaveCount(4); // Default + three current models (Claude 3 is retired)
      await expect(opts.nth(1)).toContainText("Claude Opus 5.5");
      await expect(opts.nth(1)).toContainText("Most capable");
      await expect(page.getByTestId("model-option-default")).toHaveAttribute("aria-checked", "true");
      await targets(page);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/model-picker-${size}.png` });
      await page.getByTestId("model-option-claude-opus-5-5").click();
      await expect(sheet).toBeHidden();
      await expect(page.getByTestId("ai-model-value")).toHaveText("Claude Opus 5.5");

      await page.reload();
      await expect(page.getByTestId("ai-model-value")).toHaveText("Claude Opus 5.5");
      await page.getByTestId("ai-model").click();
      await expect(page.getByTestId("model-option-claude-opus-5-5")).toHaveAttribute("aria-checked", "true");
      await page.getByTestId("model-picker").getByRole("button", { name: "Close" }).click();
      await expect(page.getByTestId("model-picker")).toBeHidden();

      // OpenRouter: the newest eight, then All models, and search
      await page.getByTestId("ai-models").getByRole("radio", { name: "OpenRouter" }).click();
      await page.locator("#ai-key").fill(["sk", "or", "fake0000fake0000"].join("-"));
      await expect(page.getByTestId("ai-model-value")).toHaveText("Default (Anthropic: Claude Sonnet 5.5)");
      await page.getByTestId("ai-model").click();
      await expect(page.locator('[data-testid="model-picker"] [data-testid^="model-option-"]')).toHaveCount(
        9,
      );
      await page.getByTestId("model-picker-all").click();
      await expect(page.locator('[data-testid="model-picker"] [data-testid^="model-option-"]')).toHaveCount(
        15,
      );
      await page.locator("#model-picker-search").fill("model-12");
      await expect(page.getByTestId("model-option-lab12/model-12")).toBeVisible();
      await expect(
        page.locator('[data-testid="model-picker"] [data-testid^="model-option-lab"]'),
      ).toHaveCount(1);
      await page.getByTestId("model-picker").getByRole("button", { name: "Close" }).click();
      await expect(page.getByTestId("model-picker")).toBeHidden();

      // the AI guide shows the Model row after the key step
      await page.getByTestId("ai-models").getByRole("radio", { name: "Anthropic" }).click();
      await page.goto("/settings?section=connections");
      await page.getByTestId("guide-open-ai").click();
      const row = page.getByTestId("guide-ai-model");
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      await expect(page.getByTestId("guide-ai-model-value")).toHaveText("Claude Opus 5.5");
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/model-guide-${size}.png` });
    });
  });
}
