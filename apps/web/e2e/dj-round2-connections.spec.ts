import { expect, type Page, test } from "@playwright/test";

/**
 * 2026-12 — the DJ tester's round 2 on Settings → Connections and AI: a rejected key never reads "Connected" (F3),
 * every test is a step in the Connection log (F4), the lyrics keys have the shared key field and a test (F5), the
 * model is named one way (F8), and opening a Settings page sends nothing to any AI or provider route (F8, privacy).
 */
/** put together at run time: nothing in this file has the shape of a real key */
const FAKE_KEY = `${["AI", "za"].join("")}${"Fake0".repeat(7)}`;
const FAKE_AI = ["sk", "ant", "fake", "0".repeat(24)].join("-");
const PROVIDER =
  /\/api\/ai\/|\/api\/lyrics|googleapis\.com|anthropic\.com|openai\.com|generativelanguage|openrouter\.ai|musixmatch\.com|genius\.com|api\.spotify\.com|dropboxapi\.com/;

async function quietServer(page: Page) {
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
}
async function openConnections(page: Page) {
  await page.goto("/settings?section=connections");
  await expect(page.getByTestId("connections")).toBeVisible();
  await expect(page.locator('[data-testid^="guide-row-"][data-state="checking"]')).toHaveCount(0, {
    timeout: 30_000,
  });
}

test.describe("DJ round 2: connections say what the last test said", () => {
  test("F8 privacy: opening Settings and its Connections and AI pages calls no AI or provider route", async ({
    page,
  }) => {
    const sent: string[] = [];
    page.on("request", (r) => {
      // (GET /api/ai/quota is this server's status read of the shared allowance: it calls no model)
      if (PROVIDER.test(r.url()) && !/\/api\/ai\/quota$/.test(new URL(r.url()).pathname))
        sent.push(`${r.method()} ${r.url()}`);
    });
    await quietServer(page);
    // a saved AI key and YouTube key: still nothing is asked until the DJ asks
    await page.goto("/settings?section=ai");
    await page.evaluate(
      ([yt]) => localStorage.setItem("tdj-byo-v1", JSON.stringify({ youtubeKey: yt })),
      [FAKE_KEY],
    );
    for (const section of ["general", "ai", "connections", "night", "library"]) {
      await page.goto(`/settings?section=${section}`);
      await expect(page.getByTestId(`settings-pane-${section}`)).toBeVisible();
      await page.waitForTimeout(1500);
    }
    // the idle-time reads of other screens (4 s) would have run by now
    await page.waitForTimeout(5000);
    expect(sent).toEqual([]);
    // and the AI routes themselves were never asked, not even their GET
    expect(sent.filter((u) => /\/api\/ai\/review/.test(u))).toEqual([]);
  });

  test("F3 + F4: a rejected YouTube key reads Key rejected on the row and in the sheet, and the test is logged", async ({
    page,
  }) => {
    await quietServer(page);
    await page.route(/www\.googleapis\.com\/youtube/, (r) =>
      r.fulfill({
        status: 400,
        json: {
          error: {
            code: 400,
            message: "API key not valid. Please pass a valid API key.",
            errors: [{ reason: "badRequest" }],
          },
        },
      }),
    );
    await openConnections(page);
    await page.getByTestId("guide-open-youtube").click();
    const body = page.getByTestId("guide-body-youtube");
    const field = page.getByTestId("guide-field-youtube_key");
    await field.fill(FAKE_KEY);
    await page.getByTestId("guide-field-youtube_key-save").click();
    // saved, never tested: not "Connected"
    await expect(page.getByTestId("guide-row-youtube")).toHaveAttribute("data-state", "untested");
    await page.locator("#guide-test-youtube").click();
    await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", "invalid_key");
    await expect(body.locator("#guide-status-youtube")).toContainText("Key rejected");
    await expect(page.getByTestId("guide-row-youtube")).toHaveAttribute("data-state", "rejected");
    // More options → Show details: the failed test is there, without the key, and Copy log works
    const log = page.locator("#guide-log-youtube");
    if (!(await log.isVisible())) await body.getByText("More options").click();
    await log.getByTestId("conn-log-toggle").click();
    const text = log.getByTestId("conn-log");
    await expect(text).toContainText("test connection");
    await expect(text).toContainText("FAILED");
    await expect(text).not.toContainText(FAKE_KEY);
    await expect(log.getByRole("button", { name: /copy/i })).toBeEnabled();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("guide-row-youtube")).toContainText("Key rejected");
    // a reload keeps it: the status is the last test's, not the session's
    await page.reload();
    await expect(page.getByTestId("guide-row-youtube")).toHaveAttribute("data-state", "rejected");
  });

  test("F3 + F8: a rejected AI key reads Key rejected in Connections and Keys and agents; one model name", async ({
    page,
  }) => {
    await quietServer(page);
    await page.route("**/api/ai/review", (r) =>
      r.request().method() === "POST"
        ? r.fulfill({ status: 401, json: { error: "invalid x-api-key" } })
        : r.fallback(),
    );
    await openConnections(page);
    await page.getByTestId("guide-open-ai").click();
    const body = page.getByTestId("guide-body-ai");
    await page.getByTestId("guide-field-ai_key").fill(FAKE_AI);
    await page.getByTestId("guide-field-ai_key-save").click();
    await page.locator("#guide-test-ai").click();
    await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", "invalid_key");
    await expect(body.locator("#guide-status-ai")).toContainText("Key rejected");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("guide-row-ai")).toHaveAttribute("data-state", "rejected");
    await page.goto("/settings?section=ai");
    const row = page.locator("#model-anthropic");
    await expect(row).toContainText("Key rejected");
    // the model named as the Model row names it: no bare model id beside "Default (…)"
    await expect(row).toContainText("Default (");
  });

  test("F5: a lyrics key has the shared field (dots, eye, ends in, Save) and Test connection", async ({
    page,
  }) => {
    await quietServer(page);
    await page.route("**/api/lyrics", (r) => r.fulfill({ json: { state: "key" } }));
    await openConnections(page);
    await page.locator("#connections-legacy > .fold-head").click();
    await page
      .locator("#lyrics-sources")
      .getByRole("switch", { name: /musixmatch/i })
      .click();
    const input = page.getByTestId("guide-field-lyrics-musixmatch");
    await expect(input).toHaveAttribute("type", "password");
    await input.fill("fakefakefake0000fakefakefake0000");
    await expect(page.getByTestId("guide-field-lyrics-musixmatch-reveal")).toBeVisible();
    await expect(page.getByTestId("guide-field-lyrics-musixmatch-ok")).toContainText("ends in 0000");
    await page.getByTestId("guide-field-lyrics-musixmatch-save").click();
    await expect(page.getByTestId("lyrics-key-status-musixmatch")).toHaveAttribute("data-state", "untested");
    await page.locator("#lyrics-test-musixmatch").click();
    await expect(page.getByTestId("lyrics-test-result-musixmatch")).toHaveAttribute(
      "data-code",
      "invalid_key",
    );
    await expect(page.getByTestId("lyrics-key-status-musixmatch")).toHaveAttribute("data-state", "rejected");
  });
});
