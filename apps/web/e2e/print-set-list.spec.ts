import { expect, type Page, test } from "@playwright/test";

/**
 * 2026-12 (function check: "Print / PDF set list is missing") — Export → "Print / Save as PDF" opens the print
 * view of the night with every tanda and opens the print dialog (window.print, stubbed here); on paper only the
 * sheet is there, black on white, and no tanda splits across two pages. The Mac app's File → Print Set List…
 * (the `export.print` command) does the same from any page.
 */
declare global {
  interface Window {
    __printed?: number;
  }
}

async function open(page: Page) {
  await page.addInitScript(() => {
    window.__printed = 0;
    window.print = () => {
      window.__printed = (window.__printed ?? 0) + 1;
    };
  });
  await page.goto("/?featured=golden-double-peak");
  await expect(page.locator("#result")).toBeVisible({ timeout: 90_000 });
}

const night = (page: Page) =>
  page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem("tdj-v1") ?? "{}").state?.playlist as {
      name: string;
      tandas: Array<{
        orchestra: string;
        songs: Array<{ title: string }>;
        cortina?: { title: string } | null;
      }>;
    };
    return {
      name: p.name,
      tandas: p.tandas.map((t) => ({
        orchestra: t.orchestra,
        titles: t.songs.map((s) => s.title),
        cortina: t.cortina?.title ?? null,
      })),
    };
  });

test("Export → Print / Save as PDF opens the set list with every tanda and the print dialog", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const want = await night(page);
  expect(want.tandas.length).toBeGreaterThan(10);

  await page.keyboard.press("Meta+e");
  const sheet = page.getByTestId("export-sheet");
  await expect(sheet).toBeVisible();
  const entry = sheet.getByTestId("export-print");
  await expect(entry).toContainText("Print / Save as PDF");
  expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await entry.click();

  await expect(page).toHaveURL(/\/print/);
  const preview = page.getByTestId("print-preview");
  await expect(preview).toBeVisible();
  // every tanda, in order: number and orchestra, each title, its cortina
  const blocks = preview.locator('[data-print="tanda"]');
  await expect(blocks).toHaveCount(want.tandas.length);
  const got = await blocks.evaluateAll((els) =>
    els.map((e) => ({
      head: e.querySelector(".print-title")?.textContent ?? "",
      at: e.querySelector(".print-at")?.textContent ?? "",
      titles: [...e.querySelectorAll(".print-song")].map((s) => s.textContent ?? ""),
      lengths: [...e.querySelectorAll("li .print-len")].map((s) => s.textContent ?? ""),
      cortina: e.querySelector(".print-cortina")?.textContent ?? null,
    })),
  );
  want.tandas.forEach((t, i) => {
    expect(got[i]!.head).toContain(`${i + 1}. ${t.orchestra}`);
    expect(got[i]!.titles.length).toBe(t.titles.length);
    t.titles.forEach((title, j) => expect(got[i]!.titles[j]).toContain(title));
    for (const l of got[i]!.lengths) expect(l).toMatch(/^\d+:\d\d$/);
    if (t.cortina) expect(got[i]!.cortina).toContain(t.cortina);
    expect(got[i]!.at).toMatch(/^\d+:\d\d$/);
  });
  await expect(preview.locator('[data-print="opening"]')).toHaveCount(1);
  await expect(preview.locator('[data-print="closing"]')).toHaveCount(1);

  // the dialog opened once, on its own
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
  await expect(page).not.toHaveURL(/go=1/);
  // and the page's own button opens it again
  await page.getByTestId("print-go").click();
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(2);
  expect((await page.getByTestId("print-go").boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // no start time: time from the start; a start time typed: the clock
  await expect(preview).toHaveAttribute("data-times", "elapsed");
  await page.getByTestId("print-start").fill("21:30");
  await expect(preview).toHaveAttribute("data-times", "clock");
  await expect(preview.locator('[data-print="opening"] .print-at')).toHaveText("21:30");
  await expect(preview.locator(".print-meta")).toContainText("21:30 → ");

  // on paper: only the sheet, black on white, every tanda whole, on A4 and on Letter
  await page.emulateMedia({ media: "print" });
  const paper = await page.evaluate(() => {
    const root = document.querySelector<HTMLElement>("body > .print-root")!;
    const shown = [...document.body.children].filter(
      (e) => e instanceof HTMLElement && getComputedStyle(e).display !== "none" && e.tagName !== "SCRIPT",
    );
    const sheet = root.querySelector<HTMLElement>(".print-sheet")!;
    const block = root.querySelector<HTMLElement>('[data-print="tanda"]')!;
    return {
      onlySheet: shown.length === 1 && shown[0] === root,
      tandas: root.querySelectorAll('[data-print="tanda"]').length,
      color: getComputedStyle(sheet).color,
      background: getComputedStyle(sheet).backgroundColor,
      page: getComputedStyle(document.body).backgroundColor,
      breakInside: getComputedStyle(block).breakInside,
      clock: root.querySelector('[data-print="opening"] .print-at')?.textContent,
    };
  });
  expect(paper).toEqual({
    onlySheet: true,
    tandas: want.tandas.length,
    color: "rgb(0, 0, 0)",
    background: "rgb(255, 255, 255)",
    page: "rgb(255, 255, 255)",
    breakInside: "avoid",
    clock: "21:30",
  });
  for (const format of ["A4", "Letter"] as const) {
    const pdf = await page.pdf({ format, preferCSSPageSize: false });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    // more than one page, and not a page per tanda
    const pages = (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) ?? []).length;
    expect(pages, format).toBeGreaterThan(1);
    expect(pages, format).toBeLessThan(want.tandas.length);
  }
});

test("the Mac menu's Print Set List… opens the set list from any page, and other pages still print themselves", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page);
  const want = await night(page);
  // another page prints as it always did: nothing is hidden when there is no set list on it
  await page.emulateMedia({ media: "print" });
  expect(await page.evaluate(() => getComputedStyle(document.querySelector("main")!).display)).not.toBe(
    "none",
  );
  await page.emulateMedia({ media: null });

  await page.evaluate(() =>
    window.dispatchEvent(
      new CustomEvent("tdj:command", { detail: { id: "export.print" }, cancelable: true }),
    ),
  );
  await expect(page).toHaveURL(/\/print/);
  await expect(page.getByTestId("print-preview").locator('[data-print="tanda"]')).toHaveCount(
    want.tandas.length,
  );
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(1);
  // on the print page the command prints straight away
  const handled = await page.evaluate(
    () =>
      !window.dispatchEvent(
        new CustomEvent("tdj:command", { detail: { id: "export.print" }, cancelable: true }),
      ),
  );
  expect(handled).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__printed)).toBe(2);
});

test("with no night there is nothing to print, and the page says so", async ({ page }) => {
  await page.goto("/print?go=1");
  await expect(page.getByTestId("print-none")).toBeVisible();
  await expect(page.getByTestId("print-go")).toHaveCount(0);
});
