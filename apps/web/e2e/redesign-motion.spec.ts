/**
 * 2026-12 — the motion redesign (app/redesign-motion.css, components/useSheetDrag.ts, lib/sheetDrag.ts):
 *  - a sheet on a phone follows the finger 1:1 from its title bar, rubber-bands above its top detent, goes to the
 *    detent the release asks for, dims the page in step, lets its content scroll, and can be caught mid-flight;
 *    at rest it carries no transform and no promoted layer; its role, its Escape and its focus are what they were;
 *  - Back returns a page to where it was scrolled; a page's content rises into place while its bars stay still;
 *  - one press language (3 %, back on a spring) for the app's buttons and rows, and none of it in the Booth;
 *  - a toast is flicked away; a menu grows from its trigger;
 *  - and none of it travels under Reduce Motion.
 */
import { type Browser, expect, type Page, test } from "@playwright/test";

const BASE = process.env.TDJ_URL ?? "http://localhost:3000";
const SHOTS = "test-results/redesign-motion";

const context = async (browser: Browser, size: { width: number; height: number }, reduced = false) => {
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: size,
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "off");
    } catch {}
  });
  return ctx;
};
const PHONE = { width: 390, height: 844 };
const DESK = { width: 1280, height: 900 };

async function night(page: Page) {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("article[id^=tanda-]").first()).toBeVisible();
}
/** "How this set scored": a sheet with both detents and a body that scrolls */
async function openScore(page: Page) {
  const row = page.getByRole("button", { name: /How this set scored/ }).first();
  await row.scrollIntoViewIfNeeded();
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await atRest(page);
  return sheet;
}
const atRest = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => !document.querySelector('[role="dialog"][data-moving]')), {
      timeout: 5000,
    })
    .toBe(true);
const state = (page: Page) =>
  page.evaluate(() => {
    const d = document.querySelector<HTMLElement>('[role="dialog"]')!;
    const cs = getComputedStyle(d);
    return {
      top: d.getBoundingClientRect().top,
      detent: d.dataset.detent,
      transform: cs.transform,
      willChange: cs.willChange,
      dim: Number(getComputedStyle(document.querySelector(".sheet-scrim")!).opacity),
    };
  });
const grip = async (page: Page) => {
  const b = (await page.getByTestId("sheet-title").boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** the first pixels of a press, before it is a drag (lib/sheetDrag.ts SLOP, and one more) */
const SLOP = 7;
/**
 * one stroke of a finger, press to release, as pointer events `dt` ms apart on the events' own clock: its speed is
 * what is written here, whatever the machine running the test is busy with
 */
async function stroke(page: Page, from: { x: number; y: number }, ys: number[], dt: number) {
  await page.evaluate(
    ({ from, ys, dt }) => {
      const el = document.elementFromPoint(from.x, from.y)!;
      const t0 = performance.now();
      const send = (type: string, dy: number, i: number) => {
        const e = new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId: 5,
          pointerType: "touch",
          isPrimary: true,
          button: 0,
          buttons: type === "pointerup" ? 0 : 1,
          clientX: from.x,
          clientY: from.y + dy,
        });
        Object.defineProperty(e, "timeStamp", { value: t0 + i * dt });
        el.dispatchEvent(e);
      };
      send("pointerdown", 0, 0);
      ys.forEach((dy, i) => send("pointermove", dy, i + 1));
      send("pointerup", ys[ys.length - 1]!, ys.length + 1);
    },
    { from, ys, dt },
  );
}
/** a drag by `dy` from `from`: past the slop, in steps 16 ms apart, then held still (so the release has no speed) */
async function dragBy(page: Page, from: { x: number; y: number }, dy: number, hold = false) {
  const dir = Math.sign(dy);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + dir * SLOP);
  for (let i = 1; i <= 12; i++) {
    await page.mouse.move(from.x, from.y + dir * SLOP + (dy * i) / 12);
    await page.waitForTimeout(16);
  }
  await page.waitForTimeout(140);
  if (!hold) await page.mouse.up();
}

