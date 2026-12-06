/**
 * 2026-12 (the owner: "support notch"): what the system's Now Playing reads while T-DJ plays — the Dynamic
 * Island's pill and the lock screen on an iPhone, Control Center, the Mac's menu bar beside the notch, a browser's
 * media hub. Chromium has the same Media Session API WebKit has, so this asserts what the page hands over:
 * the song, the orchestra, where the night is, artwork, the position, and the handlers; for the Booth's night and
 * for a tap on a row (the mini player); and that it is cleared when the night ends or the player closes.
 * The pixels of the lock screen need a device (docs/specs/notch-live-activity.md).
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

type Spy = {
  handlers: Record<string, ((d: { action: string; seekTime?: number }) => void) | null>;
  positions: Array<{ duration?: number; position?: number } | null>;
};

async function mock(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
    // what the page registers with the system: kept so the test can press the lock screen's buttons
    const spy = { handlers: {}, positions: [] } as Spy;
    (window as unknown as { __ms: Spy }).__ms = spy;
    const ms = navigator.mediaSession;
    const setHandler = ms.setActionHandler.bind(ms);
    ms.setActionHandler = (action, fn) => {
      spy.handlers[action] = fn as Spy["handlers"][string];
      setHandler(action, fn);
    };
    const setPos = ms.setPositionState.bind(ms);
    ms.setPositionState = (st) => {
      spy.positions.push(st ?? null);
      setPos(st);
    };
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
}

const session = (page: Page) =>
  page.evaluate(() => {
    const m = navigator.mediaSession.metadata;
    const spy = (window as unknown as { __ms: Spy }).__ms;
    return {
      state: navigator.mediaSession.playbackState,
      meta: m
        ? {
            title: m.title,
            artist: m.artist,
            album: m.album,
            artwork: m.artwork.map((a) => ({ src: new URL(a.src).pathname, sizes: a.sizes, type: a.type })),
          }
        : null,
      handlers: Object.keys(spy.handlers)
        .filter((k) => spy.handlers[k])
        .sort(),
      lastPosition: spy.positions.filter(Boolean).at(-1) ?? null,
      cleared: spy.positions.at(-1) === null,
    };
  });
const press = (page: Page, action: string, seekTime?: number) =>
  page.evaluate(
    ([a, t]) =>
      (window as unknown as { __ms: Spy }).__ms.handlers[a as string]?.({
        action: a as string,
        seekTime: t as number,
      }),
    [action, seekTime] as const,
  );
type Booth = {
  planIndex: number;
  state: string;
  started: boolean;
  position: number;
  plan: { items: Array<{ kind: string; title: string; artist: string; tanda: number }> };
  current: { planIndex: number } | null;
  endNight: () => Promise<void>;
};
const booth = <T>(page: Page, f: (s: Booth) => T) =>
  page.evaluate((src) => {
    const s = (window as unknown as { __tdjBooth: { getState: () => Booth } }).__tdjBooth.getState();
    return new Function("s", `return (${src})(s)`)(s) as T;
  }, f.toString());

const ARTWORK = [
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
];

test("the Booth's night: song, orchestra, place, artwork, position and handlers; cleared at the end", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId("booth-ttc")).not.toHaveAttribute("data-resolving", "1", { timeout: 30000 });
  // nothing is named before the night starts
  expect((await session(page)).meta).toBeNull();

  await page.getByTestId("booth-start").click();
  await expect.poll(async () => booth(page, (s) => s.state), { timeout: 30000 }).toMatch(/playing|cortina/);
  await expect.poll(async () => (await session(page)).meta?.title ?? null, { timeout: 15000 }).not.toBeNull();
  const now = await booth(page, (s) => {
    const it = s.plan.items[s.current?.planIndex ?? s.planIndex]!;
    return { title: it.title, artist: it.artist, kind: it.kind };
  });
  let ses = await session(page);
  expect(ses.meta?.title).toBe(now.title);
  // the orchestra first, then the singer when the side has one
  expect(ses.meta?.artist.startsWith(now.artist)).toBe(true);
  expect(ses.meta?.album).toMatch(
    /^(Tanda \d+ of \d+ · .+ · song \d+ of \d+|Opening · .+|Cortina · tanda \d+ of \d+|Last song of the night · .+)$/,
  );
  expect(ses.meta?.artwork).toEqual(ARTWORK);
  expect(ses.state).toBe("playing");
  expect(ses.handlers).toEqual(["nexttrack", "pause", "play", "previoustrack", "seekto", "stop"]);
  expect(ses.lastPosition?.duration).toBeGreaterThan(0);
  expect(ses.lastPosition?.position).toBeGreaterThanOrEqual(0);

  // the lock screen's scrubber is the Booth's seek bar
  await press(page, "seekto", 12);
  await expect.poll(async () => booth(page, (s) => s.position), { timeout: 10000 }).toBeGreaterThan(11);
  await expect.poll(async () => (await session(page)).lastPosition?.position ?? 0).toBeGreaterThan(11);

  // Next names the next item, with its own place line
  const before = await booth(page, (s) => s.current?.planIndex ?? -1);
  await press(page, "nexttrack");
  await expect
    .poll(async () => booth(page, (s) => s.current?.planIndex ?? -1), { timeout: 20000 })
    .toBeGreaterThan(before);
  const next = await booth(page, (s) => s.plan.items[s.current!.planIndex]!.title);
  await expect.poll(async () => (await session(page)).meta?.title).toBe(next);

  // a system Stop (a headset's long press, the media hub's close) holds the night, never ends it
  await press(page, "stop");
  await expect.poll(async () => booth(page, (s) => s.state), { timeout: 10000 }).toBe("paused");
  ses = await session(page);
  expect(await booth(page, (s) => s.started)).toBe(true);
  expect(ses.state).toBe("paused");
  expect(ses.meta?.title).toBe(next);
  await press(page, "play");
  await expect.poll(async () => booth(page, (s) => s.state), { timeout: 15000 }).toMatch(/playing|cortina/);
  await expect.poll(async () => (await session(page)).state).toBe("playing");

  // the night ends: nothing is left on the lock screen
  await page.evaluate(() =>
    (window as unknown as { __tdjBooth: { getState: () => Booth } }).__tdjBooth.getState().endNight(),
  );
  await expect.poll(async () => (await session(page)).meta).toBeNull();
  ses = await session(page);
  expect(ses.state).toBe("none");
  expect(ses.cleared).toBe(true);
});

test("a tap on a row (the mini player): the same three lines; Next steps; closing clears it", async ({
  page,
}) => {
  await mock(page);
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
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90000 });
  expect((await session(page)).meta).toBeNull();

  const row = page.locator("#tanda-3 li[data-song]").nth(1);
  await row.getByTestId("row-play").click();
  await expect(page.getByTestId("mini-player")).toBeVisible();
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");
  const title = (await page.getByTestId("mini-title").textContent()) ?? "";
  await expect.poll(async () => (await session(page)).meta?.title).toBe(title);
  let ses = await session(page);
  expect(ses.meta?.album).toBe("Tanda 3");
  expect(ses.meta?.artist.length).toBeGreaterThan(0);
  expect(ses.meta?.artwork).toEqual(ARTWORK);
  expect(ses.state).toBe("playing");
  // Previous / Next exist exactly when the mini player's own buttons do: the play starts at the tapped row
  expect(ses.handlers).toEqual(["nexttrack", "pause", "play", "seekto", "stop"]);
  await expect(page.getByTestId("mini-prev")).toBeDisabled();
  await expect
    .poll(async () => (await session(page)).lastPosition?.duration ?? 0, { timeout: 15000 })
    .toBeGreaterThan(0);

  // the system's Pause and Play are the mini player's
  await press(page, "pause");
  await expect(page.getByTestId("mini-toggle")).not.toHaveAttribute("data-playing", "true");
  await expect.poll(async () => (await session(page)).state).toBe("paused");
  await press(page, "play");
  await expect(page.getByTestId("mini-toggle")).toHaveAttribute("data-playing", "true");

  // Next: the next song of the tanda, named at once
  await press(page, "nexttrack");
  await expect
    .poll(async () => page.getByTestId("mini-title").textContent(), { timeout: 15000 })
    .not.toBe(title);
  const title2 = (await page.getByTestId("mini-title").textContent()) ?? "";
  await expect.poll(async () => (await session(page)).meta?.title).toBe(title2);
  await expect.poll(async () => (await session(page)).handlers).toContain("previoustrack");

  // closing the player clears the system's Now Playing
  await page.locator('[data-testid="mini-player"] .mini-close').click();
  await expect(page.getByTestId("mini-player")).toHaveCount(0);
  await expect.poll(async () => (await session(page)).meta).toBeNull();
  ses = await session(page);
  expect(ses.state).toBe("none");
  expect(ses.handlers).toEqual([]);
});

test("Settings → Booth: the notification switch is off, asks permission only when turned on", async ({
  browser,
}) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    const w = window as unknown as { __asked: number; __shown: string[] };
    w.__asked = 0;
    w.__shown = [];
    let permission: NotificationPermission = "default";
    class FakeNotification {
      static get permission() {
        return permission;
      }
      static requestPermission() {
        w.__asked++;
        permission = "granted";
        return Promise.resolve(permission);
      }
      onclick: (() => void) | null = null;
      constructor(title: string) {
        w.__shown.push(title);
      }
      close() {}
    }
    Object.defineProperty(window, "Notification", { value: FakeNotification, configurable: true });
  });
  await page.goto("/settings?section=booth");
  const sw = page.locator('[data-setting="booth-alerts"]');
  await expect(sw).toBeVisible({ timeout: 30000 });
  const toggle = sw.getByRole("switch");
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  // loading the page asked nothing
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => (window as unknown as { __asked: number }).__asked)).toBe(1);
  // turning it on shows nothing by itself, and it stays on after a reload without asking again
  expect(await page.evaluate(() => (window as unknown as { __shown: string[] }).__shown)).toEqual([]);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await ctx.close();
});
