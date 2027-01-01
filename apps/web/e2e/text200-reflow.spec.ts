/**
 * 2027-01 (r6a) — a phone (393 pt) at 200 % text, light and dark, English and Turkish: large text reflows everywhere.
 * On Compose (first run and a night), the Export sheet, Library, Database, History, Rooms, Guide, Settings, Build by
 * hand and the Booth (its page, the Set list, More and the song sheet):
 * - nothing scrolls sideways;
 * - no word is split across two lines (a word's letters all on one line: never "Bandone / ón", "Featured" in a 78 px
 *   column, "La / Cumparsit / a");
 * - the page's large title is whole, never "Co…" (it wraps by words or shrinks);
 * - every control is at least 44 × 44 px (its drawn box or its hit area, e2e/hit.ts);
 * - the Set list's rows stack: the title line takes the row, its buttons keep a normal height (they were 39 × 1197);
 * - the Booth's More rows wrap instead of "Set-up (source, …".
 * Previews, Spotify and LRCLIB are mocked: no live network.
 */
import { type BrowserContextOptions, devices, expect, type Page, test } from "@playwright/test";
import { boothAction } from "./confirm";
import { smallTargets } from "./hit";

test.describe.configure({ timeout: 280_000 });
const SHOTS = process.env.TEXT200_SHOTS;
const { defaultBrowserType: _b, ...phone } = devices["iPhone 15 Pro"]!;

async function big(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const s = document.createElement("style");
      s.textContent = "nextjs-portal{display:none!important} html{font-size:200%!important}";
      document.head.append(s);
    });
  });
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.route("https://lrclib.net/**", (r) => r.fulfill({ status: 404, body: "" }));
  for (const p of ["spotify", "google", "dropbox"])
    await page.route(`**/api/${p}/me`, (r) => r.fulfill({ json: { hosted: false, user: null } }));
}

interface Scan {
  hs: [number, number];
  broken: string[];
  title: { text: string; over: string | null; sw: number; cw: number; broken: string[] } | null;
}

