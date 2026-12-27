/**
 * 2026-12 — the full-screen Now Playing (components/player/NowPlayingScreen.tsx): it opens from the mini player's
 * cover and folds back with the chevron, Escape or a swipe down — and neither changes what plays: the position
 * keeps advancing through open and close, and the song stays the same.
 */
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

async function mock(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (route) => {
    if (route.request().url().includes("json=1"))
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ url: "https://preview.test/clip.wav" }),
      });
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? "");
    const base = { "access-control-allow-origin": "*", "accept-ranges": "bytes" };
    if (!range) return route.fulfill({ status: 200, contentType: "audio/wav", body: WAV, headers: base });
    const from = Number(range[1]);
    const to = range[2] ? Math.min(Number(range[2]), WAV.length - 1) : WAV.length - 1;
    return route.fulfill({
      status: 206,
      contentType: "audio/wav",
      body: WAV.subarray(from, to + 1),
      headers: { ...base, "content-range": `bytes ${from}-${to}/${WAV.length}` },
    });
  });
  await page.route(/\/api\/spotify\/me/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"hosted":false,"user":null}' }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route(/\/api\/resolve$/, async (route) => {
    const body = JSON.parse(route.request().postData() ?? "{}") as { title?: string };
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        candidates: [
          {
            provider: "deezer",
            id: `dz-${(body.title ?? "x").length}`,
            title: body.title,
            artist: "",
            previewUrl: "https://preview.test/clip.wav",
            confidence: 0.9,
          },
        ],
        suggestions: {},
      }),
    });
  });
}

const position = (page: Page) =>
  page.evaluate(() => (document.querySelector("audio") as HTMLAudioElement | null)?.currentTime ?? 0);

test("Now Playing opens from the mini player and folds back without touching playback", async ({ page }) => {
  await mock(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.locator("#tanda-3 li[data-song]").nth(1).getByTestId("row-play").click();
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");
  const title = (await page.getByTestId("mini-title").textContent()) ?? "";
  await expect.poll(() => position(page), { timeout: 15000 }).toBeGreaterThan(0.3);

  // open: the same song, still playing, and the position keeps moving
  const before = await position(page);
  await page.getByTestId("mini-cover").click();
  const np = page.getByTestId("now-playing");
  await expect(np).toBeVisible();
  await expect(np.getByTestId("np-title")).toHaveText(title);
  await expect(np.getByTestId("np-toggle")).toHaveAttribute("data-playing", "true");
  await expect.poll(() => position(page), { timeout: 10000 }).toBeGreaterThan(before + 0.5);
  // touch targets
  for (const id of ["np-close", "np-toggle", "np-prev", "np-next", "np-fav", "np-more", "np-lyric-preview"]) {
    // (sizes at rest: the screen rises with a scale, so a box read mid-entrance is smaller)
    await expect
      .poll(
        async () => {
          const b = await np.getByTestId(id).boundingBox();
          return !!b && b.width >= 44 && b.height >= 44;
        },
        { message: id, timeout: 5000 },
      )
      .toBe(true);
  }
  // close with the chevron: still playing, still advancing
  const mid = await position(page);
  await np.getByTestId("np-close").click();
  await expect(page.getByTestId("now-playing")).toHaveCount(0);
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");
  await expect(page.getByTestId("mini-title")).toHaveText(title);
  await expect.poll(() => position(page), { timeout: 10000 }).toBeGreaterThan(mid + 0.5);

  // Escape closes too
  await page.getByTestId("mini-cover").click();
  await expect(page.getByTestId("now-playing")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("now-playing")).toHaveCount(0);
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");

  // a swipe down on the artwork dismisses it
  await page.getByTestId("mini-cover").click();
  await expect(page.getByTestId("now-playing")).toBeVisible();
  await page.waitForTimeout(800); // the morph settles
  const art = await page.getByTestId("np-art").boundingBox();
  if (!art) throw new Error("no artwork");
  const x = art.x + art.width / 2;
  const y = art.y + 20;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(x, y + i * 40);
    await page.waitForTimeout(16);
  }
  await page.mouse.up();
  await expect(page.getByTestId("now-playing")).toHaveCount(0);
  const after = await position(page);
  await expect.poll(() => position(page), { timeout: 10000 }).toBeGreaterThan(after + 0.3);
});
