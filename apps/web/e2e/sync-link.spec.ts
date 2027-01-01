/**
 * docs/SYNC.md, linking devices: browser contexts as devices, through the real /api/sync.
 *
 * - "Link another device" shows a QR code and a link; a phone that opens the link lands on Settings → Sync, sees the
 *   library (its nights, its devices) next to its own nights, and joins only after it says so. The code is in the
 *   link's fragment: no request any device makes carries it.
 * - joining can keep both sides' nights (the default) or only the library's;
 * - a code that opens nothing says so instead of starting an empty library silently; a code typed wrong says what
 *   is wrong with it;
 * - removing a device changes the code: the devices that stay follow by themselves, the removed one is told and
 *   keeps its nights;
 * - offline, Settings says so and counts what is waiting.
 */
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";
import { hydrated } from "./hydration";

test.describe.configure({ timeout: 240_000 });

async function seed(page: Page, titles: string[], prefix: string) {
  await page.goto("/history");
  await page.evaluate(
    async ({ titles, prefix }) => {
      const p = await (await fetch("/featured/golden-double-peak.json")).json();
      const now = Date.now();
      const snaps = titles.map((title, i) => ({
        id: `${prefix}-${i}`,
        createdAt: new Date(now - i * 60_000).toISOString(),
        title,
        options: p.options,
        playlist: { ...p, id: `${prefix}-night-${i}`, name: title },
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
    },
    { titles, prefix },
  );
  await page.reload();
  await expect(page.getByTestId("history-row")).toHaveCount(titles.length, { timeout: 30000 });
}

interface Device {
  ctx: BrowserContext;
  page: Page;
  /** everything this device sent anywhere: URL, headers and body of every request */
  sent: string[];
}
async function device(browser: Browser, phone = false): Promise<Device> {
  const ctx = await browser.newContext(
    phone
      ? { viewport: { width: 393, height: 852 }, hasTouch: true, isMobile: true }
      : { viewport: { width: 1440, height: 900 } },
  );
  const page = await ctx.newPage();
  const sent: string[] = [];
  page.on("request", (r) => {
    sent.push(`${r.method()} ${r.url()}\n${JSON.stringify(r.headers())}\n${r.postData() ?? ""}`);
  });
  return { ctx, page, sent };
}

const status = (page: Page) => page.getByTestId("sync-status");
const synced = (page: Page) => expect(status(page)).toHaveAttribute("data-status", "ok", { timeout: 30000 });

async function syncNow(page: Page) {
  await page.goto("/settings#settings-sync");
  await expect(status(page)).toBeVisible({ timeout: 30000 });
  await page.getByTestId("sync-now").click();
  await synced(page);
}

/** turn sync on, and read the link and the code from Link another device */
async function turnOn(page: Page): Promise<{ code: string; link: string }> {
  await page.goto("/settings#settings-sync");
  await (await hydrated(page.getByTestId("sync-start"))).click();
  const sheet = page.getByTestId("sync-link-sheet");
  await expect(sheet.getByTestId("qr-code")).toBeVisible();
  const link = (await sheet.getByTestId("sync-link").textContent())!.trim();
  await sheet.getByTestId("sync-code-disclosure").click();
  const code = (await sheet.getByTestId("sync-code").innerText()).trim();
  await page.keyboard.press("Escape");
  await synced(page);
  return { code, link };
}

/** the code this device is linked with now */
async function currentCode(page: Page): Promise<string> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("tdj-sync-v1") ?? "{}").code ?? "");
}

async function joinWithCode(page: Page, code: string) {
  await page.goto("/settings#settings-sync");
  await hydrated(page.getByTestId("sync-join-input"));
  await page.getByTestId("sync-join-input").fill(code);
  await page.getByTestId("sync-join").click();
  await expect(page.getByTestId("sync-preview-state")).toHaveAttribute("data-state", "found", {
    timeout: 30000,
  });
  await page.getByTestId("sync-join-confirm").click();
  await synced(page);
}

