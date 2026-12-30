import { expect, type Page, test } from "@playwright/test";
import { smallTargets } from "./hit";

/**
 * 2026-12 — Settings → Connections as a short list with one guided setup per service (components/Connections.tsx,
 * lib/connections/guides.ts), at a phone's and a desktop's width: one row per service with a status and one button;
 * the sheet has at most five numbered steps, each with its deep link to the provider's page, the values to paste with
 * Copy, one field, and "Test connection", which makes a real request (answered here by a mocked provider) and says
 * what is wrong in plain words. CONNECTIONS_SHOTS=<dir> also saves the screens.
 */
const SHOTS = process.env.CONNECTIONS_SHOTS;
const MAIN = ["spotify", "youtube", "google_drive", "dropbox", "ai", "sync"];
const MORE = ["deezer", "musicbrainz", "lrclib", "apple_music"];
/** put together at run time: nothing in this file has the shape of a real key */
const FAKE_KEY = `${["AI", "za"].join("")}${"Fake0".repeat(7)}`;

const SIZES = [
  ["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ["desktop", { viewport: { width: 1440, height: 900 } }],
] as const;

async function open(page: Page) {
  // a deployment whose owner set nothing up, whatever this machine's environment holds: every service is then the
  // DJ's own to connect, which is what the guides are for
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
  await page.goto("/settings?section=connections");
  await expect(page.getByTestId("connections")).toBeVisible();
  // the server has answered what it signs DJs in with
  await expect(page.locator('[data-testid^="guide-row-"][data-state="checking"]')).toHaveCount(0, {
    timeout: 30_000,
  });
}

/** nothing wider than the page, and no visible control of the scope under 44 px */
async function fits(page: Page, scope: string) {
  const r = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const small: string[] = [];
    for (const el of root?.querySelectorAll<HTMLElement>("button, a[href], input") ?? []) {
      const b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.height < 43.5)
        small.push(`${el.dataset.testid ?? el.textContent?.trim().slice(0, 30)}: ${b.height}`);
    }
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, small };
  }, scope);
  expect(r.overflow, "horizontal overflow").toBeLessThanOrEqual(0);
  expect(r.small, "touch targets under 44 px").toEqual([]);
}

