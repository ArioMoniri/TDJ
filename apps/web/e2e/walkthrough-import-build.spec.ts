/**
 * DJ walkthrough 2026-12-05 (docs/reviews/2026-12-05-dj-walkthrough.md) — Import a night and Build by hand:
 *
 *  - item 6: a pasted list with no blank lines becomes tandas with their cortinas (never one-song tandas of Piaf and
 *    Mina), the missing cortinas are one suggestion, the song nobody knows is said "not found" with "Pick a song",
 *    and the words are right ("1 song", "1941", "44 min");
 *  - item 7: a file of a tango, a vals and a milonga tanda is too short to judge: no "A better order";
 *  - item 12: the suggestions are still there after a reload (what was ignored stays ignored), and History shows the
 *    night's own length and its true source;
 *  - item 4: "Use this night" carries the opening and closing La Cumparsita and the cortina, and Build and Compose
 *    print the same length;
 *  - item 9: at 1440 px the "Your night" column keeps its titles readable;
 *  - item 21: on the phone a page title fits or slides, in English and in Turkish.
 */
import { devices, expect, type Page, test } from "@playwright/test";

const { defaultBrowserType: _ignored, ...iphone } = devices["iPhone 15 Pro"];

const LIST = `Juan D'Arienzo - Pensalo Bien
Juan D'Arienzo - Olvidame
D'Arienzo - Ansiedad
Juan D'Arienzo – No Mientas
Edith Piaf - La vie en rose
Ricardo Tanturi - Mi Romance
Ricardo Tanturi - Recuerdo
Tanturi / Castillo - La Serenata
Anibal Troilo - Ficha de Oro
Anibal Troilo - Papa Baltasar
Troilo - Del Tiempo Guapo
Mina - Tintarella di luna
Carlos di Sarli - Corazon
Di Sarli - Cosas Olvidadas
Di Sarli - Volver a sonar
Di Sarli - Lo pasado paso
Some Unknown Band - A Song Nobody Knows`;

const M3U = `#EXTM3U
#EXTINF:165,Carlos Di Sarli - Corazón
/Music/Tango/Di Sarli/Corazon.mp3
#EXTINF:146,Carlos Di Sarli - Cosas Olvidadas
/Music/Tango/Di Sarli/Cosas Olvidadas.mp3
#EXTINF:158,Carlos Di Sarli - Volver a Soñar
/Music/Tango/Di Sarli/Volver a Sonar.mp3
#EXTINF:143,Carlos Di Sarli - Lo Pasado Pasó
/Music/Tango/Di Sarli/Lo Pasado Paso.mp3
#EXTINF:45,Fred Buscaglione - Che bambola
/Music/Cortinas/Che bambola.mp3
#EXTINF:169,Miguel Caló - No Te Olvides de mi Corazón
/Music/Vals/Calo/No te olvides.mp3
#EXTINF:148,Miguel Caló - Luna de Plata
/Music/Vals/Calo/Luna de plata.mp3
#EXTINF:140,Miguel Caló - Me Duele el Corazón
/Music/Vals/Calo/Me duele.mp3
#EXTINF:162,Aníbal Troilo - Ficha de Oro
/Music/Milonga/Troilo/Ficha de oro.mp3
#EXTINF:150,Aníbal Troilo - Papá Baltasar
/Music/Milonga/Troilo/Papa Baltasar.mp3
#EXTINF:143,Aníbal Troilo - Del Tiempo Guapo
/Music/Milonga/Troilo/Del tiempo guapo.mp3
`;