const titles = async (page: Page) => (await page.getByTestId("history-row").allInnerTexts()).join(" | ");

test("a phone opens the link: it sees the library, asks, joins, and both sides keep their nights", async ({
  browser,
}) => {
  const mac = await device(browser);
  const phone = await device(browser, true);
  await seed(mac.page, ["Viernes en casa", "Sábado largo"], "mac");
  await seed(phone.page, ["Milonga del barrio"], "phone");

  const { code, link } = await turnOn(mac.page);
  expect(code).toMatch(/^tango(-[0-9a-z]{4}){7}$/);
  // the web link: the code is its fragment, and nothing else of the address holds it
  const u = new URL(link);
  expect(u.pathname + u.search).toBe("/settings");
  expect(u.hash).toBe(`#sync=${code}`);

  // the phone "scans" it: the link opens Settings on Sync, with the library to join
  await phone.page.goto(u.pathname + u.hash);
  const state = phone.page.getByTestId("sync-preview-state");
  await expect(state).toHaveAttribute("data-state", "found", { timeout: 30000 });
  await expect(phone.page.getByTestId("sync-preview-library")).toContainText("2 nights · 1 device");
  await expect(phone.page.getByTestId("sync-preview-library")).toContainText("Chrome");
  await expect(phone.page.getByTestId("sync-preview-here")).toContainText("1 night");
  // the code left the address at once (it does not stay in the history or a screenshot of the address bar)
  expect(phone.page.url()).not.toContain("tango");
  expect(phone.page.url()).toContain("#settings-sync");
  // nothing is joined until the DJ says so
  expect(await currentCode(phone.page)).toBe("");
  await phone.page.getByTestId("sync-join-confirm").click();
  await synced(phone.page);
  await expect(phone.page.getByTestId("sync-devices").locator(".cell")).toHaveCount(2);

  await phone.page.goto("/history");
  await expect(phone.page.getByTestId("history-row")).toHaveCount(3, { timeout: 30000 });
  await syncNow(mac.page);
  await expect(mac.page.getByTestId("sync-devices").locator(".cell")).toHaveCount(2);
  await mac.page.goto("/history");
  await expect(mac.page.getByTestId("history-row")).toHaveCount(3, { timeout: 30000 });
  expect(await titles(mac.page)).toContain("Milonga del barrio");

  // opening the same link again does not ask again
  await phone.page.goto(u.pathname + u.hash);
  await expect(phone.page.getByText("already linked")).toBeVisible();
  await expect(phone.page.getByTestId("sync-join-preview")).toHaveCount(0);

  // no request either device made carries the code, in any spelling: not a URL, a header or a body
  const bare = code.replace(/^tango-/, "").replace(/-/g, "");
  for (const d of [mac, phone]) {
    expect(d.sent.length).toBeGreaterThan(5);
    for (const r of d.sent) {
      const low = r.toLowerCase();
      expect(low).not.toContain(code);
      expect(low).not.toContain(bare);
      expect(low).not.toContain("sync=tango");
    }
  }
  await mac.ctx.close();
  await phone.ctx.close();
});

