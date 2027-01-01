/**
 * 2026-12 — the calm modes of the motion system (app/motion.css, lib/motion.ts): under Reduce Motion, and while
 * Battery saver is on, nothing travels on the main surfaces. Checked on Compose (with a set), the Export sheet, a
 * row's menu, Library, Database, Settings, the Booth and Now playing:
 *  - no element has a transition longer than 0.01 s on a property that moves or resizes it (transform, position,
 *    size, margins…) — a colour or opacity cross-fade is the only thing a calm mode may keep;
 *  - no running animation longer than 0.01 s moves anything, except the indicators that are information: a busy
 *    spinner and the hold-to-confirm ring;
 *  - Now playing opens and closes at once (no rise, no travelling cover, no wait before it leaves).
 * And with neither mode on, the same probe does find the motion (the sheet travels, Now playing rises), so the check
 * cannot pass by looking at nothing.
 * 2026-12 — Now playing follows the finger (components/booth/useNowDrag.ts): a drag of 40 % closes it, one of 10 %
 * springs back, a flick closes it, a press takes a closing view back, and the Booth's playback is the same after.
 */
import { type BrowserContext, expect, type Page, test } from "@playwright/test";

const BASE = process.env.TDJ_URL ?? "http://localhost:3000";

/** longer than this is motion (seconds) */
const LIMIT = 0.011;

type Found = { what: string; el: string; prop: string; sec: number };

/** every transition and running animation on the page that moves or resizes something for longer than LIMIT */
const probe = (page: Page) =>
  page.evaluate((limit) => {
    const FADES = new Set([
      "opacity",
      "color",
      "background",
      "background-color",
      "border-color",
      "border-top-color",
      "border-right-color",
      "border-bottom-color",
      "border-left-color",
      "outline-color",
      "fill",
      "stroke",
      "box-shadow",
      "text-decoration-color",
      "visibility",
      "filter",
      "backdropFilter",
      "backgroundColor",
      "borderColor",
      "boxShadow",
      "offset",
      "easing",
      "composite",
      "computedOffset",
    ]);
    const name = (el: Element) =>
      `${el.tagName.toLowerCase()}${el.getAttribute("data-testid") ? `[${el.getAttribute("data-testid")}]` : ""}.${String(
        (el as HTMLElement).className?.toString?.() ?? "",
      )
        .split(/\s+/)
        .slice(0, 3)
        .join(".")}`;
    const secs = (v: string) =>
      v.split(",").map((s) => Number.parseFloat(s) * (s.trim().endsWith("ms") ? 0.001 : 1));
    const out: { what: string; el: string; prop: string; sec: number }[] = [];
    for (const el of document.querySelectorAll("body *")) {
      const cs = getComputedStyle(el);
      if (cs.transitionDuration === "0s" || cs.transitionProperty === "none") continue;
      const props = cs.transitionProperty.split(",").map((p) => p.trim());
      const durs = secs(cs.transitionDuration);
      props.forEach((prop, i) => {
        const sec = durs[i % durs.length] ?? 0;
        if (sec > limit && !FADES.has(prop)) out.push({ what: "transition", el: name(el), prop, sec });
      });
    }
    for (const a of document.getAnimations()) {
      const fx = a.effect as KeyframeEffect | null;
      const el = fx?.target;
      if (!fx || !el || a.playState !== "running") continue;
      const t = fx.getComputedTiming();
      const sec = Number(t.duration) / 1000;
      if (!(sec > limit)) continue;
      // information, not decoration: a busy spinner, the hold-to-confirm ring
      if (el.closest(".animate-spin, .confirm-ring, .booth-fadebtn-run")) continue;
      const moving = [...new Set(fx.getKeyframes().flatMap((k) => Object.keys(k)))].filter(
        (k) => !FADES.has(k),
      );
      if (moving.length) out.push({ what: "animation", el: name(el), prop: moving.join("+"), sec });
    }
    return out;
  }, LIMIT);

const calm = async (page: Page, where: string) => {
  const found: Found[] = await probe(page);
  expect(found, `${where}: ${JSON.stringify(found.slice(0, 8))}`).toEqual([]);
};

