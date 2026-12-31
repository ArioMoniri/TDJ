/**
 * 2026-12 (rg12) — the design and DJ gates' twelfth round, checked where they found it:
 *   1. a rehearsal's passed-over songs fold into one line with a disclosure (no stack of 5-line cards);
 *   2. the phone's "Opening plays on the night" toast stays clear of the chip row (Rehearsal);
 *   3. every Mix-sheet stepper half and switch is itself 44 px tall;
 *   4. the sync sheet: the green result ≥ 4.5:1, and no test (nor success) while the code is not a sync code;
 *   5. Now playing never scrolls sideways at 1440, 1180 and 393 px;
 *   6. the Recent row menu shows "Reopen in Compose" whole, inside the sidebar;
 *   7. the gate hook: __tdjBooth.jumpToFirstCortina() / jumpToTanda(n); Break and Moments by name on every profile.
 * Previews and LRCLIB are mocked: no live network.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";

test.describe.configure({ timeout: 240_000 });
const SHOTS = process.env.RG12_SHOTS;
const shot = async (page: Page, n: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${n}.png` });
};

function wav(sec = 30): Buffer {
  const rate = 8000;
  const n = rate * sec;
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++)
    data.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 220 * i) / rate) * 0.2 * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}
const WAV = wav();

const dev = (name: string): BrowserContextOptions => {
  const { defaultBrowserType: _b, ...rest } = devices[name]!;
  return { ...rest, deviceScaleFactor: 1 };
};
const PROFILES: Array<[string, BrowserContextOptions]> = [
  ["desktop", { viewport: { width: 1440, height: 900 } }],
  ["ipad", { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }],
  ["phone", dev("iPhone 15 Pro")],
];

async function quiet(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (r) =>
    r.request().url().includes("json=1")
      ? r.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ url: "https://preview.test/clip.wav" }),
        })
      : r.fulfill({
          status: 200,
          contentType: "audio/wav",
          body: WAV,
          headers: { "access-control-allow-origin": "*" },
        }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("https://lrclib.net/**", (r) => r.fulfill({ status: 404, body: "" }));
  for (const p of ["spotify", "google", "dropbox"])
    await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
}

async function openBooth(page: Page) {
  await quiet(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 150000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 60000 });
  await expect(page.getByTestId("booth-ttc")).not.toHaveAttribute("data-resolving", "1", { timeout: 30000 });
  const fresh = page.getByTestId("booth-resume").getByRole("button", { name: /Start from the beginning/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
}
type Hook = {
  getState: () => {
    state: string;
    planIndex: number;
    started: boolean;
    rehearsal: boolean;
    plan: { items: Array<{ kind: string; tanda: number }> };
  };
  setState: (s: object) => void;
  jumpToFirstCortina: () => number;
  jumpToTanda: (n: number) => number;
};
const hook = <T>(page: Page, f: (b: Hook) => T, arg?: unknown) =>
  page.evaluate(
    ([src, a]) =>
      new Function("b", "a", `return (${src})(b, a)`)(
        (window as unknown as { __tdjBooth: Hook }).__tdjBooth,
        a,
      ),
    [f.toString(), arg] as const,
  ) as Promise<T>;

test.describe("phone Booth", () => {
  test.use(dev("iPhone 15 Pro"));

  test("1 + 2: passed-over songs fold into one line; the opening toast clears the chip row", async ({
    page,
  }) => {
    await openBooth(page);
    expect(await hook(page, (b) => b.getState().rehearsal)).toBe(true);
    await page.getByTestId("booth-start").click();
    const toast = page.getByTestId("toast");
    await expect(toast).toContainText("plays on the night");
    await page.waitForTimeout(600);
    const [tb, chips] = await Promise.all([
      toast.boundingBox(),
      page.locator(".booth-head-row").boundingBox(),
    ]);
    await shot(page, "phone-opening-toast");
    // clear of the chip row: wholly above it or wholly below it
    expect(
      tb!.y + tb!.height <= chips!.y + 1 || tb!.y >= chips!.y + chips!.height - 1,
      JSON.stringify({ tb, chips }),
    ).toBe(true);
    // (the chip the toast used to cover is still pressable where it is)
    const chip = page.locator(".booth-head-row").getByText("Rehearsal", { exact: false }).first();
    if (await chip.isVisible()) {
      const c = (await chip.boundingBox())!;
      const top = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x!, y!)?.closest('[data-testid="toast"]') !== null,
        [c.x + c.width / 2, c.y + c.height / 2],
      );
      expect(top).toBe(false);
    }

    // 1: three passed-over songs as the engine words them → one line, the list behind a disclosure
    await hook(page, (b) =>
      b.setState({
        banners: [3, 5, 8].map((i) => ({
          key: `missing-${i}`,
          text: `Song ${i} is passed over: the rehearsal has no 30 s clip of this song. The night moves on to the next song.`,
        })),
      }),
    );
    const banners = page.getByTestId("booth-banners");
    await expect(banners.locator(".booth-banner")).toHaveCount(1);
    const line = banners.locator('[data-key="missing-group"]');
    await expect(line.locator("summary")).toContainText("3 songs have no clip: they'll be passed over");
    const h = (await line.boundingBox())!.height;
    expect(h).toBeLessThanOrEqual(64);
    await shot(page, "phone-passed-folded");
    await line.locator("summary").click();
    await expect(line.locator("li")).toHaveCount(3);
    await expect(line.locator("li").first()).toBeVisible();
    await shot(page, "phone-passed-open");
    await line.getByRole("button", { name: "Dismiss" }).click();
    await expect(banners).toHaveCount(0);
  });

  test("3: the Mix sheet's steppers and switches are 44 px tall boxes", async ({ page }) => {
    await openBooth(page);
    await page.getByTestId("booth-more").click();
    await page.getByTestId("booth-menu").getByRole("menuitem", { name: /^Mix/ }).click();
    const sheet = page.getByTestId("booth-levels-sheet");
    await expect(sheet).toBeVisible();
    await page.waitForTimeout(700);
    await shot(page, "phone-mix");
    const small = await sheet.evaluate((s) =>
      [...s.querySelectorAll<HTMLElement>(".stepper button, .switch")]
        .filter((e) => e.offsetParent !== null)
        .map((e) => {
          const r = e.getBoundingClientRect();
          return { c: e.className, w: Math.round(r.width), h: Math.round(r.height) };
        })
        .filter((r) => r.w < 44 || r.h < 44),
    );
    expect(small).toEqual([]);
    expect(await sheet.locator(".stepper button, .switch").count()).toBeGreaterThan(0);
  });
});

for (const [name, use] of PROFILES) {
  test(`7 (${name}): the gate hook jumps to the first cortina and to a tanda; Break and Moments by name`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext(use);
    const page = await ctx.newPage();
    await openBooth(page);
    const c = await hook(page, (b) => b.jumpToFirstCortina());
    expect(c).toBeGreaterThan(0);
    expect(
      await hook(page, (b) => [
        b.getState().planIndex,
        b.getState().plan.items[b.getState().planIndex]!.kind,
      ]),
    ).toEqual([c, "cortina"]);
    const t2 = await hook(page, (b) => b.jumpToTanda(2));
    expect(await hook(page, (b) => b.getState().plan.items[b.getState().planIndex]!)).toMatchObject({
      kind: "track",
      tanda: 2,
    });
    expect(t2).toBeGreaterThan(c);
    expect(await hook(page, (b) => b.jumpToTanda(999))).toBe(-1);
    if (name === "phone") {
      await page.getByTestId("booth-more").click();
      const menu = page.getByTestId("booth-menu");
      await expect(menu.getByRole("menuitem", { name: "Break" })).toBeVisible();
      // r4b: Moments opens its own sheet (Break and Birthday vals), never the Break sheet itself
      await menu.getByRole("menuitem", { name: "Moments" }).click();
      const moments = page.getByTestId("booth-moments-sheet");
      await expect(moments).toBeVisible();
      await expect(moments.getByRole("button", { name: "Break" })).toBeVisible();
      await expect(moments.getByRole("button", { name: "Birthday vals" })).toBeVisible();
      await expect(page.getByTestId("booth-break-sheet")).toHaveCount(0);
    } else {
      await expect(page.getByRole("group", { name: "Moments" })).toBeVisible();
      await expect(
        page.getByRole("group", { name: "Moments" }).getByRole("button", { name: "Break" }),
      ).toHaveCount(1);
    }
    await ctx.close();
  });
}

for (const [name, use] of PROFILES) {
  test(`5 (${name}): Now playing never scrolls sideways`, async ({ browser }) => {
    const ctx = await browser.newContext(use);
    const page = await ctx.newPage();
    await openBooth(page);
    await page.getByTestId("booth-now-full").click();
    const view = page.getByTestId("now-view");
    await expect(view).toBeVisible();
    await page.waitForTimeout(1200);
    const m = await page.evaluate(() => {
      const v = document.querySelector<HTMLElement>('[data-testid="now-view"]')!;
      return {
        inner: innerWidth,
        doc: document.documentElement.scrollWidth,
        view: v.scrollWidth,
        viewW: v.clientWidth,
      };
    });
    expect(m.doc, JSON.stringify(m)).toBeLessThanOrEqual(m.inner);
    expect(m.view, JSON.stringify(m)).toBeLessThanOrEqual(m.viewW);
    await shot(page, `now-${name}`);
    await ctx.close();
  });
}

test.describe("desktop 1440", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("4: the sync sheet tests only a valid code; its green result reads at 4.5:1", async ({ page }) => {
    await quiet(page);
    await page.route("**/api/sync**", (r) => r.fulfill({ status: 200, json: { ok: true } }));
    await page.goto("/settings?section=connections");
    await expect(page.getByTestId("connections")).toBeVisible();
    await page.getByTestId("guide-open-sync").click();
    const field = page.getByTestId("guide-field-sync");
    await field.fill("not-a-code");
    await expect(page.getByTestId("guide-field-sync-error")).toContainText("That is not a sync code");
    await expect(page.locator("#guide-test-sync")).toBeDisabled();
    await expect(page.getByTestId("guide-test-result")).toHaveText("");
    await field.fill("");
    await page.locator("#guide-test-sync").click();
    const res = page.getByTestId("guide-test-result");
    await expect(res).toContainText("The sync server answers.");
    const c = await res.evaluate((e) => getComputedStyle(e).color);
    expect(c).toBe("rgb(26, 127, 55)");
    await shot(page, "sync-ok");
    // an invalid code typed after a success takes the success away
    await field.fill("tango-nope");
    await expect(res).toHaveText("");
  });

  test("6: the Recent row menu shows every label whole, inside the sidebar", async ({ page }) => {
    await quiet(page);
    await page.goto("/history");
    await page.evaluate(async () => {
      const p = await (await fetch("/featured/golden-double-peak.json")).json();
      const s = {
        id: "rg12-0",
        createdAt: new Date().toISOString(),
        title: "Night A",
        options: p.options,
        playlist: { ...p, id: "rg12-night-0", name: "Night A" },
        score: p.score?.total ?? 90,
        source: "compose",
      };
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("keyval-store");
        req.onupgradeneeded = () => req.result.createObjectStore("keyval");
        req.onsuccess = () => {
          const tx = req.result.transaction("keyval", "readwrite");
          tx.objectStore("keyval").put([s.id], "tdj-history-v2:index");
          tx.objectStore("keyval").put(s, `tdj-history-v2:${s.id}`);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
      });
    });
    await page.reload();
    const row = page.getByTestId("sidebar-recent-row").first();
    await expect(row).toBeVisible({ timeout: 30000 });
    await row.hover();
    await page.getByTestId("sidebar-recent-more").first().getByRole("button").click();
    const menu = page.getByTestId("sidebar-row-menu");
    await expect(menu).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, "recent-menu");
    const r = await menu.evaluate((m) => {
      const side = document.querySelector(".side-aside")!.getBoundingClientRect();
      const b = m.getBoundingClientRect();
      const cut = [...m.querySelectorAll<HTMLElement>(".menu-item, .menu-item *")]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.textContent);
      return { inside: b.left >= side.left - 1 && b.right <= side.right + 1, cut };
    });
    expect(r).toEqual({ inside: true, cut: [] });
    await expect(menu.getByRole("menuitem", { name: "Reopen in Compose" })).toBeVisible();
  });
});