test("joining with only the library's nights; a code that opens nothing; a code typed wrong", async ({
  browser,
}) => {
  const mac = await device(browser);
  const other = await device(browser);
  await seed(mac.page, ["Viernes en casa", "Sábado largo"], "mac");
  await seed(other.page, ["Solo aquí"], "other");
  const { code } = await turnOn(mac.page);

  await other.page.goto("/settings#settings-sync");
  const input = other.page.getByTestId("sync-join-input");
  const hint = other.page.getByTestId("sync-join-hint");
  await hydrated(input);
  // typed without the prefix, in capitals, without dashes: shown as a code, with how much is missing
  await input.pressSequentially(
    code
      .replace(/^tango-/, "")
      .replace(/-/g, "")
      .toUpperCase()
      .slice(0, 9),
  );
  // (DJ round 5: "tango-" is fixed text beside the field; the field holds the body)
  await expect(other.page.getByTestId("sync-join-prefix")).toHaveText("tango-");
  await expect(input).toHaveValue(code.slice("tango-".length, "tango-xxxx-xxxx-x".length));
  await expect(other.page.getByTestId("sync-join")).toBeDisabled();
  await expect(hint).toHaveText("19 more characters");
  // a letter no code has
  await input.fill("tango-u");
  await expect(hint).toContainText("no u");
  // the whole code with its last character wrong: refused before anything is asked of the server
  await input.fill(code.replace(/.$/, (ch) => (ch === "0" ? "1" : "0")));
  await expect(hint).toContainText("One character is off");
  // (DJ round 5: Join waits for a valid code)
  await expect(other.page.getByTestId("sync-join")).toBeDisabled();
  await expect(other.page.getByTestId("sync-join-preview")).toHaveCount(0);
  await expect(other.page.getByTestId("sync-start")).toBeVisible();

  // a well-formed code nobody made: the look says there is no library, and closing it joins nothing
  await input.fill("tango-0000-0000-0000-0000-0000-0000-0000");
  await other.page.getByTestId("sync-join").click();
  await expect(other.page.getByTestId("sync-preview-state")).toHaveAttribute("data-state", "empty", {
    timeout: 30000,
  });
  await expect(other.page.getByTestId("sync-join-confirm")).toHaveCount(0);
  await other.page.keyboard.press("Escape");
  await expect(other.page.getByTestId("sync-start")).toBeVisible();
  expect(await currentCode(other.page)).toBe("");

  // the real code, pasted as the link: only the library's nights (asked twice)
  await input.fill(`https://tdj.example.org/settings#sync=${code.toUpperCase()}`);
  await expect(input).toHaveValue(code.slice("tango-".length));
  await other.page.getByTestId("sync-join").click();
  await expect(other.page.getByTestId("sync-preview-state")).toHaveAttribute("data-state", "found", {
    timeout: 30000,
  });
  const replace = other.page.locator("#sync-join-replace");
  await replace.click();
  await expect(replace).toContainText("1 night leaves this device");
  expect(await currentCode(other.page)).toBe("");
  await replace.click();
  await synced(other.page);
  await other.page.goto("/history");
  await expect(other.page.getByTestId("history-row")).toHaveCount(2, { timeout: 30000 });
  expect(await titles(other.page)).not.toContain("Solo aquí");

  // the library did not get that night, and lost none of its own
  await syncNow(mac.page);
  await mac.page.goto("/history");
  await expect(mac.page.getByTestId("history-row")).toHaveCount(2);
  expect(await titles(mac.page)).not.toContain("Solo aquí");
  await mac.ctx.close();
  await other.ctx.close();
});