/** the main surfaces, one after the other; `check` runs on each, at once and again once settled */
async function tour(page: Page, check: (where: string) => Promise<void>) {
  const both = async (where: string) => {
    await check(`${where} (at once)`);
    await page.waitForTimeout(450);
    await check(`${where} (settled)`);
  };
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator("article[id^=tanda-]").first()).toBeVisible();
  await both("Compose");

  // a sheet
  await page
    .getByRole("button", { name: /Export/ })
    .first()
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await both("Export sheet");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // a menu (a song row's, on a secondary click)
  await page.locator("li[data-song]").nth(1).click({ button: "right" });
  await expect(page.getByTestId("song-menu")).toBeVisible();
  await both("menu");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("song-menu")).toHaveCount(0);

  for (const [path, name] of [
    ["/library", "Library"],
    ["/database", "Database"],
    ["/settings", "Settings"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await both(name);
  }
}

async function openBooth(page: Page) {
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
  await page.getByTestId("play-the-night").first().click();
  await expect(page).toHaveURL(/\/booth/, { timeout: 60_000 });
  await expect(page.getByTestId("booth-now-title")).toBeVisible({ timeout: 30_000 });
  const fresh = page
    .getByTestId("booth-resume")
    .getByRole("button", { name: /Start from the beginning|Baştan/ });
  if (await fresh.isVisible().catch(() => false)) await fresh.click();
}

const saverOn = (ctx: BrowserContext) =>
  ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "on");
    } catch {}
  });

for (const mode of ["reduced motion", "battery saver"] as const) {
  test.describe(mode, () => {
    test.setTimeout(240_000);
    const context = async (browser: import("@playwright/test").Browser) => {
      const ctx = await browser.newContext({
        baseURL: BASE,
        viewport: { width: 1280, height: 900 },
        reducedMotion: mode === "reduced motion" ? "reduce" : "no-preference",
      });
      if (mode === "battery saver") await saverOn(ctx);
      return ctx;
    };

    test(`${mode}: nothing travels on Compose, a sheet, a menu, Library, Database or Settings`, async ({
      browser,
    }) => {
      const ctx = await context(browser);
      const page = await ctx.newPage();
      await tour(page, async (where) => {
        if (mode === "battery saver") await expect(page.locator("html")).toHaveClass(/power-saver/);
        await calm(page, where);
      });
      await ctx.close();
    });

    test(`${mode}: the Booth is still, Now playing opens and closes at once`, async ({ browser }) => {
      const ctx = await context(browser);
      const page = await ctx.newPage();
      await openBooth(page);
      if (mode === "battery saver") await expect(page.locator("html")).toHaveClass(/power-saver/);
      await calm(page, "Booth");
      await page.getByTestId("booth-now-full").click();
      const view = page.getByTestId("now-view");
      await expect(view).toBeVisible();
      // at once: opaque, in place, its cover where it belongs, in the very first frame
      const first = await view.evaluate((v) => {
        const cs = getComputedStyle(v);
        const cover = v.querySelector(".now-cover");
        return {
          opacity: cs.opacity,
          transform: cs.transform,
          top: v.getBoundingClientRect().top,
          coverMoves: cover ? cover.getAnimations().length : 0,
        };
      });
      expect(first.opacity).toBe("1");
      expect(["none", "matrix(1, 0, 0, 1, 0, 0)"]).toContain(first.transform);
      expect(first.top).toBe(0);
      expect(first.coverMoves).toBe(0);
      await calm(page, "Now playing");
      // closed: gone in the same frame (no exit to wait for)
      await page.getByTestId("now-view-close").click();
      expect(await page.evaluate(() => document.querySelectorAll('[data-testid="now-view"]').length)).toBe(0);
      await ctx.close();
    });
  });
}

