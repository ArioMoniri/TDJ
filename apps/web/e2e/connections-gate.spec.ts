import { expect, type Page, test } from "@playwright/test";
import { contrastFailures } from "./contrast";

/**
 * 2026-12 design gate (Settings → Connections): the setup sheets at 1440 light and on a 393 px phone. Text in a
 * sheet clears 4.5:1 after a failed test; a failed test offers Show details / Copy log in YouTube, AI, Dropbox and
 * the lyrics keys; the sheet's blocks keep one rhythm (16 / 24 / 32); nothing overlaps (the AI provider control,
 * the Model value and its chevron, the in-sheet status line, the lyrics key field and the floating chrome); the row
 * buttons share one width; the Model picker has its × close; on a desktop each sheet grows from the row it came from.
 * GATE_SHOTS=<dir> saves the screens.
 */
const SHOTS = process.env.GATE_SHOTS;
const FAKE_YT = `${["AI", "za"].join("")}${"Fake0".repeat(7)}`;
const FAKE_AI = `sk-ant-${"fake0".repeat(8)}`;

async function quiet(page: Page) {
  for (const p of ["spotify", "google", "dropbox"])
    await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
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
  await page.route("https://www.googleapis.com/youtube/v3/**", (r) =>
    r.fulfill({ status: 400, json: { error: { code: 400, errors: [{ reason: "keyInvalid" }] } } }),
  );
  await page.route("**/api/ai/review", (r) =>
    r.request().method() === "POST"
      ? r.fulfill({ status: 401, json: { error: "invalid x-api-key" } })
      : r.fallback(),
  );
  await page.route("**/api/ai/models**", (r) => r.fulfill({ status: 401, json: { error: "invalid" } }));
  await page.route("https://api.anthropic.com/**", (r) => r.fulfill({ status: 401, json: {} }));
  await page.route("**/api/lyrics", (r) => r.fulfill({ status: 401, json: { state: "key" } }));
}
async function openConnections(page: Page) {
  await page.goto("/settings?section=connections");
  await expect(page.getByTestId("connections")).toBeVisible();
  await expect(page.locator('[data-testid^="guide-row-"][data-state="checking"]')).toHaveCount(0, {
    timeout: 30_000,
  });
}

/** the vertical gaps between a sheet body's blocks (its direct children that show) */
const blockGaps = (page: Page, service: string) =>
  page.getByTestId(`guide-body-${service}`).evaluate((b) => {
    const kids = [...b.children]
      .map((k) => k.getBoundingClientRect())
      .filter((r) => r.height > 0)
      .sort((a, c) => a.top - c.top);
    return kids.slice(1).map((r, i) => Math.round(r.top - kids[i]!.bottom));
  });

/** the sheet's text against its real background */
async function sheetContrast(page: Page, service: string) {
  const r = await contrastFailures(page, `[data-testid="guide-sheet-${service}"]`);
  expect(r.checked).toBeGreaterThan(5);
  expect(r.out, `${service}: text under 4.5:1`).toEqual([]);
}

/** after a failed test: the log opens in the sheet and Copy log copies it */
async function logWorks(page: Page, scope: string, logId: string) {
  const log = page.locator(scope).locator(`#${logId}`);
  await expect(log).toBeVisible();
  await log.getByTestId("conn-log-toggle").click();
  await expect(log.getByTestId("conn-log")).toContainText("test connection");
  await log.getByTestId("conn-log-copy").click();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("test connection");
}

