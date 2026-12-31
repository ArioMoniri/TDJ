import { expect, type Page, test } from "@playwright/test";
import { openAllFolds, openFold } from "./settingsFolds";

/**
 * 2026-11 — Settings in categories with one search (components/settings/SettingsShell.tsx, lib/settingsIndex.ts), on
 * a desktop, an iPad and a phone (playwright.config.ts: settings-desktop / settings-ipad / settings-phone). The
 * categories beside a pane from a 640 px content width (desktop, iPad portrait), the iOS drill-down below it (phone).
 * SETTINGS_SHOTS=<dir> also saves the screens.
 */
const SHOTS = process.env.SETTINGS_SHOTS;
// 2026-12: nine categories (Appearance and Battery are part of General, Rooms of Connections)
const CATS = ["general", "booth", "audio", "keyboard", "night", "library", "connections", "ai", "about"];
/** the categories that became part of another pane: the old address → the pane and the part it lands on */
const LEGACY = [
  ["appearance", "general", '[data-setting="theme"]'],
  ["battery", "general", '[data-testid="settings-power"]'],
  ["rooms", "connections", "#settings-rooms-open"],
] as const;
const isPhone = () => test.info().project.name === "settings-phone";
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${test.info().project.name.slice(9)}-${name}.png` });
};

/** the element's box lies inside the viewport */
async function inView(page: Page, selector: string) {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > 0 && r.top < window.innerHeight && r.height > 0;
    });
}

/** horizontal overflow of the page, and any visible element sticking out of the viewport */
async function overflow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    if (document.documentElement.scrollWidth > vw + 1)
      out.push(`page ${document.documentElement.scrollWidth} > ${vw}`);
    for (const el of document.querySelectorAll<HTMLElement>('[data-testid="settings"] *')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      // (a clipped child of a scroller or a clipped box is not on screen)
      let clipped = false;
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement)
        if (getComputedStyle(p).overflowX !== "visible") clipped = true;
      if (!clipped && r.right > vw + 1) out.push(`${el.tagName}.${el.className} → ${Math.round(r.right)}`);
    }
    return out.slice(0, 8);
  });
}

/**
 * The light on a revealed setting lasts 2.4 s by design: it is recorded as it is lit, so a loaded runner's waits for
 * the scroll can't outlast it. `lit(page, sel)`: was an element matching `sel`, or one inside it, lit up?
 */
async function recordFlashes(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __flashed: Element[] };
    w.__flashed = [];
    new MutationObserver((ms) => {
      for (const m of ms)
        if ((m.target as Element).hasAttribute("data-flash")) w.__flashed.push(m.target as Element);
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ["data-flash"] });
  });
}
const lit = (page: Page, sel: string) =>
  page.evaluate(
    (s) =>
      (window as unknown as { __flashed: Element[] }).__flashed.some((e) => e.matches(s) || !!e.closest(s)),
    sel,
  );

test("the categories render: a list with icons beside one pane, or the phone's grouped list", async ({
  page,
}) => {
  await page.goto("/settings");
  const nav = page.getByTestId("settings-nav");
  await expect(nav).toBeVisible();
  for (const c of CATS) await expect(page.getByTestId(`settings-cat-${c}`)).toBeVisible();
  await expect(nav.locator(".group-inset")).toHaveCount(5);
  await expect(page.getByTestId("settings-cat-booth")).toContainText("Booth & Playback");
  // every row a 44 px target under a finger; 2026-12 (app/redesign-mac.css): with a mouse or trackpad, beside the
  // pane, the categories are System Settings' 32 px source-list rows (never under 28 px)
  const min = (await page.evaluate(() => matchMedia("(hover: hover) and (pointer: fine)").matches)) ? 28 : 44;
  const small = await nav
    .locator("a")
    .evaluateAll(
      (els, min) => els.filter((e) => e.getBoundingClientRect().height < min).map((e) => e.textContent),
      min,
    );
  expect(small).toEqual([]);
  await expect(page.locator("#settings-search")).toBeVisible();
  if (isPhone()) {
    // the list alone; a category opens as its own page, and Back returns to the list
    await expect(page.getByTestId("settings-pane-general")).toBeHidden();
    await shot(page, "list");
    await page.getByTestId("settings-cat-general").click();
    await expect(page).toHaveURL(/\/settings\?section=general$/);
    await expect(page.getByTestId("settings-pane-general")).toBeVisible();
    await expect(nav).toBeHidden();
    await expect(page.getByRole("radiogroup", { name: "Theme" })).toBeVisible();
    await shot(page, "general");
    await page.getByTestId("settings-back").click();
    await expect(nav).toBeVisible();
    await expect(page.getByTestId("settings-pane-general")).toBeHidden();
    await expect(page).toHaveURL(/\/settings$/);
  } else {
    // General shows beside the list; a category swaps the pane in place
    await expect(page.getByTestId("settings-pane-general")).toBeVisible();
    await expect(page.getByTestId("settings-cat-general")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("settings-back")).toBeHidden();
    await shot(page, "general");
    await page.getByTestId("settings-cat-night").click();
    await expect(page.getByTestId("settings-pane-night")).toBeVisible();
    await expect(page.getByTestId("settings-pane-general")).toBeHidden();
    await expect(page.getByTestId("settings-cat-night")).toHaveAttribute("aria-current", "page");
    await expect(page).toHaveURL(/\/settings\?section=night$/);
    await expect(nav).toBeVisible();
    await shot(page, "night");
  }
  // one pane at a time (the phone's list: none)
  await expect(page.locator("[data-settings-section]:visible")).toHaveCount(isPhone() ? 0 : 1);
});

test("search finds a setting by its label, a synonym and a Turkish word, and lands on it", async ({
  page,
}) => {
  await page.goto("/settings");
  const search = page.locator("#settings-search");
  // ⌘F / Ctrl+F focuses the search
  await page.locator("body").click({ position: { x: 2, y: 2 } });
  await page.keyboard.press("ControlOrMeta+f");
  await expect(search).toBeFocused();
  // a synonym
  await page.keyboard.type("dark mode");
  const results = page.getByTestId("settings-results");
  await expect(results).toBeVisible();
  await expect(results.getByTestId("settings-result-theme")).toBeVisible();
  // (2026-12: the theme is in General, which Appearance became part of)
  await expect(results.locator(".section-head").first()).toHaveText(/General/i);
  // … and a synonym whose setting is in another category than the pane on screen
  await search.fill("hotkey");
  await expect(results.locator('[data-testid^="settings-result-"]').first()).toHaveAttribute(
    "data-testid",
    "settings-result-shortcuts",
  );
  // 2026-12 (the DJ walkthrough, item 30: "General stays highlighted while the results come from another category"):
  // while searching, the list lights the category of the result that Enter would open, and no other
  const nav = page.locator(".settings-nav-row:visible");
  if ((await nav.count()) > 0) {
    await expect(page.locator('.settings-nav-row[aria-current="true"]')).toHaveText(/Keyboard/);
    await expect(page.locator('.settings-nav-row[aria-current="page"]')).toHaveCount(0);
    await expect(page.locator(".settings-nav-row[aria-current]")).toHaveCount(1);
  }
  // Esc clears
  await page.keyboard.press("Escape");
  await expect(search).toHaveValue("");
  await expect(results).toBeHidden();
  // a Turkish word, without its Turkish letters too
  await search.fill("kulaklık");
  await expect(results.locator('[data-testid^="settings-result-"]').first()).toHaveAttribute(
    "data-testid",
    "settings-result-outputs",
  );
  await search.fill("kulaklik");
  await expect(results.getByTestId("settings-result-outputs")).toBeVisible();
  // nothing found says so
  await search.fill("zzqx");
  await expect(results).toContainText("No settings match");
  // a label: the result opens its category, scrolls to the row and lights it up
  await search.fill("cortina play length");
  await shot(page, "search");
  await results.getByTestId("settings-result-cortina-length").click();
  await expect(page.getByTestId("settings-pane-night")).toBeVisible();
  await expect(page).toHaveURL(/section=night/);
  await expect(search).toHaveValue("");
  const row = page.locator('[data-setting="cortina-length"]');
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("data-flash", "");
  await expect.poll(() => inView(page, '[data-setting="cortina-length"]')).toBe(true);
  await shot(page, "landed");
  // Enter takes the first result
  if (isPhone()) await page.getByTestId("settings-back").click();
  await search.fill("battery saver");
  await search.press("Enter");
  await expect(page.getByTestId("settings-pane-battery")).toBeVisible();
  await expect(page.getByTestId("settings-power")).toBeVisible();
});

test("deep links: a category, an old anchor and a sign-in coming back", async ({ page }) => {
  await page.goto("/settings?section=ai");
  await expect(page.getByTestId("settings-pane-ai")).toBeVisible();
  await expect(page.getByTestId("ai-models")).toBeVisible();
  // the anchors other pages link to
  await page.goto("/settings#settings-keyboard");
  await expect(page.getByTestId("settings-pane-keyboard")).toBeVisible();
  await expect.poll(() => inView(page, "#settings-keyboard")).toBe(true);
  await page.goto("/settings#lyrics-sources");
  await expect(page.getByTestId("settings-pane-connections")).toBeVisible();
  await expect.poll(() => inView(page, "#lyrics-sources")).toBe(true);
  await page.goto("/settings#connections");
  await expect(page.locator("#connections")).toBeVisible();
  await page.goto("/settings#connectors");
  await expect(page.locator("#connectors")).toBeVisible();
  await page.goto("/settings#ai-key");
  await expect(page.getByTestId("settings-pane-ai")).toBeVisible();
  await expect(page.locator("#ai-status")).not.toContainText("Checking", { timeout: 20_000 });
  const key = page.locator("#ai-key");
  if (await key.count()) await expect.poll(() => inView(page, "#ai-key")).toBe(true);
  // an element that arrives late (the Booth's audio groups load once the page is idle)
  await page.goto("/settings?section=audio");
  await expect(page.getByTestId("settings-booth-audio")).toBeVisible({ timeout: 20_000 });
  // a service's sign-in comes back to Connections
  await page.goto("/settings?connected=dropbox");
  await expect(page.getByTestId("settings-pane-connections")).toBeVisible();
  // 2026-12: a category that became part of another pane still opens: that pane, scrolled to the part, lit up
  await recordFlashes(page);
  for (const [old, pane, part] of LEGACY) {
    await page.goto(`/settings?section=${old}`);
    await expect(page.getByTestId(`settings-pane-${pane}`)).toBeVisible();
    await expect(page.getByTestId(`settings-pane-${old}`)).toBeVisible();
    await expect(page.locator(part)).toBeVisible();
    await expect.poll(() => inView(page, part)).toBe(true);
    await expect.poll(() => lit(page, `[data-testid="settings-pane-${old}"]`)).toBe(true);
    await page.goto(`/settings#${old}`);
    await expect(page.getByTestId(`settings-pane-${pane}`)).toBeVisible();
    await expect.poll(() => inView(page, part)).toBe(true);
  }
  // an unknown section falls back to the list (phone) or General
  await page.goto("/settings?section=nope");
  if (isPhone()) await expect(page.getByTestId("settings-nav")).toBeVisible();
  else await expect(page.getByTestId("settings-pane-general")).toBeVisible();
});