/** sideways scroll, words split across lines (in the top sheet, else the page) and the large title */
async function scan(page: Page): Promise<Scan> {
  return page.evaluate(() => {
    const vis = (e: Element) => {
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      for (let n: Element | null = e; n; n = n.parentElement) {
        const cs = getComputedStyle(n);
        if (cs.display === "none" || cs.visibility === "hidden" || Number.parseFloat(cs.opacity) < 0.05)
          return false;
        if (n !== document.body && (n.getAttribute("aria-hidden") === "true" || (n as HTMLElement).inert))
          return false;
      }
      return r.bottom > 0 && r.top < innerHeight * 8;
    };
    /** the words of a text node that are drawn on more than one line */
    const split = (t: Text) => {
      const out: string[] = [];
      const re = /[\p{L}\p{N}'’]{3,}/gu;
      let m: RegExpExecArray | null = re.exec(t.data);
      while (m) {
        const rg = document.createRange();
        rg.setStart(t, m.index);
        rg.setEnd(t, m.index + m[0].length);
        const rs = [...rg.getClientRects()].filter((q) => q.width > 0.5);
        if (rs.length > 1 && Math.abs(rs[0]!.top - rs[rs.length - 1]!.top) > 2) out.push(m[0]);
        m = re.exec(t.data);
      }
      return out;
    };
    const dialog = [...document.querySelectorAll('[role="dialog"]')].filter(vis).pop();
    const root = dialog ?? document.body;
    const broken = new Set<string>();
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n: Node | null = tw.nextNode();
    while (n) {
      const e = (n as Text).parentElement;
      if (e && n.textContent?.trim() && !e.closest(".sr-only, code, pre, .font-mono") && vis(e))
        for (const w of split(n as Text))
          broken.add(`"${w}" in "${(n.textContent ?? "").trim().slice(0, 40)}"`);
      n = tw.nextNode();
    }
    const box = document.querySelector<HTMLElement>('[data-testid="page-title-text"]');
    let title: Scan["title"] = null;
    if (box && !dialog && vis(box)) {
      const inner = (box.firstElementChild as HTMLElement | null) ?? box;
      const tn = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const words: string[] = [];
      let t: Node | null = tn.nextNode();
      while (t) {
        words.push(...split(t as Text));
        t = tn.nextNode();
      }
      title = {
        text: box.textContent ?? "",
        over: box.dataset.overflow ?? null,
        sw: inner.scrollWidth,
        cw: box.clientWidth,
        broken: words,
      };
    }
    return {
      hs: [document.documentElement.scrollWidth, innerWidth],
      broken: [...broken].slice(0, 30),
      title,
    };
  });
}

for (const scheme of ["light", "dark"] as const)
  for (const lang of ["en", "tr"] as const)
    test.describe(`phone 393 · 200 % · ${scheme} · ${lang}`, () => {
      test.use({
        ...(phone as BrowserContextOptions),
        viewport: { width: 393, height: 852 },
        deviceScaleFactor: 1,
        colorScheme: scheme,
        locale: lang === "tr" ? "tr-TR" : "en-US",
      });

      test("every page and the Booth reflow: no sideways scroll, no split word, whole large titles, 44 px targets", async ({
        page,
      }) => {
        await big(page);
        const fails: string[] = [];
        const check = async (what: string, opts: { title?: boolean } = {}) => {
          await page.waitForTimeout(900);
          const s = await scan(page);
          if (SHOTS) await page.screenshot({ path: `${SHOTS}/reflow-${scheme}-${lang}-${what}.png` });
          if (s.hs[0] > s.hs[1]) fails.push(`${what}: scrolls sideways ${s.hs[0]}/${s.hs[1]}`);
          if (s.broken.length) fails.push(`${what}: words split across lines ${s.broken.join(", ")}`);
          if (opts.title !== false) {
            if (!s.title) fails.push(`${what}: no large title`);
            else {
              if (s.title.over === "1" || s.title.sw > s.title.cw + 1)
                fails.push(`${what}: large title cut ${JSON.stringify(s.title)}`);
              if (s.title.broken.length)
                fails.push(`${what}: large title split ${s.title.broken.join(", ")}`);
            }
          }
          // the top sheet, when one is open (what is under it takes no taps)
          const inSheet = await page.evaluate(() => {
            for (const d of document.querySelectorAll("[data-reflow-scope]"))
              d.removeAttribute("data-reflow-scope");
            const top = [...document.querySelectorAll('[role="dialog"]')]
              .filter((d) => d.getClientRects().length)
              .pop();
            top?.setAttribute("data-reflow-scope", "");
            return !!top;
          });
          const small = await smallTargets(page, inSheet ? { scope: "[data-reflow-scope]" } : {});
          if (small.length)
            fails.push(
              `${what}: targets under 44 px ${small.map((x) => `${x.what} ${x.w}x${x.h}`).join("; ")}`,
            );
          console.log(
            "REFLOW",
            scheme,
            lang,
            what,
            JSON.stringify({ hs: s.hs, title: s.title?.text, small: small.length }),
          );
        };

        // Compose, first run (the ways in: whole names, no cut)
        await page.goto("/");
        await expect(page.getByTestId("page-title")).toBeVisible({ timeout: 60000 });
        await check("compose-empty");
        // Compose with a night
        await page.goto("/?featured=golden-double-peak");
        await expect(page.locator("#result")).toBeVisible({ timeout: 150000 });
        await check("compose");
        // the Export sheet (Share)
        await page
          .getByRole("button", { name: /^(Export|Aktar|Dışa aktar)/ })
          .first()
          .click();
        await expect(page.getByTestId("export-sheet")).toBeVisible({ timeout: 15000 });
        await check("share", { title: false });
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("export-sheet")).toHaveCount(0, { timeout: 10000 });
        for (const p of ["library", "database", "history", "rooms", "guide", "settings", "build"]) {
          await page.goto(`/${p}`);
          await expect(page.getByTestId("page-title")).toBeVisible({ timeout: 60000 });
          await check(p);
        }

        // the Booth
        await page.goto("/booth");
        await expect(page.getByTestId("booth-now-title").first()).toBeVisible({ timeout: 60000 });
        const fresh = page
          .getByTestId("booth-resume")
          .getByRole("button", { name: /Start from the beginning|baştan/i });
        if (await fresh.isVisible().catch(() => false)) await fresh.click();
        await check("booth");
        // More: every row's label whole (wrapped, never "Set-up (source, …")
        await page.getByTestId("booth-more").first().click();
        await expect(page.getByTestId("booth-menu")).toBeVisible({ timeout: 10000 });
        await check("booth-more", { title: false });
        const cutRows = await page.getByTestId("booth-menu").evaluate((m) =>
          [...m.querySelectorAll<HTMLElement>(".cell span")]
            .filter((e) => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1)
            .filter((e) => getComputedStyle(e).overflow !== "visible")
            .map((e) => `"${e.textContent?.trim()}" ${e.scrollWidth}/${e.clientWidth}`),
        );
        if (cutRows.length) fails.push(`booth-more: rows cut ${cutRows.join("; ")}`);
        await page.keyboard.press("Escape");
        await expect(page.getByTestId("booth-menu")).toHaveCount(0, { timeout: 10000 });
        // the Set list: rows stack, the title line takes the row, the buttons keep a normal height
        await boothAction(page, "booth-set-open");
        await expect(page.locator('[role="dialog"] [data-testid="booth-row-open"]').first()).toBeVisible({
          timeout: 15000,
        });
        await check("booth-setlist", { title: false });
        const rows = await page.locator('[role="dialog"] .booth-row').evaluateAll((rs) =>
          rs.slice(0, 12).map((r) => {
            const rr = r.getBoundingClientRect();
            const play = r
              .querySelector<HTMLElement>('[data-testid="booth-row-play"]')
              ?.getBoundingClientRect();
            const btns = [...r.querySelectorAll<HTMLElement>("button, a[href]")]
              .filter((b) => b.getClientRects().length && b.dataset.testid !== "booth-row-play")
              .map((b) => b.getBoundingClientRect())
              .map((b) => ({ w: Math.round(b.width), h: Math.round(b.height) }));
            return { row: Math.round(rr.width), play: play ? Math.round(play.width) : null, btns };
          }),
        );
        console.log("SETLIST", scheme, lang, JSON.stringify(rows.slice(0, 3)));
        expect(rows.length, "set list rows").toBeGreaterThan(3);
        for (const r of rows) {
          if (r.play !== null && r.play < r.row * 0.8)
            fails.push(`booth-setlist: title column ${r.play} of ${r.row}`);
          for (const b of r.btns)
            if (b.w < 44 || b.h < 44 || b.h > 100) fails.push(`booth-setlist: a row button ${b.w}x${b.h}`);
        }
        await page.keyboard.press("Escape");
        await page.waitForTimeout(600);
        // the song sheet
        await page.getByTestId("booth-now-info").first().click();
        await expect(page.locator('[role="dialog"] [data-testid="sheet-title"]').last()).toBeVisible({
          timeout: 10000,
        });
        await check("booth-song", { title: false });

        console.log("FAILS", scheme, lang, JSON.stringify(fails, null, 1));
        expect(fails, fails.join("\n")).toEqual([]);
      });
    });
