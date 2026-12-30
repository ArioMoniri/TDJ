/**
 * 2026-12 (DJ test): at 393 px the Booth's phone bar cut the title's first letter ("orazón") and the artist
 * ("Carl…"), the header chips ran off the right edge ("This device" cut); at 1180 px the queue rows clipped their
 * text on the left ("arlos Di Sarli · 1940"). No text box in the queue, the bar or the header chips may start
 * before its container or end past it unless it ellipsises; Rehearsal marks the opening as passed over.
 */
import { writeFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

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

async function openAndStart(page: Page) {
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
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  const fresh = page
    .getByTestId("booth-resume")
    .getByRole("button", { name: /Start from the beginning|Baştan/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
  await page.getByTestId("booth-start").click();
  await page.waitForTimeout(2500);
}

/** text boxes inside `scope` that start left of, or end right of, their clipping container without an ellipsis */
const clipped = (page: Page, scope: string) =>
  page.evaluate((scope) => {
    const out: string[] = [];
    for (const root of document.querySelectorAll<HTMLElement>(scope)) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = (n.textContent ?? "").trim();
        const el = n.parentElement;
        if (!text || !el || el.closest("[aria-hidden='true'], .sr-only, [data-marquee]")) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const r = range.getBoundingClientRect();
        if (!r.width) continue;
        // the nearest ancestor that clips
        let c: HTMLElement | null = el;
        while (c && c !== root.parentElement) {
          const s = getComputedStyle(c);
          if (s.overflowX !== "visible" || s.overflow !== "visible") break;
          c = c.parentElement;
        }
        const box = (c ?? root).getBoundingClientRect();
        let ellipsis = false;
        for (let a: HTMLElement | null = el; a && a !== c?.parentElement; a = a.parentElement)
          if (getComputedStyle(a).textOverflow === "ellipsis") ellipsis = true;
        if (r.left < box.left - 1) out.push(`left: "${text}" (${Math.round(box.left - r.left)} px)`);
        else if (!ellipsis && r.right > box.right + 1 && (c?.scrollWidth ?? 0) > (c?.clientWidth ?? 0))
          out.push(`right: "${text}" (${Math.round(r.right - box.right)} px)`);
      }
    }
    return out;
  }, scope);

/** elements in `scope` whose box runs past the viewport's right edge without a scroller */
const offScreen = (page: Page, scope: string) =>
  page.evaluate((scope) => {
    const out: string[] = [];
    const vw = document.documentElement.clientWidth;
    for (const root of document.querySelectorAll<HTMLElement>(scope))
      for (const el of root.querySelectorAll<HTMLElement>("button, a, [role='button']")) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        let p: HTMLElement | null = el.parentElement;
        let scrolls = false;
        while (p) {
          const s = getComputedStyle(p);
          if (/(auto|scroll)/.test(s.overflowX) && p.scrollWidth > p.clientWidth) scrolls = true;
          p = p.parentElement;
        }
        if (!scrolls && r.right > vw + 1)
          out.push(`${el.textContent?.trim()} ends at ${Math.round(r.right)}`);
      }
    return out;
  }, scope);

for (const [w, h] of [
  [393, 852],
  [1180, 820],
] as const) {
  test(`Booth at ${w}: no clipped text in the queue, the bar and the header`, async ({ browser }, info) => {
    test.setTimeout(240_000);
    // a touch screen (an iPhone, an iPad): no hover, so cut labels are not revealed by a pointer
    const ctx = await browser.newContext({
      viewport: { width: w, height: h },
      isMobile: true,
      hasTouch: true,
      deviceScaleFactor: 1,
    });
    const page = await ctx.newPage();
    await openAndStart(page);
    const shot = await page.screenshot();
    writeFileSync(info.outputPath(`booth-${w}.png`), shot);
    // sampled over a few seconds: a touch screen's labels must not be caught mid-slide either
    for (let k = 0; k < 4; k++) {
      const queue = await clipped(page, ".booth-row");
      expect(queue, "queue rows").toEqual([]);
      await page.waitForTimeout(1500);
    }
    // the phone bar: the song's title and artist are readable from their first letter
    const now = page.getByTestId("booth-strip-now");
    if (w < 600 && (await now.isVisible())) {
      const room = await now.locator(".booth-strip-now-t").evaluate((e) => e.getBoundingClientRect().width);
      expect(room, "the title's room in the phone bar").toBeGreaterThanOrEqual(70);
      expect(await page.getByTestId("booth-strip-title").getAttribute("data-overflow")).toBe("0");
    }
    expect(await offScreen(page, ".booth-head, [data-testid='booth-head-chips']"), "header chips").toEqual(
      [],
    );
    // the opening a rehearsal passes over is marked so, never listed as next
    const opening = page.locator(".booth-row[data-rehearsal-skip]");
    if (await opening.count()) {
      await expect(page.getByTestId("booth-next-opening")).toHaveCount(0);
      expect(await page.getByTestId("booth-next").getAttribute("data-next")).not.toBe("0");
    }
    await ctx.close();
  });
}