test("with motion allowed: the tokens, and Now playing grows from the cover it was opened from", async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const ctx = await browser.newContext({
    baseURL: BASE,
    viewport: { width: 1280, height: 900 },
    reducedMotion: "no-preference",
  });
  await ctx.addInitScript(() => {
    try {
      localStorage.setItem("tdj-power", "off");
    } catch {}
  });
  const page = await ctx.newPage();
  await openBooth(page);
  await expect(page.locator("html")).not.toHaveClass(/power-saver/);
  // the tokens: one small set
  const tokens = await page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    // (milliseconds, however the build wrote them: "150ms", ".15s")
    return ["--dur-xs", "--dur-s", "--dur-m", "--dur-l"].map((k) => {
      const v = cs.getPropertyValue(k).trim();
      return Math.round(Number.parseFloat(v) * (v.endsWith("ms") ? 1 : 1000));
    });
  });
  expect(tokens).toEqual([150, 250, 350, 500]);

  // Now playing comes up from the bottom edge on its spring and its cover travels from the Booth card's cover, both
  // on one progress value: every frame is recorded in the page (the travel is shorter than a busy machine's round trip)
  const src = (await page.getByTestId("booth-now-art").locator(":scope > *").first().boundingBox())!;
  await record(page);
  await page.getByTestId("booth-now-full").click();
  const view = page.getByTestId("now-view");
  await expect(view).toBeVisible();
  // settled: in place, nothing left of the travel (fixed descendants keep the viewport, no layer kept promoted)
  await expect.poll(() => view.evaluate((v) => v.hasAttribute("data-moving")), { timeout: 5000 }).toBe(false);
  const still = await view.evaluate((v) => {
    const cs = getComputedStyle(v);
    const c = v.querySelector(".now-cover")!;
    const r = c.getBoundingClientRect();
    return {
      transform: cs.transform,
      willChange: cs.willChange,
      inline: v.getAttribute("style") ?? "",
      cover: { x: r.left, y: r.top, w: r.width, opacity: getComputedStyle(c).opacity },
      ghost: document.querySelector(".now-ghost")?.childElementCount,
      scrim: getComputedStyle(document.querySelector(".now-scrim")!).visibility,
    };
  });
  expect(still.transform).toBe("none");
  expect(still.willChange).toBe("auto");
  expect(still.inline).not.toContain("transform");
  expect(still.cover.opacity).toBe("1");
  expect(still.ghost).toBe(0);
  expect(still.scrim).toBe("hidden");
  const up = await frames(page);
  expect(up.length).toBeGreaterThan(5);
  // only transform and opacity were written, on promoted layers
  expect([...new Set(up.flatMap((f) => f.props))].sort()).toEqual(["transform"]);
  expect(up.every((f) => f.willChange === "transform")).toBe(true);
  // it starts near the bottom edge and comes up without ever passing its place (critically damped)
  expect(up[0]!.y).toBeGreaterThan(900 * 0.7);
  for (let i = 1; i < up.length; i++) {
    expect(up[i]!.y).toBeLessThanOrEqual(up[i - 1]!.y + 0.01);
    expect(up[i]!.y).toBeGreaterThanOrEqual(0);
  }
  // in step, frame by frame: the backdrop's dim and the cover's place are the same progress as the view's offset
  for (const f of up) {
    const p = f.y / f.h;
    expect(Math.abs(f.dim - (1 - p))).toBeLessThan(0.01);
    expect(f.ghost, "the travelling cover").not.toBeNull();
    expect(Math.abs(f.ghost!.x - (still.cover.x + (src.x - still.cover.x) * p))).toBeLessThan(1.5);
    expect(Math.abs(f.ghost!.y - (still.cover.y + (src.y - still.cover.y) * p))).toBeLessThan(1.5);
    expect(Math.abs(f.ghost!.w - (still.cover.w + (src.width - still.cover.w) * p))).toBeLessThan(1.5);
  }
  // the way out: it stays for its travel, its content takes no press or focus meanwhile (the view itself can be
  // caught again: now-drag below), then it leaves
  await record(page);
  await page.evaluate(() => {
    const v = document.querySelector<HTMLElement>('[data-testid="now-view"]')!;
    const w = window as unknown as { __leaving?: unknown };
    new MutationObserver(() => {
      if (v.dataset.closing && !w.__leaving)
        w.__leaving = {
          hidden: v.getAttribute("aria-hidden"),
          bar: v.querySelector<HTMLElement>(".now-view-bar")!.inert,
          body: v.querySelector<HTMLElement>(".now-view-body")!.inert,
        };
    }).observe(v, { attributes: true });
  });
  await page.getByTestId("now-view-close").click();
  await expect(view).toHaveCount(0, { timeout: 5000 });
  expect(await page.evaluate(() => (window as unknown as { __leaving?: unknown }).__leaving)).toEqual({
    hidden: "true",
    bar: true,
    body: true,
  });
  const down = await frames(page);
  expect(down.length).toBeGreaterThan(5);
  for (let i = 1; i < down.length; i++) expect(down[i]!.y).toBeGreaterThanOrEqual(down[i - 1]!.y - 0.01);
  expect(down[down.length - 1]!.y).toBeGreaterThan(900 * 0.8);
  for (const f of down) expect(Math.abs(f.dim - (1 - Math.min(1, f.y / f.h)))).toBeLessThan(0.01);
  await ctx.close();
});