test("removing a device changes the code: the others follow by themselves, the removed one keeps its nights", async ({
  browser,
}) => {
  const mac = await device(browser);
  const ipad = await device(browser);
  const lost = await device(browser, true);
  await seed(mac.page, ["Viernes en casa"], "mac");
  const { code } = await turnOn(mac.page);

  // each device gets a name, so the list reads like the DJ's own
  await joinWithCode(ipad.page, code);
  await ipad.page.getByTestId("sync-device-self").click();
  await ipad.page.getByTestId("sync-device-name").fill("Booth iPad");
  await ipad.page.getByTestId("sync-device-save").click();
  await expect(ipad.page.getByTestId("sync-device-self")).toContainText("Booth iPad", { timeout: 30000 });
  await ipad.page.keyboard.press("Escape");
  await joinWithCode(lost.page, code);
  await lost.page.getByTestId("sync-device-self").click();
  await lost.page.getByTestId("sync-device-name").fill("Old phone");
  await lost.page.getByTestId("sync-device-save").click();
  await expect(lost.page.getByTestId("sync-device-self")).toContainText("Old phone", { timeout: 30000 });
  await lost.page.keyboard.press("Escape");

  // the Mac removes the old phone (asked twice)
  await syncNow(mac.page);
  const row = mac.page.getByTestId("sync-device").filter({ hasText: "Old phone" });
  await expect(row).toBeVisible();
  await row.click();
  const remove = mac.page.locator("#sync-device-remove");
  await remove.click();
  await expect(remove).toContainText("change the code");
  await remove.click();
  await expect(mac.page.getByText("Removed. Your other devices follow by themselves.")).toBeVisible({
    timeout: 30000,
  });
  await synced(mac.page);
  const next = await currentCode(mac.page);
  expect(next).toMatch(/^tango(-[0-9a-z]{4}){7}$/);
  expect(next).not.toBe(code);
  await expect(mac.page.getByTestId("sync-devices")).not.toContainText("Old phone");

  // the iPad was never touched: its next sync finds the new code left for it, and it carries on
  await ipad.page.goto("/settings#settings-sync");
  await expect(status(ipad.page)).toBeVisible({ timeout: 30000 });
  await ipad.page.getByTestId("sync-now").click();
  await expect.poll(() => currentCode(ipad.page), { timeout: 30000 }).toBe(next);
  await synced(ipad.page);
  await expect(ipad.page.getByText("This device followed it")).toBeVisible();
  await expect(ipad.page.getByTestId("sync-devices")).not.toContainText("Old phone");

  // the Mac lists the iPad again, on the new code
  await syncNow(mac.page);
  await expect(mac.page.getByTestId("sync-devices")).toContainText("Booth iPad");

  // the removed phone: told the code changed, not given the new one, and it keeps what it had
  await lost.page.goto("/settings#settings-sync");
  await expect(status(lost.page)).toBeVisible({ timeout: 30000 });
  await lost.page.getByTestId("sync-now").click();
  await expect(status(lost.page)).toHaveAttribute("data-status", "replaced", { timeout: 30000 });
  await expect(status(lost.page)).toContainText("changed on another device");
  expect(await currentCode(lost.page)).toBe(code);
  await expect(lost.page.getByTestId("sync-join-input")).toBeVisible();
  await lost.page.goto("/history");
  await expect(lost.page.getByTestId("history-row")).toHaveCount(1, { timeout: 30000 });

  // with the new code from the Mac it can be linked again
  await lost.page.goto("/settings#settings-sync");
  await lost.page.getByTestId("sync-join-input").fill(next);
  await lost.page.getByTestId("sync-join").click();
  await lost.page.getByTestId("sync-join-confirm").click();
  await synced(lost.page);
  for (const d of [mac, ipad, lost]) await d.ctx.close();
});

test("offline: Settings says so, counts what is waiting, and sends it when the network is back", async ({
  browser,
}) => {
  const mac = await device(browser);
  await seed(mac.page, ["Viernes en casa"], "mac");
  await turnOn(mac.page);
  await mac.ctx.setOffline(true);
  // a change made offline (this device's name is part of the library's device list)
  await mac.page.getByTestId("sync-device-self").click();
  await mac.page.getByTestId("sync-device-name").fill("Mac at the milonga");
  await mac.page.getByTestId("sync-device-save").click();
  await mac.page.keyboard.press("Escape");
  await expect(status(mac.page)).toHaveAttribute("data-status", "error", { timeout: 30000 });
  await expect(status(mac.page)).toContainText("Offline. Changes are kept on this device");
  await expect(mac.page.getByTestId("sync-pending")).toHaveText("1 change waiting to be sent");
  await expect(mac.page.getByTestId("sync-now")).toHaveText("Try again");
  // a code cannot be changed while the old one cannot be retired
  await mac.page.locator("#sync-reset").click();
  await mac.page.locator("#sync-reset").click();
  await expect(mac.page.getByText("The code can only be changed while")).toBeVisible({ timeout: 30000 });
  await mac.ctx.setOffline(false);
  await mac.page.getByTestId("sync-now").click();
  await synced(mac.page);
  await expect(mac.page.getByTestId("sync-pending")).toHaveCount(0);
  await expect(mac.page.getByTestId("sync-now")).toHaveText("Sync now");
  await mac.ctx.close();
});
