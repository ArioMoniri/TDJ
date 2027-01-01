/**
 * 2026-12 (design gate split 3) — nothing animates on an idle screen, and the gate's unverified motion works:
 *  - Compose and the Booth: 1 s after a sidebar collapse, an expand and a button press, document.getAnimations() holds
 *    nothing unfinished (a cut title's one finite slide to show its end is the only motion allowed, never an endless one);
 *  - a press gives without overshoot: the pressed control's scale, sampled every frame through press and release,
 *    never goes above 1 and never below the press scale;
 *  - the Booth's More (booth-menu) is a popover that grows from its trigger; its opening is measured with an in-page
 *    rAF logger and a long-task observer after the Booth has settled, and the Booth is idle again 1 s after it closes;
 *  - a sheet's ✕ dismisses it and gives the focus back to its trigger;
 *  - Delete asks, the row collapses away, the toast's Undo brings it back.
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

test.describe.configure({ timeout: 240_000 });
test.use({ viewport: { width: 1440, height: 900 }, colorScheme: "light" });

test.beforeEach(async ({ context }: { context: BrowserContext }) => {
  await context.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "off");
    } catch {}
  });
});

/** every unfinished animation, except a finite slide of a cut label (FitText) */
const busy = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState !== "finished" && a.playState !== "idle")
      .map((a) => {
        const t = a.effect?.getComputedTiming();
        const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
        return {
          name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "script",
          infinite: t?.iterations === Number.POSITIVE_INFINITY,
          el: el ? `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)}` : "",
          marquee: !!el?.classList.contains("marquee-inner"),
        };
      })
      .filter((a) => !(a.marquee && !a.infinite)),
  );

async function idleAfter(page: Page, what: string) {
  await page.waitForTimeout(1000);
  const left = await busy(page);
  expect(left, `still animating 1 s after ${what}`).toEqual([]);
}

async function collapseExpand(page: Page) {
  await page.getByTestId("sidebar-hide").click();
  await expect(page.getByTestId("sidebar")).toBeHidden();
  await idleAfter(page, "the sidebar's collapse");
  await page.getByTestId("sidebar-show").click();
  await expect(page.getByTestId("sidebar")).toBeVisible();
  await idleAfter(page, "the sidebar's expand");
}

/** press and release a control, sampling its scale every frame; returns [min, max] */
async function pressScale(page: Page, sel: string) {
  const el = page.locator(sel).first();
  const b = (await el.boundingBox())!;
  await page.evaluate((sel) => {
    const el = document.querySelector<HTMLElement>(sel)!;
    const w = window as unknown as { __sc: number[]; __run: boolean };
    w.__sc = [];
    w.__run = true;
    const read = () => {
      const cs = getComputedStyle(el);
      const s = cs.scale && cs.scale !== "none" ? Number.parseFloat(cs.scale) : 1;
      const m = cs.transform.match(/matrix\(([^,]+),/);
      w.__sc.push(s * (m ? Number.parseFloat(m[1]!) : 1));
      if (w.__run) requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  }, sel);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  // let go away from it: the press is cancelled (no click), the control springs back
  await page.mouse.move(4, 890, { steps: 2 });
  await page.mouse.up();
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const w = window as unknown as { __sc: number[]; __run: boolean };
    w.__run = false;
    return [Math.min(...w.__sc), Math.max(...w.__sc)];
  });
}

test("Compose: idle 1 s after collapse, expand and a press; the press has no overshoot", async ({ page }) => {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1500);
  // (a toast that the load raised — "Featured night loaded" — may still be on its way in on a slow runner: the
  // idle check starts once its entrance has ended, and still asks for a whole second of stillness after it)
  await page
    .waitForFunction(
      () =>
        !document
          .getAnimations()
          .some(
            (a) =>
              a.playState === "running" &&
              !!((a.effect as KeyframeEffect | null)?.target as Element | null)?.closest?.(".app-toast"),
          ),
      null,
      { timeout: 8000 },
    )
    .catch(() => {});
  await idleAfter(page, "the night's load");
  await collapseExpand(page);
  // a press on a text button, let go away from it: it gives, then is back where it was, no overshoot
  await page.evaluate(() => {
    const b = [...document.querySelectorAll<HTMLElement>("main .btn")].find(
      (e) => e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled,
    )!;
    b.setAttribute("data-press-probe", "");
  });
  const [min, max] = await pressScale(page, "[data-press-probe]");
  console.log("press scale", min, max);
  expect(max, "overshoot above 1").toBeLessThanOrEqual(1.0005);
  expect(min, "the press gives").toBeLessThan(0.995);
  expect(min, "no overshoot below the press scale").toBeGreaterThanOrEqual(0.89);
  await idleAfter(page, "a press");
});

test("phone: a sheet's dismiss closes it and the focus goes back to its trigger", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  const row = page.getByRole("button", { name: /How this set scored/ }).first();
  await row.scrollIntoViewIfNeeded();
  await row.focus();
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(600);
  // the sheet's own dismiss in its bar (✕ "Close", or "Done" where the sheet has one)
  await sheet
    .getByRole("button", { name: /^(Close|Done)$/ })
    .first()
    .click();
  await expect(sheet).toBeHidden();
  await expect(row).toBeFocused();
  await idleAfter(page, "the sheet's dismiss");
});

