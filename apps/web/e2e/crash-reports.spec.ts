import { expect, test } from "@playwright/test";

/**
 * Crash reports stay on the device (lib/crash/log.ts): an error nothing caught shows under Settings → About with
 * Copy, Report on GitHub and Clear; nothing is requested from any server because of it; secrets never reach the log.
 */
test("an uncaught error is recorded on the device, redacted, and can be cleared", async ({ page }) => {
  const outside: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (u.hostname !== "localhost" && u.hostname !== "127.0.0.1") outside.push(r.url());
  });
  await page.goto("/settings#settings-crash");
  const group = page.getByTestId("crash-reports");
  await expect(group).toBeVisible();
  await expect(page.getByTestId("crash-copy")).toHaveCount(0);
  const before = outside.length;

  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error(
        "e2e failure at https://api.example.com/v1/me?access_token=SECRET123 for dj@example.com",
      );
    });
    void Promise.reject(new Error("e2e rejection"));
  });

  await expect(page.getByTestId("crash-copy")).toBeVisible();
  await expect(page.getByTestId("crash-count")).toContainText("2");
  const stored = await page.evaluate(() => localStorage.getItem("tdj-crashes") ?? "");
  expect(stored).toContain("e2e failure at https://api.example.com/v1/me");
  expect(stored).toContain("e2e rejection");
  expect(stored).not.toMatch(/SECRET123|dj@example/);
  const href = await page.getByTestId("crash-github").getAttribute("href");
  expect(href).toContain("/issues/new?");
  expect(href).not.toContain("SECRET123");
  // recording sends nothing anywhere
  expect(outside.slice(before)).toEqual([]);

  for (const id of ["crash-copy", "crash-github", "crash-clear"]) {
    const box = await page.getByTestId(id).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  await page.getByTestId("crash-clear").click();
  await expect(page.getByTestId("crash-copy")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("tdj-crashes"))).toBeNull();
});