test("no horizontal overflow in any category, at the device width and at 320 px", async ({ page }) => {
  test.setTimeout(180_000);
  const widths = isPhone() ? [0, 320] : [0];
  for (const w of widths) {
    if (w) await page.setViewportSize({ width: w, height: 640 });
    await page.goto("/settings");
    await page.waitForTimeout(300);
    expect(await overflow(page), `list @${w || "device"}`).toEqual([]);
    for (const c of CATS) {
      await page.goto(`/settings?section=${c}`);
      await expect(page.getByTestId(`settings-pane-${c}`)).toBeVisible();
      await page.waitForTimeout(c === "audio" || c === "booth" ? 2000 : 300);
      // (2026-12: with the pane's folds open, as it was measured before they folded)
      await openAllFolds(page);
      expect(await overflow(page), `${c} @${w || "device"}`).toEqual([]);
    }
    await page.goto("/settings");
    await page.locator("#settings-search").fill("transition");
    await expect(page.getByTestId("settings-results")).toBeVisible();
    expect(await overflow(page), `results @${w || "device"}`).toEqual([]);
    if (w === 320) await shot(page, "320-results");
  }
});

test.describe("dark", () => {
  test.use({ colorScheme: "dark" });
  test("the categories and a pane read in dark mode", async ({ page }) => {
    await page.goto(isPhone() ? "/settings" : "/settings?section=booth");
    await expect(page.getByTestId("settings-nav")).toBeVisible();
    await page.waitForTimeout(500);
    await shot(page, "dark");
    // the content sits on the cell surface: no glass (backdrop blur) inside Settings
    const blurred = await page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('[data-testid="settings"] *')].filter(
          (e) => getComputedStyle(e).backdropFilter !== "none" && !e.closest(".bar-edge"),
        ).length,
    );
    expect(blurred).toBe(0);
  });
});