const PROFILES = [
  ["desktop", { viewport: { width: 1440, height: 900 }, colorScheme: "light" as const }],
  [
    "phone",
    {
      viewport: { width: 393, height: 852 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme: "light" as const,
    },
  ],
] as const;

for (const [name, use] of PROFILES) {
  test.describe(`Connections design gate (${name})`, () => {
    test.use({ ...use, permissions: ["clipboard-read", "clipboard-write"] });
    const shot = async (page: Page, n: string) => {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}-${n}.png` });
    };

    test("row buttons share one width", async ({ page }) => {
      await quiet(page);
      await openConnections(page);
      const w = await page
        .locator('[data-testid^="guide-open-"]:visible')
        .evaluateAll((b) => b.map((x) => Math.round(x.getBoundingClientRect().width)));
      expect(w.length).toBeGreaterThan(3);
      expect(new Set(w).size, `widths ${w}`).toBe(1);
      expect(w[0]).toBeGreaterThanOrEqual(76);
      await shot(page, "list");
    });

    test("YouTube: a failed test reads at 4.5:1, offers the log, keeps the rhythm", async ({ page }) => {
      await quiet(page);
      await openConnections(page);
      await page.getByTestId("guide-open-youtube").click();
      const body = page.getByTestId("guide-body-youtube");
      await page.getByTestId("guide-field-youtube_key").fill(FAKE_YT);
      await page.getByTestId("guide-field-youtube_key-save").click();
      // the status line sits outside the scrolled content, under it
      const slot = page.getByTestId("guide-sheet-youtube").getByTestId("sheet-status-slot");
      await expect(slot.getByTestId("toast")).toBeVisible();
      const [s, sc] = await Promise.all([
        slot.boundingBox(),
        page.getByTestId("guide-sheet-youtube").locator(".sheet-body").boundingBox(),
      ]);
      expect(s!.y).toBeGreaterThanOrEqual(sc!.y + sc!.height - 1);
      await shot(page, "youtube-saved");
      await page.locator("#guide-test-youtube").click();
      await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", /.+/);
      await page.waitForTimeout(400);
      await sheetContrast(page, "youtube");
      for (const g of await blockGaps(page, "youtube")) expect([16, 24, 32]).toContain(g);
      await logWorks(page, '[data-testid="guide-body-youtube"]', "guide-test-log-youtube");
      await shot(page, "youtube-tested");
    });

    test("AI: providers fit, the Model value stops before its chevron, a failed test offers the log", async ({
      page,
    }) => {
      await quiet(page);
      await openConnections(page);
      await page.getByTestId("guide-open-ai").click();
      const body = page.getByTestId("guide-body-ai");
      await expect(body).toBeVisible();
      // every provider's label whole
      const clipped = await body
        .locator('[role="radiogroup"] [role="radio"]')
        .evaluateAll((r) =>
          r
            .filter((x) => x.scrollWidth > x.clientWidth + 0.5)
            .map((x) => `${x.textContent} ${x.scrollWidth}/${x.clientWidth}`),
        );
      expect(clipped).toEqual([]);
      // a phone: the providers are a menu row, every name whole in it
      if (name === "phone") {
        const row = body.getByTestId("guide-ai-provider");
        await expect(row.locator("select option", { hasText: "OpenRouter" })).toHaveCount(1);
        const c = await row.locator(".cell-value").evaluate((v) => v.scrollWidth <= v.clientWidth + 0.5);
        expect(c).toBe(true);
      }
      await page.getByTestId("guide-field-ai_key").fill(FAKE_AI);
      await page.getByTestId("guide-field-ai_key-save").click();
      // a long model id wraps before the chevron, whole
      await page.evaluate(() => {
        const v = document.querySelector('[data-testid="guide-ai-model-value"]');
        if (v) v.textContent = "claude-opus-5-5-20261201-extended-preview";
      });
      const ov = await page.locator("#guide-ai-model").evaluate((row) => {
        const v = row.querySelector(".cell-value")!.getBoundingClientRect();
        const c = row.querySelector(".cell-chevron")!.getBoundingClientRect();
        return { v: v.right, c: c.left };
      });
      expect(ov.v, "Model value over its chevron").toBeLessThanOrEqual(ov.c);
      await page.locator("#guide-test-ai").click();
      await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", "invalid_key");
      await page.waitForTimeout(400);
      await sheetContrast(page, "ai");
      for (const g of await blockGaps(page, "ai")) expect([16, 24, 32]).toContain(g);
      await logWorks(page, '[data-testid="guide-body-ai"]', "guide-test-log-ai");
      await shot(page, "ai-tested");
      // the Model picker: one × close
      await page.locator("#guide-ai-model").click();
      const picker = page.getByTestId("model-picker");
      await expect(picker).toBeVisible();
      await expect(picker.getByRole("button", { name: "Close" })).toHaveCount(1);
      await shot(page, "model-picker");
      await picker.getByRole("button", { name: "Close" }).click();
      await expect(picker).toBeHidden();
    });

    test("Dropbox: the format error and a failed test read at 4.5:1, with the log", async ({ page }) => {
      await quiet(page);
      await openConnections(page);
      await page.getByTestId("guide-open-dropbox").click();
      const body = page.getByTestId("guide-body-dropbox");
      await expect(body).toBeVisible();
      const field = body.locator("input").first();
      await field.fill("NOT A KEY");
      await page.waitForTimeout(300);
      await sheetContrast(page, "dropbox");
      await field.fill("");
      await page.locator("#guide-test-dropbox").click();
      await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", /.+/);
      await page.waitForTimeout(400);
      await sheetContrast(page, "dropbox");
      for (const g of await blockGaps(page, "dropbox")) expect([16, 24, 32]).toContain(g);
      await logWorks(page, '[data-testid="guide-body-dropbox"]', "guide-test-log-dropbox");
      await shot(page, "dropbox-tested");
    });

    test("Lyrics keys: Musixmatch and Genius, saved, tested, logged, never under the floating chrome", async ({
      page,
    }) => {
      await quiet(page);
      await openConnections(page);
      await page.locator("#connections-legacy > .fold-head").click();
      for (const p of ["musixmatch", "genius"]) {
        await page
          .locator("#lyrics-sources")
          .getByRole("switch", { name: new RegExp(p, "i") })
          .click();
        const input = page.getByTestId(`guide-field-lyrics-${p}`);
        await input.focus();
        await page.waitForTimeout(500);
        // the field's centre is the field, not a floating button over it
        const hit = await input.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const at = document.elementFromPoint(r.left + 24, r.top + r.height / 2);
          return !!at && (at === el || el.closest(".kfield")!.contains(at));
        });
        expect(hit, `${p} key field covered`).toBe(true);
        await input.fill(`fakefakefake0000fakefakefake${p.length}000`);
        await page.getByTestId(`guide-field-lyrics-${p}-save`).click();
        await page.locator(`#lyrics-test-${p}`).click();
        await expect(page.getByTestId(`lyrics-test-result-${p}`)).toHaveAttribute("data-code", "invalid_key");
        await logWorks(page, "#lyrics-sources", `lyrics-test-log-${p}`);
      }
      const r = await contrastFailures(page, "#lyrics-sources");
      expect(r.out).toEqual([]);
      await shot(page, "lyrics");
    });
  });
}