for (const [size, use] of SIZES) {
  test.describe(`Connections, guided (${size})`, () => {
    test.use(use);
    const shot = async (page: Page, name: string) => {
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-${name}.png` });
    };

    test("a short list: one row per service, a status and one button each", async ({ page }) => {
      await open(page);
      const rows = page.locator('[data-testid="connections"] [data-testid^="guide-row-"]');
      // the keyless services and Apple Music wait under "More services"; the server's own accounts are folded
      for (const s of MAIN) {
        const row = page.getByTestId(`guide-row-${s}`);
        await expect(row).toBeVisible();
        expect(await row.getAttribute("data-state")).toMatch(/^(connected|needs_setup|optional)$/);
        await expect(row.locator("button")).toHaveCount(1);
        await expect(row.locator("button")).toHaveText(/^(Set up|Connect|Manage|View)$/);
      }
      await expect(rows).toHaveCount(MAIN.length + MORE.length);
      for (const s of MORE) await expect(page.getByTestId(`guide-row-${s}`)).toBeHidden();
      await expect(page.locator("#connectors")).toBeHidden();
      await expect(page.locator("#lyrics-sources")).toBeHidden();
      // a fresh copy has nothing signed in: Spotify asks for setup, the rest are optional
      await expect(page.getByTestId("guide-row-spotify")).toHaveAttribute("data-state", "needs_setup");
      await expect(page.getByTestId("guide-row-spotify")).toContainText("Needs setup");
      await expect(page.getByTestId("guide-row-dropbox")).toContainText("Optional");
      await fits(page, '[data-testid="connections"]');
      await shot(page, "list");

      await page.locator("#connections-more > .fold-head").click();
      await expect(page.getByTestId("guide-row-deezer")).toHaveAttribute("data-state", "connected");
      await expect(page.getByTestId("guide-row-apple_music")).toContainText("Not yet");
      await fits(page, '[data-testid="connections"]');

      // a link to one of the server's accounts still lands on it: the fold opens
      await page.goto("/settings#connector-spotify");
      await expect(page.locator("#connector-spotify")).toBeVisible();
    });

    test("YouTube: five steps with their links, one field, and a test that says what is wrong", async ({
      page,
    }) => {
      let answer: { status: number; body: unknown } = {
        status: 403,
        body: {
          error: {
            code: 403,
            message: "YouTube Data API v3 has not been used in project 1 before or it is disabled.",
            errors: [{ reason: "accessNotConfigured" }],
          },
        },
      };
      const asked: string[] = [];
      await page.route("https://www.googleapis.com/youtube/v3/**", async (route) => {
        asked.push(route.request().url());
        await route.fulfill({
          status: answer.status,
          contentType: "application/json",
          body: JSON.stringify(answer.body),
        });
      });
      await open(page);
      await page.getByTestId("guide-open-youtube").click();
      const body = page.getByTestId("guide-body-youtube");
      await expect(body).toBeVisible();
      await expect(body).toHaveAttribute("data-guide", "youtube_key");

      const steps = body.getByTestId("guide-step");
      const n = await steps.count();
      expect(n).toBeGreaterThan(1);
      expect(n).toBeLessThanOrEqual(5);
      // straight to the page each step needs, in a new tab
      const links = await body
        .getByTestId("guide-link")
        .evaluateAll((a) =>
          a.map((x) => ({ href: (x as HTMLAnchorElement).href, target: (x as HTMLAnchorElement).target })),
        );
      expect(links.map((l) => l.href)).toEqual(
        expect.arrayContaining([
          "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
          "https://console.cloud.google.com/apis/credentials",
        ]),
      );
      expect(links.every((l) => l.target === "_blank")).toBe(true);
      // one field; the rest waits under one disclosure
      await expect(body.locator("input")).toHaveCount(1);
      await expect(page.locator("#guide-advanced-youtube")).not.toHaveAttribute("data-open", /.*/);
      await fits(page, '[data-testid="guide-body-youtube"]');
      await shot(page, "youtube-sheet");

      // a value that is not a key is refused by its shape, in words
      const field = page.getByTestId("guide-field-youtube_key");
      await field.fill("not-a-key");
      await expect(page.getByTestId("guide-field-youtube_key-save")).toBeDisabled();
      await expect(page.getByTestId("guide-field-youtube_key-error")).toContainText("starts with AIza");

      await field.fill(FAKE_KEY);
      await page.getByTestId("guide-field-youtube_key-save").click();
      await expect(page.getByTestId("guide-field-youtube_key-error")).toBeHidden();

      // Test connection: one real request, straight to Google with the key, never through this server
      const result = body.getByTestId("guide-test-result");
      await page.locator("#guide-test-youtube").click();
      await expect(result).toHaveAttribute("data-code", "api_off");
      await expect(result).toContainText("YouTube Data API v3 is not turned on");
      expect(asked).toHaveLength(1);
      expect(new URL(asked[0] ?? "").searchParams.get("key")).toBe(FAKE_KEY);

      answer = { status: 200, body: { items: [] } };
      await page.locator("#guide-test-youtube").click();
      await expect(result).toHaveAttribute("data-code", "ok");
      await expect(result).toContainText("the key works");
      await shot(page, "youtube-tested");

      // the key stayed in this browser, in its own storage, and the row says Connected
      const stored = await page.evaluate(() => localStorage.getItem("tdj-byo-v1") ?? "");
      expect(stored).toContain(FAKE_KEY);
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("guide-row-youtube")).toHaveAttribute("data-state", "connected");
      await expect(page.getByTestId("guide-open-youtube")).toHaveText("Manage");
    });

    // ---- 2026-12, the DJ walkthrough of 2026-12-05 (docs/reviews/2026-12-05-dj-walkthrough.md) ----

    test("item 10: a malformed Spotify Client ID is never saved and never sent to Spotify", async ({
      page,
    }) => {
      const left: string[] = [];
      page.on("request", (r) => {
        if (/accounts\.spotify\.com/.test(r.url())) left.push(r.url());
      });
      await page.route(/accounts\.spotify\.com/, (r) => r.fulfill({ status: 200, body: "spotify" }));
      await open(page);
      // an older version kept whatever was typed: it is dropped when the page reads its settings
      await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem("tdj-v1") ?? '{"state":{},"version":0}');
        raw.state = {
          ...(raw.state ?? {}),
          settings: { ...(raw.state?.settings ?? {}), spotifyClientId: "not-a-client-id" },
        };
        localStorage.setItem("tdj-v1", JSON.stringify(raw));
      });
      await page.reload();
      await expect(page.getByTestId("connections")).toBeVisible();
      await expect(page.locator('[data-testid^="guide-row-"][data-state="checking"]')).toHaveCount(0, {
        timeout: 30_000,
      });
      await page.getByTestId("guide-open-spotify").click();
      const body = page.getByTestId("guide-body-spotify");
      await expect(body).toHaveAttribute("data-guide", "spotify_own");
      // typed again: refused by its shape, with the reason, and not kept
      await page.getByTestId("guide-field-spotify_own").fill("not-a-client-id");
      await expect(page.getByTestId("guide-field-spotify_own-save")).toBeDisabled();
      await expect(page.getByTestId("guide-field-spotify_own-error")).toBeVisible();
      const signin = body.getByTestId("guide-signin-spotify");
      if ((await signin.count()) > 0 && (await signin.isEnabled())) await signin.click();
      await page.waitForTimeout(600);
      expect(left, "nothing left for Spotify").toEqual([]);
      await expect(page).toHaveURL(/\/settings/);
      await expect
        .poll(() =>
          page.evaluate(
            () => JSON.parse(localStorage.getItem("tdj-v1") ?? "{}")?.state?.settings?.spotifyClientId ?? "",
          ),
        )
        .toBe("");
    });

    test("item 27: one row per service; the folded panel holds only what the list does not; every key field links to where the key is made", async ({
      page,
    }) => {
      await open(page);
      // each service once on the whole page
      for (const id of ["connector-spotify", "connector-dropbox", "connector-google", "connector-deezer"])
        await expect(page.locator(`#${id}`)).toHaveCount(1);
      await page.locator("#connections-legacy > .fold-head").click();
      const legacy = page.locator("#connections-legacy");
      await expect(legacy.locator("#connector-webhook")).toBeVisible();
      // (no row for a service the list above has: this site's owner setup and the automation address only)
      expect(
        await page.locator('#connections-legacy [id^="connector-"]').evaluateAll((els) =>
          els
            .map((e) => e.id)
            .filter((id) => !/-url$/.test(id))
            .sort(),
        ),
      ).toEqual(["connector-owner-setup", "connector-webhook"]);
      // one name for the person who runs the site; no developer file named or linked
      await expect(page.getByTestId("settings-pane-connections")).not.toContainText(
        /organiser|the owner\b|person who runs|DEPLOY\.md|CONNECTORS\.md|docs\//,
      );
      // the lyrics keys: each field has the link to the page where that key is made
      for (const [src, host] of [
        ["musixmatch", "developer.musixmatch.com"],
        ["genius", "genius.com/api-clients"],
      ] as const) {
        const sw = legacy.locator("#lyrics-sources").getByRole("switch", { name: new RegExp(src, "i") });
        await sw.click();
        await expect(page.getByTestId(`lyrics-key-${src}`)).toBeVisible();
        const link = page.getByTestId(`lyrics-key-link-${src}`);
        await expect(link).toHaveAttribute("href", new RegExp(host.replace(/\./g, "\\.")));
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
      }
      // (a switch is drawn 31 px high inside a 44 px row that takes the tap: the hit area is what is measured)
      expect(await smallTargets(page, { scope: "#connections-legacy" })).toEqual([]);
    });

    test("item 27: Spotify through the site: the seats, the site owner's address and a request to copy", async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
      // a site whose owner turned Spotify on and left a contact; this DJ is not signed in
      await page.route("**/api/spotify/me", (r) => r.fulfill({ json: { hosted: true, user: null } }));
      for (const p of ["google", "dropbox"])
        await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
      await page.route("**/api/admin/public", (r) =>
        r.fulfill({
          json: {
            setupNeeded: false,
            providers: { spotify: true, google: false, dropbox: false },
            ownerContact: "host@milonga.test",
            seats: {
              spotify: { used: 5, max: 5 },
              google: { used: 0, max: 100 },
              dropbox: { used: 0, max: 50 },
            },
            ai: { shared: false, dailyLimit: 20 },
            keys: { youtube: false },
          },
        }),
      );
      // the sign-in itself stays on this page for the test
      await page.route("**/api/spotify/login**", (r) => r.fulfill({ status: 204, body: "" }));
      await page.goto("/settings?section=connections");
      await expect(page.locator('[data-testid^="guide-row-"][data-state="checking"]')).toHaveCount(0, {
        timeout: 30_000,
      });
      await page.getByTestId("guide-open-spotify").click();
      const seats = page.getByTestId("guide-seats");
      await expect(seats).toBeVisible();
      await expect(seats.locator("#guide-seats-count")).toContainText("5 of 5");
      await expect(seats.locator("#guide-seats-owner")).toContainText("host@milonga.test");
      await expect(seats).toContainText("site owner");
      await seats.locator("#guide-seats-copy").click();
      await expect(seats.locator("#guide-seats-copy")).toContainText("Copied");
      // the way that needs no seat is one tap away, in the same sheet (one step list for your own app)
      await seats.locator("#guide-seats-own").click();
      await expect(page.getByTestId("guide-body-spotify")).toHaveAttribute("data-guide", "spotify_own");
      await fits(page, '[data-testid="guide-sheet-spotify"]');
    });

    test("Spotify with my own app: the values to paste, with Copy; more behind one disclosure", async ({
      page,
      context,
    }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await open(page);
      await page.getByTestId("guide-open-spotify").click();
      const body = page.getByTestId("guide-body-spotify");
      await expect(body).toHaveAttribute("data-guide", "spotify_own");
      expect(await body.getByTestId("guide-step").count()).toBeLessThanOrEqual(5);
      await expect(body.getByTestId("guide-link").first()).toHaveAttribute(
        "href",
        "https://developer.spotify.com/dashboard",
      );
      // this browser's own redirect address; nothing the apps need (their deep link, a bundle ID) is shown here
      const origin = new URL(page.url()).origin;
      const values = await body
        .locator('[data-testid^="guide-copy-"][data-testid$="-value"]')
        .allTextContents();
      expect(values).toEqual([`${origin}/callback`]);
      await expect(body).not.toContainText("tdj://");
      await body.locator('[data-testid^="guide-copy-"] button').first().click();
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${origin}/callback`);

      // a Client ID by its shape; never a secret
      await page.getByTestId("guide-field-spotify_own").fill("my secret");
      await expect(page.getByTestId("guide-field-spotify_own-save")).toBeDisabled();
      await expect(page.getByTestId("guide-field-spotify_own-error")).toContainText("32 letters and digits");

      // nothing signed in: the test says so and asks nobody
      await page.locator("#guide-test-spotify").click();
      await expect(body.getByTestId("guide-test-result")).toHaveAttribute("data-code", "not_signed_in");

      const more = page.locator("#guide-advanced-spotify");
      await expect(more.locator("#guide-docs-spotify")).toBeHidden();
      await more.locator(":scope > .fold-head").click();
      await expect(more).toContainText("up to 4 more people");
      await expect(more.locator("#guide-docs-spotify")).toBeVisible();
      await fits(page, '[data-testid="guide-body-spotify"]');
      await shot(page, "spotify-sheet");
    });
  });
}