test.describe("a sheet follows the finger", () => {
  test.setTimeout(180_000);

  test("1:1 from the title bar, the dim in step; a short pull springs back; at rest nothing is left of the travel", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    await expect(sheet).toHaveAttribute("data-detent", "medium");
    const rest = await state(page);
    expect(rest.transform).toBe("none");
    expect(rest.willChange).toBe("auto");
    expect(rest.dim).toBe(1);
    await page.screenshot({ path: `${SHOTS}/spec-sheet-medium.png` });

    await dragBy(page, await grip(page), 80, true);
    const mid = await state(page);
    expect(Math.abs(mid.top - (rest.top + 80))).toBeLessThan(1);
    expect(mid.willChange).toContain("transform");
    // the page behind is dimmed in proportion to how much of the sheet is still up
    expect(mid.dim).toBeLessThan(1);
    expect(Math.abs(mid.dim - (1 - 80 / (PHONE.height - rest.top)))).toBeLessThan(0.02);
    await page.screenshot({ path: `${SHOTS}/spec-sheet-mid-drag.png` });
    await page.mouse.up();
    await atRest(page);
    const back = await state(page);
    expect(back.detent).toBe("medium");
    expect(Math.abs(back.top - rest.top)).toBeLessThan(1);
    expect(back.transform).toBe("none");
    expect(back.willChange).toBe("auto");
    expect(back.dim).toBe(1);
    await expect(sheet).toBeVisible();
    await ctx.close();
  });

  test("pulled up it rises to large under the finger, rubber-bands above the top, and comes back down to medium", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    const medium = await state(page);
    // up 100: the sheet's top is exactly 100 px higher, whatever its layout did underneath
    await dragBy(page, await grip(page), -100, true);
    const rising = await state(page);
    expect(Math.abs(rising.top - (medium.top - 100))).toBeLessThan(1.5);
    expect(rising.dim).toBe(1);
    await page.screenshot({ path: `${SHOTS}/spec-sheet-rising.png` });
    await page.mouse.up();
    await atRest(page);
    const large = await state(page);
    expect(large.detent).toBe("large");
    expect(large.transform).toBe("none");
    expect(large.top).toBeLessThan(medium.top - 100);
    await page.screenshot({ path: `${SHOTS}/spec-sheet-large.png` });

    // above the top detent: it gives, less than the finger moved
    await dragBy(page, await grip(page), -120, true);
    const over = await state(page);
    expect(over.top).toBeLessThan(large.top - 10);
    expect(over.top).toBeGreaterThan(large.top - 120 * 0.7);
    await page.mouse.up();
    await atRest(page);
    expect(Math.abs((await state(page)).top - large.top)).toBeLessThan(1);

    // down 150 from large: medium (not away), and it is the medium layout again
    await dragBy(page, await grip(page), 150);
    await atRest(page);
    const again = await state(page);
    expect(again.detent).toBe("medium");
    expect(Math.abs(again.top - medium.top)).toBeLessThan(1.5);
    expect(again.transform).toBe("none");
    await expect(sheet).toBeVisible();

    // a small pull down from medium (under the threshold) keeps it; a long one sends it away
    await dragBy(page, await grip(page), 100);
    await atRest(page);
    await expect(sheet).toBeVisible();
    await dragBy(page, await grip(page), 200);
    await expect(sheet).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });

  test("a flick down dismisses, a flick up raises; a release moving up never dismisses", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    // a short, fast flick up: large
    await stroke(page, await grip(page), [-10, -30, -50, -70, -90, -110], 8);
    await atRest(page);
    expect((await state(page)).detent).toBe("large");
    // dragged far down, then thrown back up: it stays
    await stroke(
      page,
      await grip(page),
      [7, 47, 87, 127, 167, 207, 247, 287, 327, 367, 407, 360, 320, 280, 240, 200],
      12,
    );
    await atRest(page);
    await expect(sheet).toBeVisible();
    // from large a flick goes to medium first (as it did): pulled down to medium here
    await dragBy(page, await grip(page), 150);
    await atRest(page);
    expect((await state(page)).detent).toBe("medium");
    // from medium, a short, fast flick down (well under 120 px): away
    await stroke(page, await grip(page), [20, 40, 60, 80, 100], 8);
    await expect(sheet).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });

  test("its content scrolls; only at the top of the scroll does a pull down move the sheet; a drag is never a tap", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    // at large the list is the tallest it gets
    await dragBy(page, await grip(page), -100);
    await atRest(page);
    const body = sheet.locator(".sheet-body");
    const scrolls = await body.evaluate((b) => b.scrollHeight - b.clientHeight);
    const box = (await body.boundingBox())!;
    const inBody = { x: box.x + box.width / 2, y: box.y + 80 };
    const rest = await state(page);
    if (scrolls > 40) {
      await body.evaluate((b) => b.scrollTo(0, 40));
      await dragBy(page, inBody, 90, true);
      expect(Math.abs((await state(page)).top - rest.top)).toBeLessThan(0.5);
      await page.mouse.up();
      await body.evaluate((b) => b.scrollTo(0, 0));
    }
    // at the top: the body hands the pull over to the sheet
    await dragBy(page, inBody, 90, true);
    expect(Math.abs((await state(page)).top - (rest.top + 90))).toBeLessThan(1);
    await page.mouse.up();
    await atRest(page);
    // the release of that drag pressed nothing: the sheet is still the same sheet
    await expect(sheet).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    // sideways is never the sheet's
    const g = await grip(page);
    await page.mouse.move(g.x, g.y);
    await page.mouse.down();
    await page.mouse.move(g.x + 60, g.y + 10, { steps: 4 });
    expect(Math.abs((await state(page)).top - rest.top)).toBeLessThan(0.5);
    await page.mouse.up();
    await ctx.close();
  });

  test("rising, a press takes it from where it is; let go, it goes on to its place", async ({ browser }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    await openScore(page);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const row = page.getByRole("button", { name: /How this set scored/ }).first();
    await row.scrollIntoViewIfNeeded();
    const handle = await row.elementHandle();
    // caught in the page, a few frames into the way up (a round trip would be too late on a busy machine)
    const caught = await page.evaluate(
      (btn) =>
        new Promise<{ y: number; held: number }>((done) => {
          (btn as HTMLElement).click();
          const y = (d: HTMLElement) => new DOMMatrixReadOnly(getComputedStyle(d).transform).m42;
          const tick = () => {
            const d = document.querySelector<HTMLElement>('[role="dialog"]');
            // (at rest before it was caught: the machine was too slow for this check, and the test says so)
            if (d && !d.hasAttribute("data-moving")) return done({ y: -1, held: -1 });
            if (!d || y(d) > 300 || y(d) < 20) return requestAnimationFrame(tick);
            const at = y(d);
            const title = d.querySelector<HTMLElement>('[data-testid="sheet-title"]')!;
            const r = title.getBoundingClientRect();
            const ev = {
              clientX: r.left + 20,
              clientY: r.top + 8,
              pointerId: 9,
              bubbles: true,
              isPrimary: true,
            };
            title.dispatchEvent(new PointerEvent("pointerdown", { ...ev, pointerType: "touch" }));
            // held: three frames later it has not moved
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                requestAnimationFrame(() => {
                  const held = y(d);
                  title.dispatchEvent(new PointerEvent("pointerup", { ...ev, pointerType: "touch" }));
                  done({ y: at, held });
                }),
              ),
            );
          };
          requestAnimationFrame(tick);
        }),
      handle,
    );
    expect(caught.y, "the sheet was caught on its way up").toBeGreaterThan(0);
    expect(Math.abs(caught.held - caught.y)).toBeLessThan(0.5);
    await atRest(page);
    const end = await state(page);
    expect(end.transform).toBe("none");
    expect(end.dim).toBe(1);
    await expect(page.getByRole("dialog")).toBeVisible();
    await ctx.close();
  });

  test("Escape, the backdrop and the focus are what they were; closed, the focus is back on what opened it", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    await expect(sheet).toHaveAttribute("role", "dialog");
    const labelled = await sheet.getAttribute("aria-labelledby");
    await expect(page.locator(`[id="${labelled}"]`)).toHaveText(/How this set scored/);
    // the focus is inside, and Tab keeps it there
    await expect.poll(() => sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    for (let i = 0; i < 6; i++) await page.keyboard.press("Tab");
    expect(await sheet.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0, { timeout: 5000 });
    await expect
      .poll(() => page.evaluate(() => document.activeElement?.textContent ?? ""))
      .toMatch(/How this set scored/);
    // the backdrop closes it too
    await openScore(page);
    await page.mouse.click(PHONE.width / 2, 120);
    await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });

  test("Reduce Motion: the sheet fades in where it rests and does not follow; a long pull still closes it", async ({
    browser,
  }) => {
    const ctx = await context(browser, PHONE, true);
    const page = await ctx.newPage();
    await night(page);
    const row = page.getByRole("button", { name: /How this set scored/ }).first();
    await row.scrollIntoViewIfNeeded();
    await row.click();
    const sheet = page.getByRole("dialog");
    await expect(sheet).toBeVisible();
    const first = await state(page);
    expect(first.transform).toBe("none");
    // (pass 3: Reduce Motion fades the sheet in over 150 ms, in place; the dim is whole once that fade is over)
    await expect.poll(async () => (await state(page)).dim, { timeout: 1000 }).toBe(1);
    await dragBy(page, await grip(page), 80, true);
    expect((await state(page)).transform).toBe("none");
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(sheet).toBeVisible();
    await dragBy(page, await grip(page), 200, true);
    expect((await state(page)).transform).toBe("none");
    await page.mouse.up();
    // gone at once: no travel to wait for
    await expect(sheet).toHaveCount(0, { timeout: 1000 });
    await ctx.close();
  });

  test("on a wide window it is a centred panel: it pops in, does not drag, and leaves nothing promoted", async ({
    browser,
  }) => {
    const ctx = await context(browser, DESK);
    const page = await ctx.newPage();
    await night(page);
    const sheet = await openScore(page);
    const rest = await state(page);
    expect(rest.transform).toBe("none");
    expect(rest.willChange).toBe("auto");
    expect(rest.detent).toBeUndefined();
    await dragBy(page, await grip(page), 120, true);
    expect((await state(page)).transform).toBe("none");
    await page.mouse.up();
    await expect(sheet).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/spec-panel-desktop.png` });
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });
});

test.describe("pages", () => {
  test.setTimeout(180_000);
  const go = (page: Page, path: string) =>
    page.evaluate((p) => {
      const a = [...document.querySelectorAll<HTMLAnchorElement>(`a[href="${p}"]`)].find(
        (e) => e.getClientRects().length > 0,
      );
      a?.click();
      return !!a;
    }, path);

  for (const [name, size] of [
    ["phone", PHONE],
    ["desktop", DESK],
  ] as const)
    test(`${name}: Back returns to where the page was scrolled`, async ({ browser }) => {
      const ctx = await context(browser, size);
      const page = await ctx.newPage();
      await night(page);
      await page.evaluate(() => window.scrollTo(0, 1200));
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(1200);
      await page.waitForTimeout(200);
      expect(await go(page, "/library")).toBe(true);
      await expect(page).toHaveURL(/\/library/);
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(0);
      await page.goBack();
      await expect(page.locator("#result")).toBeVisible({ timeout: 30_000 });
      // (the content above may settle a little: the place is the same within a row)
      await expect
        .poll(() => page.evaluate(() => Math.round(window.scrollY)), { timeout: 5000 })
        .toBeGreaterThan(1100);
      expect(await page.evaluate(() => Math.round(window.scrollY))).toBeLessThan(1300);
      await ctx.close();
    });

  test("a page's content rises into place; the wrapper and everything fixed to the window stay still", async ({
    browser,
  }) => {
    const ctx = await context(browser, DESK);
    const page = await ctx.newPage();
    await night(page);
    // watched in the page from the click on: which elements ran a transform, and whether any of them held a fixed one
    await page.evaluate(() => {
      const w = window as unknown as { __rise: { blocks: number; fixedInside: number; wrapper: string } };
      w.__rise = { blocks: 0, fixedInside: 0, wrapper: "none" };
      const seen = new Set<Element>();
      const tick = () => {
        const wrap = document.querySelector<HTMLElement>('[data-testid="page-transition"]');
        if (wrap && getComputedStyle(wrap).transform !== "none")
          w.__rise.wrapper = getComputedStyle(wrap).transform;
        for (const a of document.getAnimations()) {
          const fx = a.effect as KeyframeEffect | null;
          const el = fx?.target;
          if (!el || !wrap?.contains(el) || seen.has(el)) continue;
          if (!fx.getKeyframes().some((k) => "transform" in k)) continue;
          // (a block of the page: not something of the page's own that happens to animate)
          if (el.parentElement?.closest('[data-testid="page-transition"]') !== wrap) continue;
          if (fx.getComputedTiming().duration !== 320) continue;
          seen.add(el);
          w.__rise.blocks++;
          for (const d of el.querySelectorAll("*"))
            if (getComputedStyle(d).position === "fixed") w.__rise.fixedInside++;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    expect(await go(page, "/library")).toBe(true);
    await expect(page).toHaveURL(/\/library/);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await page.waitForTimeout(500);
    const rise = await page.evaluate(
      () =>
        (window as unknown as { __rise: { blocks: number; fixedInside: number; wrapper: string } }).__rise,
    );
    expect(rise.blocks).toBeGreaterThan(0);
    expect(rise.fixedInside).toBe(0);
    expect(rise.wrapper).toBe("none");
    // and once arrived nothing is left on the blocks
    expect(
      await page.evaluate(
        () =>
          document
            .getAnimations()
            .filter((a) => (a.effect as KeyframeEffect | null)?.getComputedTiming().duration === 320).length,
      ),
    ).toBe(0);
    await ctx.close();
  });

  test("Reduce Motion: a page arrives without any rise", async ({ browser }) => {
    const ctx = await context(browser, DESK, true);
    const page = await ctx.newPage();
    await night(page);
    await page.evaluate(() => {
      const w = window as unknown as { __moved: number };
      w.__moved = 0;
      const tick = () => {
        for (const a of document.getAnimations()) {
          const fx = a.effect as KeyframeEffect | null;
          // (a busy spinner is information and may turn; nothing else moves, the toast leaving included)
          if ((fx?.target as Element | null)?.closest(".animate-spin")) continue;
          if (
            fx?.getKeyframes().some((k) => "transform" in k) &&
            Number(fx.getComputedTiming().duration) > 11
          )
            w.__moved++;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    expect(await go(page, "/library")).toBe(true);
    await expect(page).toHaveURL(/\/library/);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __moved: number }).__moved)).toBe(0);
    await ctx.close();
  });
});

test.describe("press, toasts, menus", () => {
  test.setTimeout(180_000);

  test("a button gives 4 % under the press and comes back; a row too; nothing of it in the Booth", async ({
    browser,
  }) => {
    const ctx = await context(browser, DESK);
    const page = await ctx.newPage();
    await night(page);
    const scaleOf = (sel: string) =>
      page.evaluate((s) => getComputedStyle(document.querySelector(s)!).scale, sel);
    // a capsule button
    const btn = page.locator(".btn:visible").first();
    await btn.scrollIntoViewIfNeeded();
    await btn.evaluate((b) => b.setAttribute("data-probe", "btn"));
    const b = (await btn.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect.poll(() => scaleOf('[data-probe="btn"]'), { timeout: 2000 }).toBe("0.96");
    expect(
      await page.evaluate(() =>
        Number(getComputedStyle(document.querySelector('[data-probe="btn"]')!).opacity),
      ),
    ).toBeLessThan(1);
    // (let go away from it, so the press is not a tap on it)
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect.poll(() => scaleOf('[data-probe="btn"]'), { timeout: 2000 }).toMatch(/^(none|1)$/);
    // the release takes its time: ~250 ms with no overshoot, the press 80 ms
    const timing = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('[data-probe="btn"]')!);
      const props = cs.transitionProperty.split(",").map((p) => p.trim());
      return cs.transitionDuration.split(",")[props.indexOf("scale")]?.trim();
    });
    expect(timing).toBe("0.25s");
    // a row
    const rowEl = page.getByRole("button", { name: /How this set scored/ }).first();
    await rowEl.scrollIntoViewIfNeeded();
    await rowEl.evaluate((r) => r.setAttribute("data-probe", "row"));
    const r = (await rowEl.boundingBox())!;
    await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
    await page.mouse.down();
    await expect.poll(() => scaleOf('[data-probe="row"]'), { timeout: 2000 }).toBe("0.96");
    await page.mouse.move(5, 5);
    await page.mouse.up();

    // the Booth: its controls answer as they did (no scale from the new language)
    await page.getByTestId("play-the-night").first().click();
    await expect(page).toHaveURL(/\/booth/, { timeout: 60_000 });
    await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-booth", "1");
    const ruled = await page.evaluate(() => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(
        ".btn, .btn-plain, .icon-btn, .chip, .cell-tap",
      )) {
        const cs = getComputedStyle(el);
        if (cs.transitionProperty.split(",").some((p) => p.trim() === "scale")) out.push(el.className);
      }
      return out;
    });
    expect(ruled).toEqual([]);
    await ctx.close();
  });

  test("a toast drops in and is flicked away; a nudge leaves it", async ({ browser }) => {
    const ctx = await context(browser, PHONE);
    const page = await ctx.newPage();
    await page.goto("/library");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    const raise = () =>
      page.evaluate(() =>
        (window as unknown as { __tdjToast: (t: string) => void }).__tdjToast("Saved to this device"),
      );
    await expect.poll(() => page.evaluate(() => "__tdjToast" in window)).toBe(true);
    await raise();
    const toast = page.getByTestId("toast");
    await expect(toast).toBeVisible();
    await page.waitForTimeout(500);
    const t = (await toast.boundingBox())!;
    const at = { x: t.x + 40, y: t.y + t.height / 2 };
    // a nudge of 10 px, held, then let go: it follows the finger and springs back
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x, at.y - 5);
    await page.mouse.move(at.x, at.y - 12, { steps: 3 });
    await page.waitForTimeout(150);
    expect((await toast.boundingBox())!.y).toBeLessThan(t.y - 4);
    await page.screenshot({ path: `${SHOTS}/spec-toast-mid-drag.png` });
    await page.mouse.up();
    await page.waitForTimeout(500);
    await expect(toast).toBeVisible();
    expect(Math.abs((await toast.boundingBox())!.y - t.y)).toBeLessThan(1.5);
    // flicked up: gone
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    for (const dy of [-8, -20, -32, -44, -56]) {
      await page.mouse.move(at.x, at.y + dy);
      await page.waitForTimeout(8);
    }
    await page.mouse.up();
    await expect(toast).toHaveCount(0, { timeout: 3000 });
    await ctx.close();
  });

  test("a menu grows from the middle of its trigger", async ({ browser }) => {
    const ctx = await context(browser, DESK);
    const page = await ctx.newPage();
    await night(page);
    const trigger = page.locator('article[id^=tanda-] button[aria-haspopup="menu"]').first();
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    const got = await page.evaluate(() => {
      const m = document.querySelector<HTMLElement>('[role="menu"]')!;
      const tr = document.querySelector<HTMLElement>('button[aria-haspopup="menu"][aria-expanded="true"]')!;
      const r = tr.getBoundingClientRect();
      const origin = m.style.transformOrigin.split(" ").map((v) => Number.parseFloat(v));
      return {
        originX: m.offsetLeft + origin[0]!,
        triggerX: (r.left + r.right) / 2,
        above: m.dataset.placement === "above",
        originY: m.style.transformOrigin.split(" ")[1],
      };
    });
    expect(Math.abs(got.originX - got.triggerX)).toBeLessThan(1.5);
    expect(got.originY).toBe(got.above ? "100%" : "0%");
    await page.screenshot({ path: `${SHOTS}/spec-menu-open.png` });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0, { timeout: 3000 });
    await ctx.close();
  });
});
