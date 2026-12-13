import type { Page } from "@playwright/test";

/**
 * 2026-12 — Settings folds its rarely touched groups under a named row (components/Form.tsx FoldGroup `persist`:
 * Indicators, Transitions, Controller, Booth shortcuts, What T-DJ has learned, Sync server, Data sources and
 * storage). A spec that works with a setting inside one opens the fold first, as a DJ does.
 */
export type SettingsFold =
  | "indicators"
  | "transitions"
  | "controller"
  | "booth-keys"
  | "learned"
  | "sync-server"
  | "data";

/** opens one fold of the pane on screen (a no-op when it is open already) */
export async function openFold(page: Page, name: SettingsFold) {
  const fold = page.getByTestId(`settings-fold-${name}`);
  await fold.waitFor({ state: "visible", timeout: 30_000 });
  const head = fold.locator(":scope > .fold-head");
  // (a click before the page hydrates is lost: click until the fold says it is open)
  for (let i = 0; i < 20; i++) {
    if ((await head.getAttribute("aria-expanded")) === "true") return;
    await head.click();
    await page.waitForTimeout(150);
  }
}

/**
 * opens every one of these folds that is on screen: for a spec that checks all a pane holds (what it read before the
 * groups were folded). The folds that were there before (Connections' More services, This site and advanced) stay
 * as the spec finds them.
 */
export async function openAllFolds(page: Page) {
  for (let pass = 0; pass < 6; pass++) {
    const heads = page.locator(
      '[data-testid="settings"] [data-testid^="settings-fold-"]:not([data-open]) > .fold-head:visible',
    );
    const n = await heads.count();
    if (!n) return;
    for (let i = 0; i < n; i++) await heads.nth(0).click();
    await page.waitForTimeout(150);
  }
}
