/**
 * 2026-12 design gate (sidebar / Booth): on a desktop a menu opens at its trigger and a centred sheet grows from the
 * control that opened it (lib/sheetOrigin.ts, lib/menuPlace.ts): the sidebar row's ••• menu hangs from the •••, not
 * from the window's edge; the Delete confirm grows from the menu item that asked for it (gone by then); the Booth's
 * More is a popover from its button; the song sheet grows from its row. The destructive red reads at 4.5:1.
 */
import { expect, type Locator, type Page, test } from "@playwright/test";
import { contrastFailures } from "./contrast";

test.describe.configure({ timeout: 180_000 });
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

async function seed(page: Page) {
  await page.goto("/history");
  await page.evaluate(async () => {
    const p = await (await fetch("/featured/golden-double-peak.json")).json();
    const names = ["Night A", "Night B"];
    const now = Date.now();
    const snaps = names.map((title, i) => ({
      id: `seed-${i}`,
      createdAt: new Date(now - i * 60_000).toISOString(),
      title,
      options: p.options,
      playlist: { ...p, id: `seed-night-${i}`, name: title },
      score: p.score?.total ?? 90,
      source: "compose",
    }));
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open("keyval-store");
      req.onupgradeneeded = () => req.result.createObjectStore("keyval");
      req.onsuccess = () => {
        const tx = req.result.transaction("keyval", "readwrite");
        const st = tx.objectStore("keyval");
        st.put(
          snaps.map((s) => s.id),
          "tdj-history-v2:index",
        );
        for (const s of snaps) st.put(s, `tdj-history-v2:${s.id}`);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      };
    });
  });
  await page.reload();
  await expect(page.getByTestId("history-row")).toHaveCount(2, { timeout: 30000 });
}

/** the panel's transform-origin as a page point */
const originOf = (panel: Locator) =>
  panel.evaluate((p) => {
    const r = p.getBoundingClientRect();
    const [x, y] = p.style.transformOrigin.split(" ").map((v) => Number.parseFloat(v));
    return { x: r.left + x!, y: r.top + y!, r: { l: r.left, t: r.top, rt: r.right, b: r.bottom } };
  });
const near = (
  o: { x: number; y: number; r: { l: number; t: number; rt: number; b: number } },
  c: {
    x: number;
    y: number;
  },
) => {
  const cx = Math.min(o.r.rt, Math.max(o.r.l, c.x));
  const cy = Math.min(o.r.b, Math.max(o.r.t, c.y));
  return Math.hypot(o.x - cx, o.y - cy);
};

test("sidebar: the row menu hangs from its •••, Delete reads 4.5:1, the confirm grows from Delete", async ({
  page,
}) => {
  await seed(page);
  const row = page.getByTestId("sidebar-recent-row").filter({ hasText: "Night A" });
  await row.hover();
  const dots = row.getByRole("button", { name: /Night A: actions/ });
  const d = (await dots.boundingBox())!;
  await dots.click();
  const menu = page.locator('.menu[role="menu"]');
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400);
  const m = (await menu.boundingBox())!;
  // (c712e81: a sidebar row's menu is placed from its row — row-wide, inside the sidebar, under the row) it still
  // belongs to its •••: right under it, spanning it, and it grows from it
  const side = (await page.getByTestId("sidebar").boundingBox())!;
  expect(m.x, "inside the sidebar").toBeGreaterThanOrEqual(side.x - 0.5);
  expect(m.x + m.width, "inside the sidebar").toBeLessThanOrEqual(side.x + side.width + 0.5);
  expect(m.x, `menu x ${m.x} spans the trigger ${d.x}`).toBeLessThanOrEqual(d.x);
  expect(m.x + m.width).toBeGreaterThanOrEqual(d.x + d.width);
  expect(m.y).toBeGreaterThanOrEqual(d.y + d.height - 1);
  expect(m.y - (d.y + d.height), "right under its row").toBeLessThan(16);
  const mo = await originOf(menu);
  expect(Math.abs(mo.x - (d.x + d.width / 2)), "the menu grows from its •••").toBeLessThan(3);
  const c = await contrastFailures(page, '.menu[role="menu"]');
  expect(c.out).toEqual([]);
  const del = page.getByTestId("night-menu-delete");
  const b = (await del.boundingBox())!;
  await del.click();
  const sheet = page.getByTestId("delete-nights");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(800);
  const o = await originOf(sheet);
  expect(near(o, { x: b.x + b.width / 2, y: b.y + b.height / 2 }), "Delete confirm origin").toBeLessThan(4);
  // the confirm's white words on the red fill
  const f = await contrastFailures(page, '[data-testid="delete-nights"]');
  expect(f.checked).toBeGreaterThan(0);
  expect(f.out).toEqual([]);
});

test("Booth: More is a popover from its button; the song sheet grows from its row", async ({ page }) => {
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (r) =>
    r.fulfill({ status: 404 }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  const fresh = page.getByTestId("booth-resume").getByRole("button", { name: "Start from the beginning" });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();

  const more = page.getByTestId("booth-more");
  const mb = (await more.boundingBox())!;
  await more.click();
  const pop = page.getByTestId("booth-menu");
  await expect(pop).toBeVisible();
  await expect(pop).toHaveAttribute("role", "menu");
  await page.waitForTimeout(400);
  const p = (await pop.boundingBox())!;
  expect(p.width).toBeLessThan(400);
  // next to its button: its edge within a few px of the button's
  const gapY = p.y >= mb.y + mb.height ? p.y - (mb.y + mb.height) : mb.y - (p.y + p.height);
  expect(gapY, "popover off its button").toBeLessThan(12);
  expect(p.x).toBeLessThanOrEqual(mb.x + mb.width);
  expect(p.x + p.width).toBeGreaterThanOrEqual(mb.x);
  await more.click();
  await expect(pop).toBeHidden();

  const details = page.getByRole("button", { name: /^Details of / }).first();
  await details.scrollIntoViewIfNeeded();
  const db = (await details.boundingBox())!;
  await details.click();
  const sheet = page.locator('[role="dialog"].sheet-panel').last();
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(800);
  const o = await originOf(sheet);
  expect(Number.isFinite(o.x), "song sheet has no origin").toBe(true);
  expect(near(o, { x: db.x + db.width / 2, y: db.y + db.height / 2 }), "song sheet origin").toBeLessThan(4);
});