test("6: the dark Transition editor — disabled Rise / Blend at ≥ 3:1, Audition at the 10 px radius", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "dark" });
  await openBooth(page);
  // the transition into La Cumparsita: Rise and Blend are off there (it plays whole)
  const gap = page.locator('[data-testid="booth-gap"]').last();
  await gap.scrollIntoViewIfNeeded();
  await gap.click();
  const ed = page.getByTestId("booth-transition-sheet");
  await expect(ed).toBeVisible();
  await page.waitForTimeout(600);
  await shot(page, "trx-dark");
  const r = await ed.evaluate(() => {
    const rgb = (s: string) => (s.match(/[\d.]+/g) ?? []).map(Number);
    const lum = ([r, g, b]: number[]) =>
      [r!, g!, b!]
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i]!, 0);
    const out: Record<string, number | string> = {};
    for (const id of ["rise", "blend"]) {
      const b = document.querySelector<HTMLButtonElement>(`[data-testid="booth-tr-preset-${id}"]`)!;
      const c = getComputedStyle(b);
      const fg = lum(rgb(c.color));
      const bg = lum(rgb(c.backgroundColor));
      out[id] = `${b.disabled}:${c.opacity}:${(Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)}`;
    }
    out.audition = getComputedStyle(
      document.querySelector('[data-testid="booth-tr-audition"]')!,
    ).borderRadius;
    return out;
  });
  for (const id of ["rise", "blend"]) {
    const [dis, op, ratio] = String(r[id]).split(":");
    expect(dis).toBe("true");
    expect(op).toBe("1");
    expect(Number(ratio), id).toBeGreaterThanOrEqual(3);
  }
  expect(r.audition).toBe("10px");
});