type Frame = {
  y: number;
  h: number;
  dim: number;
  willChange: string;
  props: string[];
  ghost: { x: number; y: number; w: number } | null;
};
/** every frame Now playing is moving in, from now on: its offset, the backdrop's dim, the travelling cover's place */
const record = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[]; __rec?: number };
    w.__frames = [];
    if (w.__rec) cancelAnimationFrame(w.__rec);
    const tick = () => {
      const v = document.querySelector<HTMLElement>('[data-testid="now-view"]');
      if (v?.hasAttribute("data-moving")) {
        const g = document.querySelector<HTMLElement>(".now-ghost");
        const r = g?.childElementCount ? g.getBoundingClientRect() : null;
        w.__frames.push({
          y: new DOMMatrixReadOnly(getComputedStyle(v).transform).m42,
          h: v.offsetHeight,
          dim: Number(getComputedStyle(document.querySelector(".now-scrim")!).opacity),
          willChange: getComputedStyle(v).willChange,
          props: [...v.style],
          ghost: r ? { x: r.left, y: r.top, w: r.width } : null,
        });
      }
      w.__rec = requestAnimationFrame(tick);
    };
    w.__rec = requestAnimationFrame(tick);
  });
const frames = (page: Page) =>
  page.evaluate(() => (window as unknown as { __frames: unknown[] }).__frames) as Promise<Frame[]>;

/** what a drag of the view must never change: the Booth's playback (window.__tdjBooth, the store the app plays from) */
const music = (page: Page) =>
  page.evaluate(() => {
    const s = (
      window as unknown as { __tdjBooth: { getState: () => Record<string, unknown> } }
    ).__tdjBooth.getState();
    return {
      state: s.state,
      paused: s.paused,
      started: s.started,
      planIndex: s.planIndex,
      master: s.master,
      muted: s.muted,
      cortinaFader: s.cortinaFader,
      position: s.position as number,
    };
  });

/** the first pixels of a press, before it is a drag (useNowDrag.ts SLOP, and one more) */
const SLOP = 7;
/** a mouse drag that moves the view by `dy`: past the slop, then in steps 16 ms apart, then held still */
async function dragBy(page: Page, from: { x: number; y: number }, dy: number, opts: { hold?: boolean } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x, from.y + SLOP);
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(from.x, from.y + SLOP + (dy * i) / steps);
    await page.waitForTimeout(16);
  }
  // the finger rests before it lifts: the release has no velocity, the distance alone decides
  await page.waitForTimeout(140);
  if (!opts.hold) await page.mouse.up();
}

async function openNow(page: Page) {
  await openBooth(page);
  await page.getByTestId("booth-now-full").click();
  const view = page.getByTestId("now-view");
  await expect(view).toBeVisible();
  // the night is playing: a drag of the view must leave it so
  await view.getByTestId("now-play").click();
  await expect
    .poll(async () => (await music(page)).state, { timeout: 30_000 })
    .toMatch(/^(playing|cortina)$/);
  await expect.poll(() => view.evaluate((v) => v.hasAttribute("data-moving")), { timeout: 5000 }).toBe(false);
  // (the drag tests start on the view's grip: a note from the load on the title row — "Featured night loaded", later
  // on a slow runner — is let go first, so the finger lands on the grip, not on the note)
  await expect(page.getByTestId("toast")).toHaveCount(0, { timeout: 15_000 });
  return view;
}

