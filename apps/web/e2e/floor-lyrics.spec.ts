/**
 * 2026-12 — the owner: "the lyrics don't work" on the Floor screen (one static line beside a lonely ♪) and "length
 * is not shown". LRCLIB is mocked (the stamps start with an empty line, as LRCLIB's often do); the state comes over
 * the same-browser channel, as the Booth says it.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";

const LRC = ["[00:00.00] ", "[00:01.00] Uno", "[00:03.00] Dos", "[00:05.00] Tres", "[00:60.00] Cuatro"].join(
  "\n",
);
const SHOTS = process.env.FLOOR_SHOTS;

const state = (o: Record<string, unknown> = {}) => ({
  v: 1,
  kind: "song",
  title: "Corazón",
  orchestra: "Carlos Di Sarli",
  singer: "Roberto Rufino",
  rhythm: "tango",
  year: 1939,
  k: 0,
  n: 4,
  tanda: 1,
  tandas: 22,
  stage: "invite",
  next: { orchestra: "Ángel D'Agostino", rhythm: "tango", singer: null },
  positionSec: 0,
  lengthSec: 171,
  playing: true,
  srcStartSec: 0,
  songId: "t-corazon",
  follows: "song",
  itemStartSec: 0,
  tandaEndSec: 171 * 4,
  closingAtSec: 12600,
  nightSec: 12780,
  arc: ["tango", "tango", "vals", "tango", "milonga", "tango"],
  ...o,
});

async function open(
  browser: Browser,
  width: number,
  height: number,
  lrc: { synced?: string; plain?: string } | null,
) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: "dark" });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.removeItem("tdj-lyrics-v2");
    } catch {}
  });
  await page.route("https://lrclib.net/**", (r) => {
    const u = new URL(r.request().url());
    if (u.pathname.endsWith("/api/get") || !lrc) return r.fulfill({ status: 404, body: "" });
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify([
        {
          id: 7,
          trackName: "Corazón",
          artistName: "Carlos Di Sarli, Roberto Rufino",
          duration: 171,
          syncedLyrics: lrc.synced ?? null,
          plainLyrics: lrc.plain ?? null,
        },
      ]),
    });
  });
  await page.goto("/screen?extras=1");
  await page.getByTestId("floor-waiting").waitFor();
  await expect(page.getByTestId("floor-screen")).toBeVisible();
  const say = (s: Record<string, unknown>) =>
    page.evaluate((st) => {
      const ch = new BroadcastChannel("tdj-floor");
      ch.postMessage({ type: "floor", state: { ...st, at: Date.now() } });
      ch.close();
    }, s);
  return { ctx, page, say };
}
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${process.env.FLOOR_TAG ?? ""}${name}.png` });
};

test("the Floor screen's synced lyrics follow the playing second, line by line", async ({ browser }) => {
  const { ctx, page, say } = await open(browser, 1920, 1080, { synced: LRC });
  await say(state({ positionSec: 0.2 }));
  const now = page.getByTestId("floor-lyric-now");
  await expect(now).toHaveText("Uno", { timeout: 10000 });
  await expect(page.getByTestId("floor-lyric-next")).toHaveText("Dos");
  await expect(now).toHaveText("Dos", { timeout: 4000 });
  await expect(now).toHaveText("Tres", { timeout: 4000 });
  // the Booth's beat says the second again: it keeps moving
  await say(state({ positionSec: 61 }));
  await expect(now).toHaveText("Cuatro");
  // the song's length and where it is, readable from the floor
  await expect(page.getByTestId("floor-progress-time")).toHaveText(/^1:0\d \/ 2:51$/);
  await expect(page.getByTestId("floor-song-left")).toHaveText(/^−1:\d\d$/);
  await shot(page, "after-1920");
  for (const [w, h] of [
    [1280, 720],
    [393, 852],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => {
      const r = document.querySelector('[data-testid="floor-screen"]')!.getBoundingClientRect();
      return [...document.querySelectorAll('[data-testid="floor-screen"] *')]
        .filter((e) => !e.closest("[aria-hidden]"))
        .filter((e) => {
          const b = e.getBoundingClientRect();
          return b.width > 0 && (b.right > r.right + 1 || b.bottom > r.bottom + 1);
        })
        .map((e) => `${e.tagName}.${e.className}`)
        .join(" ");
    });
    expect(over, `nothing outside the screen at ${w}`).toBe("");
    await shot(page, `after-${w}`);
  }
  await ctx.close();
});

test("plain lyrics show as a calm block; none shows nothing (no lonely ♪)", async ({ browser }) => {
  const a = await open(browser, 1280, 720, { plain: "Corazón, me estás mintiendo\nlínea dos\n\nlínea tres" });
  await a.say(state());
  await expect(a.page.getByTestId("floor-lyrics-plain")).toContainText("Corazón, me estás mintiendo");
  await a.ctx.close();
  const b = await open(browser, 1280, 720, null);
  await b.say(state());
  await expect(b.page.getByTestId("floor-orchestra")).toHaveText("Carlos Di Sarli");
  await b.page.waitForTimeout(1500);
  await expect(b.page.getByTestId("floor-lyrics")).toHaveCount(0);
  await expect(b.page.getByText("♪")).toHaveCount(0);
  await b.ctx.close();
});