/**
 * 2026-12 (owner: "make sure settings categorization and ux is better and less overwhelming"): the rarely touched
 * groups fold under a named row. A fold stays as the DJ left it on this device; a search result or a deep link to a
 * setting inside one opens it, scrolls to the row and lights it up; and a pane of plain choices can be reset, after a
 * confirmation.
 */
test("a pane shows its essentials; a fold opens, stays open on this device, and closes again", async ({
  page,
}) => {
  await page.goto("/settings?section=night");
  const fold = page.getByTestId("settings-fold-learned");
  const head = fold.locator(":scope > .fold-head");
  await expect(head).toBeVisible();
  await expect(head).toHaveAttribute("aria-expanded", "false");
  // the essentials are on screen, what T-DJ learned is not
  await expect(page.locator('[data-setting="tanda-one-voice"]')).toBeVisible();
  await expect(page.getByTestId("floor-learning")).toBeHidden();
  // no pane shows more than about seven groups (and its folds) before a fold is opened
  for (const c of CATS) {
    await page.goto(`/settings?section=${c}`);
    await expect(page.getByTestId(`settings-pane-${c}`)).toBeVisible();
    await page.waitForTimeout(c === "audio" || c === "booth" ? 2000 : 300);
    const n = await page.getByTestId(`settings-pane-${c}`).locator(".group-inset:visible").count();
    expect(n, `${c}: groups on screen`).toBeLessThanOrEqual(8);
  }
  await page.goto("/settings?section=night");
  await openFold(page, "learned");
  await expect(page.getByTestId("floor-learning")).toBeVisible();
  await expect(head).toHaveAttribute("aria-expanded", "true");
  // the head is a 44 px target
  expect((await head.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  // remembered on this device
  await page.reload();
  await expect(page.getByTestId("floor-learning")).toBeVisible();
  await expect(head).toHaveAttribute("aria-expanded", "true");
  await head.click();
  await expect(page.getByTestId("floor-learning")).toBeHidden();
  await page.reload();
  await expect(page.getByTestId("settings-pane-night")).toBeVisible();
  await expect(page.getByTestId("floor-learning")).toBeHidden();
});

test("a search result and a deep link open the fold that holds the setting, scroll to it and light it up", async ({
  page,
}) => {
  await recordFlashes(page);
  await page.goto("/settings");
  const search = page.locator("#settings-search");
  for (const [q, id, row, pane] of [
    ["Learn from floor reactions", "floor-learn-switch", '[data-setting="floor-learn-switch"]', "night"],
    ["Era badges", "indicator-era", '[data-setting="indicator-era"]', "general"],
    ["Tango tandas", "transition-tango", '[data-setting="transition-tango"]', "booth"],
    ["Controller", "controller", '[data-testid="settings-booth-controller"]', "audio"],
  ] as const) {
    if (isPhone() && !(await search.isVisible())) await page.getByTestId("settings-back").click();
    await search.fill(q);
    const first = page.locator('[data-testid^="settings-result-"]').first();
    await expect(first).toHaveAttribute("data-testid", `settings-result-${id}`);
    await first.click();
    await expect(page.getByTestId(`settings-pane-${pane}`)).toBeVisible();
    await expect(page.locator(row).first()).toBeVisible({ timeout: 20_000 });
    await expect.poll(() => inView(page, row)).toBe(true);
    await expect.poll(() => lit(page, row)).toBe(true);
    await shot(page, `fold-${id}`);
  }
  // an address with the setting's own anchor: the Booth's keys are folded under "Booth shortcuts"
  await page.evaluate(() => localStorage.removeItem("tdj-settings-folds-v1"));
  await page.goto("/settings#keys-reset-all");
  await expect(page.getByTestId("settings-pane-keyboard")).toBeVisible();
  await page.goto("/settings#data-sources");
  await expect(page.getByTestId("settings-pane-library")).toBeVisible();
  await expect(page.locator("#data-sources")).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => inView(page, "#data-sources")).toBe(true);
});

test("Reset this section asks first, then puts the pane's settings back and nothing else", async ({
  page,
}) => {
  await page.goto("/settings?section=booth");
  const confirm = page.getByRole("switch", { name: "Confirm actions that change the song" });
  await expect(confirm).toBeChecked();
  // (a click before the page hydrates is lost: until the switch reads off)
  await expect(async () => {
    if ((await confirm.getAttribute("aria-checked")) === "true") await confirm.click();
    await expect(confirm).not.toBeChecked({ timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await page.getByTestId("settings-playback").getByRole("radio", { name: "Play only it" }).click();
  const stored = () =>
    page.evaluate(() => {
      for (let i = 0; i < localStorage.length; i++) {
        const v = localStorage.getItem(localStorage.key(i)!) ?? "";
        if (v.includes('"reduceGlass"')) return JSON.parse(v).state.settings as Record<string, unknown>;
      }
      return null;
    });
  await expect.poll(async () => (await stored())?.tapPlay).toBe("only");
  const theme = (await stored())?.theme;
  const reset = page.locator('[data-setting="reset-booth"]');
  await reset.scrollIntoViewIfNeeded();
  await reset.click();
  const sheet = page.getByTestId("settings-reset-sheet");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Your transitions, outputs and controller are kept.");
  // nothing changed yet; Escape leaves everything as it is
  expect((await stored())?.tapPlay).toBe("only");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(confirm).not.toBeChecked();
  await reset.click();
  await page.locator("#settings-reset-confirm-booth").click();
  await expect(sheet).toBeHidden();
  await expect(confirm).toBeChecked();
  await expect(
    page.getByTestId("settings-playback").getByRole("radio", { name: "Play only it" }),
  ).not.toBeChecked();
  await expect.poll(async () => (await stored())?.tapPlay ?? null).toBeNull();
  expect((await stored())?.boothConfirm ?? null).toBeNull();
  // another pane's setting is untouched
  expect((await stored())?.theme).toBe(theme);
});
