/**
 * 2026-12 (the owner: "all the features ... which were in now playing page are now not shown — that should not
 * happen"): every element the earlier views showed — the mini card's status line, the Booth's Now Playing, Song
 * details — is on the full-screen Now Playing, visible without a tap where it was visible before (Up Next, the
 * lyric line, the place in the tanda, the source), the rest one tap away (••• , (i), the tabs, the bottom row).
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

test("Now Playing shows every feature the earlier views had", async ({ page }) => {
  await mock(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.locator("#tanda-3 li[data-song]").nth(1).getByTestId("row-play").click();
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");
  await page.getByTestId("mini-cover").click();
  const np = page.getByTestId("now-playing");
  await expect(np).toBeVisible();
  // everything the earlier views showed is on this one: visible without a tap
  for (const id of [
    "np-from", // playing from (the set / tanda)
    "np-title",
    "np-artist",
    "np-status", // rhythm · year · tanda place (BPM / key in Song details)
    "np-place", // Tanda 3 · Song 2 of 4
    "np-lyric-preview", // the current lyric line
    "np-seek",
    "np-elapsed",
    "np-upnext", // Up Next, shown (not behind a toggle)
    "np-next-tanda", // where the next tanda starts
    "np-bottom", // lyrics · output device · queue
    "np-lyrics-btn",
    "np-output",
    "np-queue-btn",
    "np-fav",
    "np-more",
  ])
    await expect(np.getByTestId(id), id).toBeVisible();
  expect(await np.getByTestId("np-upnext-row").count()).toBeGreaterThan(0);
  await expect(np.getByTestId("np-place")).toContainText(/Tanda 3/);
  // the ••• menu: details, find on services, share, lyrics
  await np.getByTestId("np-more").click();
  for (const id of ["np-details", "np-find", "np-share", "np-lyrics-open"])
    await expect(np.getByTestId(id)).toBeVisible();
  await np.getByTestId("np-more").click();
  // the lyrics view opens from the line and closes back (Escape closes it first, not the screen)
  await np.getByTestId("np-lyric-preview").click();
  await expect(np.getByTestId("np-lyrics")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(np.getByTestId("np-lyrics")).toBeHidden();
  await expect(np).toBeVisible();
  // the favourite: a song of tonight's set
  await np.getByTestId("np-fav").click();
  await expect(np.getByTestId("np-fav")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");

  // the source is named (to assistive tech always; on screen unless it is the 30 s preview)
  await expect(np.getByTestId("np-source")).toHaveText(/preview|file|track|Spotify|headphones/i);
  // Song details (DNA, credits, transitions): the first item of •••
  await np.getByTestId("np-more").click();
  await np.getByRole("menuitem").first().click();
  await expect(page.getByTestId("now-playing")).toHaveCount(0);
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");
});