async function quiet(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important}";
      document.head.append(s);
    });
  });
  await page.route(/dzcdn\.net|p\.scdn\.co|i\.scdn\.co|\/api\/preview\?/, (r) =>
    r.fulfill({ status: 404, body: "" }),
  );
  await page.route(/\/api\/spotify\/me/, (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: '{"hosted":false,"user":null}' }),
  );
}
async function openImport(page: Page) {
  await quiet(page);
  await page.goto("/");
  const entry = page.getByTestId("first-run-import");
  await expect(entry).toBeVisible({ timeout: 60_000 });
  await expect
    .poll(() => entry.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__reactProps"))))
    .toBe(true);
  await entry.click();
  const sheet = page.getByTestId("import-night-sheet");
  await expect(sheet).toBeVisible();
  return sheet;
}
async function asSaid(page: Page) {
  const b = page.getByTestId("rule-as-said");
  if (await b.isVisible().catch(() => false)) await b.click();
}
/** "44 min" / "1 h 02 min" → minutes */
const minutesOf = (text: string) => {
  const h = /(\d+)\s*h/.exec(text);
  const m = /(\d+)\s*min/.exec(text);
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
};

test.describe("walkthrough 2026-12: Import a night", () => {
  test.setTimeout(300_000);

  test("items 6 and 12 — a pasted list: tandas with their cortinas, plain words, a review that survives a reload", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const sheet = await openImport(page);
    await sheet.getByTestId("import-night-text").click();
    await sheet.getByTestId("import-night-text-field").fill(LIST);
    await sheet.locator("#import-night-text-go").click();

    const panel = page.getByTestId("review-panel");
    await expect(panel).toBeVisible({ timeout: 120_000 });
    await expect(panel.getByTestId("review-finding").first()).toBeVisible({ timeout: 60_000 });

    // five tandas, grouped by orchestra and rhythm; Piaf and Mina are cortinas, not tandas
    const rows = panel.getByTestId("review-order-row");
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText("D'Arienzo");
    await expect(rows.nth(1)).toContainText("Tanturi");
    await expect(rows.nth(1)).toHaveText(/^V/);
    await expect(rows.nth(2)).toContainText("Troilo");
    await expect(rows.nth(3)).toContainText("Di Sarli");
    await expect(panel).not.toContainText("Piaf");
    await expect(panel).not.toContainText("Mina");
    await expect(page.getByTestId("cortina-row").first()).toBeVisible();

    // the missing cortinas: one suggestion, never a line per gap
    const cortina = panel.locator('[data-kind="cortina"]');
    await expect(cortina).toHaveCount(1);
    await expect(cortina).toContainText("2 gaps between tandas have no cortina");
    // the song nobody knows: said so, with a way to pick it
    const lost = panel.locator('[data-kind="notFound"]');
    await expect(lost).toHaveCount(1);
    await expect(lost).toContainText("“A Song Nobody Knows” was not found in the catalogue");
    await expect(lost.getByTestId("review-pick")).toHaveText("Pick a song");
    const box = await lost.getByTestId("review-pick").boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    // words: "1 song", one year once, minutes without "0 h", "N suggestions"
    const text = await page.locator("main").innerText();
    expect(text).toContain("has 1 song;");
    expect(text).not.toMatch(/\b1 songs\b/);
    expect(text).not.toMatch(/\b(\d{4})–\1\b/);
    expect(text).not.toMatch(/\b0 h\b/);
    expect(text).not.toMatch(/\b1 suggestions\b/);
    await expect(panel.getByTestId("review-summary")).toHaveText(/^\d+ suggestions?, \d+ important$/);

    // the picker opens on that side
    await lost.getByTestId("review-pick").click();
    await expect(page.getByTestId("swap-sheet")).toBeVisible({ timeout: 30_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("swap-sheet")).toBeHidden();

    // item 12: ignore one, reload: the panel is there, the ignored one still gone
    const before = await panel.getByTestId("review-finding").count();
    await panel.locator('[data-kind="size"]').first().getByTestId("review-ignore").click();
    await expect(panel.getByTestId("review-finding")).toHaveCount(before - 1);
    await page.reload();
    await expect(panel).toBeVisible({ timeout: 120_000 });
    await expect(panel.getByTestId("review-finding")).toHaveCount(before - 1, { timeout: 60_000 });
    await expect(panel.locator('[data-kind="notFound"]')).toHaveCount(1);

    // the safe fixes change the night's length: History says the same length, and where the night came from
    await panel.getByTestId("review-apply-safe").click();
    await asSaid(page);
    await expect(panel.locator('[data-kind="cortina"]')).toHaveCount(0, { timeout: 60_000 });
    const total = await page.getByTestId("night-total").first().innerText();
    const m = /(\d+):(\d\d):(\d\d)|(\d+):(\d\d)/.exec(total)!;
    const minutes = m[1] ? Number(m[1]) * 60 + Number(m[2]) : Number(m[4]);
    await page.goto("/history");
    const row = page.locator('[id^="history-"]').first();
    await expect(row).toBeVisible({ timeout: 60_000 });
    await expect(row).toContainText("Pasted list");
    await expect(row).not.toContainText("Opened from a file");
    expect(minutesOf(await row.innerText())).toBe(minutes);
  });

  test.describe("the phone", () => {
    test.use(iphone);
    test("item 7 — a file of a tango, a vals and a milonga tanda: no order is suggested", async ({
      page,
    }) => {
      await openImport(page);
      await page
        .getByTestId("import-night-file")
        .setInputFiles({ name: "night.m3u", mimeType: "audio/x-mpegurl", buffer: Buffer.from(M3U, "utf8") });
      const panel = page.getByTestId("review-panel");
      await expect(panel).toBeVisible({ timeout: 120_000 });
      await expect(panel.getByTestId("review-finding").first()).toBeVisible({ timeout: 60_000 });
      const rows = panel.getByTestId("review-order-row");
      await expect(rows).toHaveCount(3);
      await expect(rows.nth(0)).toContainText("Di Sarli");
      await expect(panel.getByTestId("review-reorder")).toHaveCount(0);
      await page.goto("/history");
      await expect(page.locator('[id^="history-"]').first()).toContainText("File", { timeout: 60_000 });
    });
  });
});

test.describe("walkthrough 2026-12: Build by hand", () => {
  test.setTimeout(300_000);

  test("items 4 and 9 — two tandas at 1440: a readable night column; “Use this night” is the whole night, the same length", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await quiet(page);
    await page.goto("/build");
    await page.evaluate(() => {
      localStorage.removeItem("tdj-build-draft");
      localStorage.removeItem("tdj-build-meta");
    });
    await page.reload();
    await expect(page.getByTestId("build-guide")).toBeVisible({ timeout: 60_000 });
    const tandas = page.getByTestId("build-tanda");
    for (let k = 0; k < 2; k++) {
      const add = page.getByTestId("build-suggestion").first().getByRole("button", { name: /Add/ });
      await expect(add).toBeVisible({ timeout: 60_000 });
      await add.click();
      await expect(tandas).toHaveCount(k + 1, { timeout: 30_000 });
      // (the suggestions for the next tanda)
      await page.waitForTimeout(1500);
    }

    // item 9: the column holds its width, the tanda's line is one line, every title shows more than a letter
    const night = page.getByTestId("build-night");
    expect((await night.boundingBox())!.width).toBeGreaterThanOrEqual(360);
    const head = tandas.first().getByTestId("build-tanda-select");
    expect((await head.boundingBox())!.height).toBeLessThanOrEqual(64);
    const titles = await tandas
      .first()
      .getByTestId("build-side")
      .evaluateAll((els) =>
        els.map((e) => {
          const t = e.querySelector(
            '[data-testid="row-play"] .fit, [data-testid="row-play"] .truncate',
          ) as HTMLElement | null;
          return t ? { w: t.clientWidth, full: t.scrollWidth } : null;
        }),
      );
    expect(titles.length).toBeGreaterThanOrEqual(3);
    for (const t of titles) expect(t!.w).toBeGreaterThanOrEqual(Math.min(t!.full, 110));
    const family = head.locator(".fit, .truncate").first();
    expect(await family.evaluate((e) => (e as HTMLElement).clientWidth)).toBeGreaterThanOrEqual(110);
    // every control left in the row is a full target
    for (const b of await tandas.first().locator("button:visible").all()) {
      const r = await b.boundingBox();
      if (r) expect(Math.max(r.height, r.width)).toBeGreaterThanOrEqual(44);
    }

    // item 4: the builder's length is the night's — with its Cumparsitas and the cortina — and Compose says the same
    const length = page.getByTestId("build-length");
    await expect
      .poll(async () => minutesOf(`${(await length.innerText()).split(" of ")[0]} min`))
      .toBeGreaterThan(24);
    const built = Number((await length.innerText()).split(" of ")[0]);
    const tandaTotals = await page.getByTestId("tanda-total").allInnerTexts();
    await page.getByTestId("build-finish").filter({ visible: true }).first().click();
    await expect(page.getByTestId("night-total").first()).toBeVisible({ timeout: 120_000 });
    const total = await page.getByTestId("night-total").first().innerText();
    const m = /(\d+):(\d\d):(\d\d)|(\d+):(\d\d)/.exec(total)!;
    expect(m[1] ? Number(m[1]) * 60 + Number(m[2]) : Number(m[4])).toBe(built);
    const main = (await page.locator("main").innerText()).toLowerCase();
    expect(main.split("la cumparsita").length - 1).toBeGreaterThanOrEqual(2);
    await expect(page.getByTestId("cortina-row").first()).toBeVisible();
    // the same tandas read the same lengths in Compose
    const composed = await page.getByTestId("tanda-total").allInnerTexts();
    const len = (s: string) => /\d+:\d\d/.exec(s)?.[0];
    expect(composed.slice(0, 2).map(len)).toEqual(tandaTotals.slice(0, 2).map(len));
  });

  for (const [lang, locale] of [
    ["English", "en-US"],
    ["Turkish", "tr-TR"],
  ] as const) {
    test.describe(`the phone, ${lang}`, () => {
      test.use({ ...iphone, locale });
      test(`item 21 — the page titles fit or slide (${lang})`, async ({ page }) => {
        await quiet(page);
        for (const path of ["/build", "/import", "/history"]) {
          await page.goto(path);
          const title = page.getByTestId("page-title-text");
          await expect(title).toBeVisible({ timeout: 60_000 });
          await expect(title).toHaveAttribute("data-fit", "reveal");
          // never a silent cut: it fits, or it is the sliding kind and slides by itself on a touch screen
          // (measured once the page's fonts are in: the title's width is final)
          await page.evaluate(() => document.fonts.ready);
          const over = await title.evaluate((e) => {
            const inner = e.querySelector(".marquee-inner") as HTMLElement;
            return inner.scrollWidth - (e as HTMLElement).clientWidth;
          });
          if (over > 2) {
            await expect(title).toHaveAttribute("data-overflow", "1");
            await expect(title).toHaveAttribute("data-sliding", "1", { timeout: 15_000 });
          } else await expect(title).toHaveAttribute("data-overflow", "0");
          // the title keeps clear of the header's buttons
          const t = await title.boundingBox();
          const bar = await page.getByTestId("page-toolbar").boundingBox();
          expect(t!.x + t!.width).toBeLessThanOrEqual(bar!.x + bar!.width + 0.5);
        }
      });
    });
  }
});