test.describe("Now playing follows the finger", () => {
  test.setTimeout(240_000);
  const phone = async (browser: import("@playwright/test").Browser, reduced = false) => {
    const ctx = await browser.newContext({
      baseURL: BASE,
      viewport: { width: 390, height: 844 },
      reducedMotion: reduced ? "reduce" : "no-preference",
    });
    await ctx.addInitScript(() => {
      try {
        localStorage.setItem("tdj-power", "off");
      } catch {}
    });
    return ctx;
  };
  /** a place on the bar that is no button (its title) */
  const grip = async (page: Page) => {
    const b = (await page.locator(".now-bar-title").boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  test("dragged down 40 % of its height and let go, it closes; the music plays on untouched", async ({
    browser,
  }) => {
    const ctx = await phone(browser);
    const page = await ctx.newPage();
    const view = await openNow(page);
    const before = await music(page);
    const from = await grip(page);
    await dragBy(page, from, 844 * 0.4, { hold: true });
    // mid-drag: the view is under the finger, 1:1, and what lies behind is dimmed in proportion
    const mid = await view.evaluate((v) => ({
      y: new DOMMatrixReadOnly(getComputedStyle(v).transform).m42,
      dim: Number(getComputedStyle(document.querySelector(".now-scrim")!).opacity),
    }));
    expect(Math.abs(mid.y - 844 * 0.4)).toBeLessThan(1);
    expect(Math.abs(mid.dim - 0.6)).toBeLessThan(0.02);
    await page.screenshot({ path: "test-results/now-drag-mid.png" });
    await page.mouse.up();
    await expect(view).toHaveCount(0, { timeout: 5000 });
    await page.screenshot({ path: "test-results/now-drag-closed.png" });
    const after = await music(page);
    expect({ ...after, position: 0 }).toEqual({ ...before, position: 0 });
    expect(after.position).toBeGreaterThanOrEqual(before.position);
    await ctx.close();
  });

  test("dragged down 10 % and let go, it springs back and stays open; the music plays on untouched", async ({
    browser,
  }) => {
    const ctx = await phone(browser);
    const page = await ctx.newPage();
    const view = await openNow(page);
    const before = await music(page);
    await dragBy(page, await grip(page), 844 * 0.1);
    await expect
      .poll(() => view.evaluate((v) => v.hasAttribute("data-moving")), { timeout: 5000 })
      .toBe(false);
    await expect(view).toBeVisible();
    expect(await view.evaluate((v) => getComputedStyle(v).transform)).toBe("none");
    await page.screenshot({ path: "test-results/now-drag-settled.png" });
    const after = await music(page);
    expect({ ...after, position: 0 }).toEqual({ ...before, position: 0 });
    expect(after.position).toBeGreaterThanOrEqual(before.position);
    // it still answers: Escape closes it
    await page.keyboard.press("Escape");
    await expect(view).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });

  test("a flick closes it; the cover drags it only from the top; the seek bar and the transport never do", async ({
    browser,
  }) => {
    const ctx = await phone(browser);
    const page = await ctx.newPage();
    const view = await openNow(page);
    const before = await music(page);
    const y = () => view.evaluate((v) => new DOMMatrixReadOnly(getComputedStyle(v).transform).m42);
    const mid = async (testId: string) => {
      const b = (await view.getByTestId(testId).boundingBox())!;
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    };
    // the seek bar and the transport keep their own gestures: the view does not move under them
    for (const id of ["now-seek", "now-next"]) {
      const at = await mid(id);
      await page.mouse.move(at.x, at.y);
      await page.mouse.down();
      await page.mouse.move(at.x, at.y + 60, { steps: 4 });
      expect(await y(), id).toBe(0);
      // (let go away from the control, so the press is not a tap on it)
      await page.mouse.move(at.x, at.y + 200, { steps: 2 });
      await page.mouse.up();
    }
    await expect(view).toBeVisible();
    // the cover, with the content scrolled: a scroll's, not the view's
    await page.evaluate(() => document.querySelector(".now-view-body")!.scrollTo(0, 60));
    const cover = await mid("now-cover-wrap");
    await page.mouse.move(cover.x, cover.y);
    await page.mouse.down();
    await page.mouse.move(cover.x, cover.y + 80, { steps: 4 });
    expect(await y()).toBe(0);
    await page.mouse.up();
    // at the top, the cover is a handle
    await page.evaluate(() => document.querySelector(".now-view-body")!.scrollTo(0, 0));
    const top = await mid("now-cover-wrap");
    await page.mouse.move(top.x, top.y);
    await page.mouse.down();
    await page.mouse.move(top.x, top.y + 70, { steps: 4 });
    expect(await y()).toBeGreaterThan(50);
    // pulled above the top it gives a little (a rubber band), never 1:1
    await page.mouse.move(top.x, top.y - 120, { steps: 4 });
    const up = await y();
    expect(up).toBeLessThan(0);
    expect(up).toBeGreaterThan(-100);
    await page.waitForTimeout(140);
    await page.mouse.up();
    await expect
      .poll(() => view.evaluate((v) => v.hasAttribute("data-moving")), { timeout: 5000 })
      .toBe(false);
    await expect(view).toBeVisible();
    // a short, fast flick down (well under a quarter of the height) closes it
    const from = await grip(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x, from.y + 30);
    await page.mouse.move(from.x, from.y + 60);
    await page.mouse.move(from.x, from.y + 90);
    await page.mouse.up();
    await expect(view).toHaveCount(0, { timeout: 5000 });
    const after = await music(page);
    expect({ ...after, position: 0 }).toEqual({ ...before, position: 0 });
    await ctx.close();
  });

  test("closing, a press takes it back from where it is (no waiting for the travel to end)", async ({
    browser,
  }) => {
    const ctx = await phone(browser);
    const page = await ctx.newPage();
    const view = await openNow(page);
    // caught in the page, a few frames into the way out (a round trip would be too late on a busy machine)
    const caught = await page.evaluate(
      () =>
        new Promise<{ y: number; closing: boolean }>((done) => {
          const v = document.querySelector<HTMLElement>('[data-testid="now-view"]')!;
          v.querySelector<HTMLElement>('[data-testid="now-view-close"]')!.click();
          const tick = () => {
            const y = new DOMMatrixReadOnly(getComputedStyle(v).transform).m42;
            if (y < 40) return requestAnimationFrame(tick);
            const at = { clientX: 195, clientY: y + 30, pointerId: 7, bubbles: true, isPrimary: true };
            const closing = v.hasAttribute("data-closing");
            v.dispatchEvent(new PointerEvent("pointerdown", { ...at, pointerType: "touch" }));
            v.dispatchEvent(new PointerEvent("pointerup", { ...at, pointerType: "touch" }));
            done({ y, closing });
          };
          requestAnimationFrame(tick);
        }),
    );
    expect(caught.closing).toBe(true);
    expect(caught.y).toBeGreaterThanOrEqual(40);
    // back open, and it answers again
    await expect
      .poll(() => view.evaluate((v) => v.hasAttribute("data-moving")), { timeout: 5000 })
      .toBe(false);
    await expect(view).toBeVisible();
    await expect(view).not.toHaveAttribute("data-closing", /.*/);
    expect(await view.evaluate((v) => getComputedStyle(v).transform)).toBe("none");
    expect(await view.evaluate((v) => v.querySelector<HTMLElement>(".now-view-body")!.inert)).toBe(false);
    await page.getByTestId("now-view-close").click();
    await expect(view).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });

  test("Reduce Motion: the view does not follow; a drag past the threshold closes it on a short fade", async ({
    browser,
  }) => {
    const ctx = await phone(browser, true);
    const page = await ctx.newPage();
    await openBooth(page);
    await page.getByTestId("booth-now-full").click();
    const view = page.getByTestId("now-view");
    await expect(view).toBeVisible();
    const from = await grip(page);
    // short: nothing
    await dragBy(page, from, 844 * 0.1, { hold: true });
    expect(await view.evaluate((v) => getComputedStyle(v).transform)).toBe("none");
    await page.mouse.up();
    await page.waitForTimeout(300);
    await expect(view).toBeVisible();
    // long: still no travel under the finger, then gone
    await dragBy(page, from, 844 * 0.4, { hold: true });
    expect(await view.evaluate((v) => getComputedStyle(v).transform)).toBe("none");
    await page.mouse.up();
    await expect(view).toHaveCount(0, { timeout: 5000 });
    await ctx.close();
  });
});