test.describe("Connections design gate (desktop): a sheet grows from its row", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("each setup sheet's transform-origin is the row's button, kept in the panel", async ({ page }) => {
    await quiet(page);
    await openConnections(page);
    const seen: string[] = [];
    for (const s of ["spotify", "youtube", "dropbox", "ai"]) {
      if (s === "spotify") continue;
      const btn = page.getByTestId(`guide-open-${s}`);
      const b = (await btn.boundingBox())!;
      await btn.click();
      const panel = page.getByTestId(`guide-sheet-${s}`);
      await expect(panel).toBeVisible();
      await page.waitForTimeout(800);
      const o = await panel.evaluate((p) => {
        const r = p.getBoundingClientRect();
        const [x, y] = p.style.transformOrigin.split(" ").map((v) => Number.parseFloat(v));
        return { x: r.left + x!, y: r.top + y!, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });
      expect(Number.isFinite(o.x), `${s}: no transform-origin`).toBe(true);
      // the button's centre, clamped into the panel
      const cx = Math.min(o.right, Math.max(o.left, b.x + b.width / 2));
      const cy = Math.min(o.bottom, Math.max(o.top, b.y + b.height / 2));
      expect(Math.abs(o.x - cx)).toBeLessThan(4);
      expect(Math.abs(o.y - cy)).toBeLessThan(4);
      seen.push(`${Math.round(o.x)},${Math.round(o.y)}`);
      await page.keyboard.press("Escape");
      await expect(panel).toBeHidden();
    }
    expect(new Set(seen).size, `origins ${seen}`).toBeGreaterThan(1);
  });
});