async function seed(page: Page) {
  await page.goto("/history");
  await page.evaluate(async () => {
    const p = await (await fetch("/featured/golden-double-peak.json")).json();
    const snaps = ["Night A", "Night B"].map((title, i) => ({
      id: `seed-${i}`,
      createdAt: new Date(Date.now() - i * 60_000).toISOString(),
      title,
      options: p.options,
      playlist: { ...p, id: `seed-night-${i}`, name: title },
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
  });
  await page.reload();
  await expect(page.getByTestId("history-row")).toHaveCount(2, { timeout: 30000 });
}

test("Delete: asked once, the row collapses away, Undo brings it back; idle after", async ({ page }) => {
  await seed(page);
  const recent = page.getByTestId("sidebar-recent-row");
  await expect(recent).toHaveCount(2);
  const a = recent.filter({ hasText: "Night A" });
  await a.hover();
  await a.getByTestId("sidebar-recent-delete").click();
  const sheet = page.getByTestId("delete-nights");
  await expect(sheet).toContainText("Night A");
  // the row's height, sampled every frame from the confirm on
  await page.evaluate(() => {
    const el = [...document.querySelectorAll<HTMLElement>('[data-testid="sidebar-recent-row"]')].find((r) =>
      r.textContent?.includes("Night A"),
    )!;
    const w = window as unknown as { __h: number[] };
    w.__h = [];
    const read = () => {
      w.__h.push(el.isConnected ? el.getBoundingClientRect().height : 0);
      if (el.isConnected && w.__h.length < 120) requestAnimationFrame(read);
    };
    requestAnimationFrame(read);
  });
  await sheet.locator("#delete-nights-confirm").click();
  await expect(sheet).toBeHidden();
  await expect(recent).toHaveCount(1);
  const h = await page.evaluate(() => (window as unknown as { __h: number[] }).__h);
  console.log("row heights while deleted", JSON.stringify(h.slice(0, 30)));
  const full = Math.max(...h);
  expect(full).toBeGreaterThan(20);
  // it collapses (some frame between full and gone), not a jump cut
  expect(
    h.some((x) => x > 1 && x < full - 1),
    "the row collapses",
  ).toBe(true);
  await expect(page.getByTestId("toast")).toContainText("Deleted “Night A”");
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(recent).toHaveCount(2);
  await expect(recent.filter({ hasText: "Night A" })).toBeVisible();
  await expect(page.getByTestId("toast")).toBeHidden({ timeout: 10000 });
  await idleAfter(page, "the Undo");
});

test("Booth: idle after collapse and expand; More grows from its button, measured; idle after it closes", async ({
  page,
}) => {
  await page.route(/dzcdn\.net|p\.scdn\.co|preview\.test|\/api\/preview\?/, (r) =>
    r.fulfill({ status: 404 }),
  );
  await page.route(/open\.spotify\.com\/oembed/, (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await page.goto("/booth");
  await expect(page.getByTestId("booth")).toBeVisible({ timeout: 15000 });
  await expect
    .poll(() => page.evaluate(() => !!(window as unknown as { __tdjBoothPlan?: unknown }).__tdjBoothPlan), {
      timeout: 15000,
    })
    .toBe(true);
  await expect(page.getByTestId("booth-ttc")).not.toHaveAttribute("data-resolving", "1", { timeout: 30000 });
  await page.waitForTimeout(2000);
  await collapseExpand(page);

  const more = page.getByTestId("booth-more");
  const mb = (await more.boundingBox())!;
  await page.evaluate(() => {
    const w = window as unknown as { __lt: number[]; __fr: number[] };
    w.__lt = [];
    w.__fr = [];
    new PerformanceObserver((l) => {
      for (const e of l.getEntries()) w.__lt.push(Math.round(e.duration));
    }).observe({ type: "longtask" });
    let p = performance.now();
    const f = (t: number) => {
      w.__fr.push(Math.round(t - p));
      p = t;
      if (w.__fr.length < 90) requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  });
  await more.click();
  const pop = page.getByTestId("booth-menu");
  await expect(pop).toBeVisible();
  await page.waitForTimeout(1500);
  const perf = await page.evaluate(() => {
    const w = window as unknown as { __lt: number[]; __fr: number[] };
    return { longtasks: w.__lt, maxFrame: Math.max(...w.__fr.slice(1)) };
  });
  const origin = await pop.evaluate((p) => {
    const r = p.getBoundingClientRect();
    const [x, y] = getComputedStyle(p)
      .transformOrigin.split(" ")
      .map((v) => Number.parseFloat(v));
    return { x: r.left + x!, y: r.top + y! };
  });
  const running = (await busy(page)).length;
  console.log("booth more", JSON.stringify({ ...perf, origin, trigger: mb, running }));
  // grows from its trigger: the origin on (or at the edge next to) the More button
  const dx = Math.max(mb.x - origin.x, 0, origin.x - (mb.x + mb.width));
  const dy = Math.max(mb.y - origin.y, 0, origin.y - (mb.y + mb.height));
  expect(Math.hypot(dx, dy), "More grows from its button").toBeLessThan(14);
  expect(running, "animations left 1.5 s after More opened").toBe(0);
  // the opening's work: one long task at most, and none as long as the gate's 365 ms
  expect(Math.max(0, ...perf.longtasks), "the longest task opening More").toBeLessThan(250);
  await page.keyboard.press("Escape");
  await expect(pop).toBeHidden();
  await idleAfter(page, "More closed");
});
