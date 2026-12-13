import { expect, type Page, test } from "@playwright/test";
import { fold, labelsOf, searchSettings } from "../src/lib/settingsIndex";

/**
 * 2026-12 (function check: Settings search found no result for "Always dark in the Booth", "Tempo band", "Era badges"
 * and others, because the index was written by hand next to the page). This renders every Settings category, takes
 * every row a DJ can act on as it is on the page, types its label into the search (lib/settingsIndex.ts) and expects
 * that row first. A setting added to the page without an index entry fails here.
 *
 * A row is a `.cell` in a category pane that holds a control (a switch, a choice, a picker, a stepper, a field, a
 * key chip) or is itself a button or a link; its label is the element marked `data-row-label` (components/Form.tsx)
 * or `.cell-label`. Rows that only show something (Version, Status, "Nothing yet") are not settings.
 *
 * Not settings but data, each list found through its group's own entry (asserted below):
 */
const DATA_LISTS: Array<{ rows: string; why: string; query: string; group: string }> = [
  {
    rows: '[data-testid="featured-learned"] [data-testid="learned-rule"]',
    why: "the featured night's learned rules: one row per orchestra, song and tanda of that night",
    query: "Learned from your edits to the featured night",
    group: '[data-testid="featured-learned"]',
  },
  {
    rows: '[data-testid="praise-row"]',
    why: "what the DJ praised: one row per comment",
    query: "Learned from your edits to the featured night",
    group: '[data-testid="featured-learned"]',
  },
  {
    rows: '[data-testid="floor-lesson"]',
    why: "what the floor taught: one row per lesson",
    query: "Floor reactions",
    group: '[data-testid="floor-learning"]',
  },
  {
    rows: '[data-testid="connections"] .cell',
    why: "Services and your own keys: one row per service, each opening its own sheet (components/Connections.tsx)",
    query: "Services and your own keys",
    group: '[data-testid="connections"]',
  },
  {
    rows: '[data-testid="model-connections"] [id^="model-"]',
    why: "Keys and agents: one row per provider or agent",
    query: "Keys and agents",
    group: '[data-testid="model-connections"]',
  },
  {
    rows: '[data-testid^="source-"]',
    why: "Data sources: one row per source the DJ added",
    query: "Data sources",
    group: "#data-sources",
  },
  {
    rows: '[data-testid="settings-transitions"] .cell',
    why: "the DJ's transition templates: one row per template",
    query: "Booth · Transitions",
    group: '[data-testid="settings-transitions"]',
  },
  {
    rows: '[data-testid="sync-devices"] .cell',
    why: "the devices that share the sync code: one row per device",
    query: "Sync",
    group: "#settings-sync",
  },
];

interface Found {
  section: string;
  label: string;
  /** index of the row among the page's `.cell` elements (to find it again) */
  at: number;
  marked: boolean;
}

async function rows(page: Page): Promise<Found[]> {
  return page.evaluate(
    (skip) => {
      const cells = [...document.querySelectorAll<HTMLElement>(".cell")];
      const out: Found[] = [];
      cells.forEach((c, at) => {
        const pane = c.closest<HTMLElement>("[data-settings-section]");
        if (!pane) return;
        if (skip.some((s) => c.matches(s))) return;
        // a link out to the page where a key is made (components/ui/KeyLink.tsx) is not a setting
        if (c.matches("[data-key-link]")) return;
        const control = c.querySelector(
          '[role="switch"], [role="radiogroup"], [role="group"] button, select, input, .key-chip',
        );
        const tappable = c.matches("button, a, [role='radio'], [role='checkbox']");
        if (!control && !tappable) return;
        const el =
          c.querySelector<HTMLElement>("[data-row-label]") ?? c.querySelector<HTMLElement>(".cell-label");
        out.push({
          section: pane.dataset.settingsSection ?? "",
          label: (el?.textContent ?? "").replace(/\s+/g, " ").trim(),
          at,
          marked: !!el,
        });
      });
      return out;
    },
    DATA_LISTS.map((d) => d.rows),
  );
}

/** does the entry's target (the first selector on the page, as the shell resolves it) point at this row? */
async function targets(page: Page, selectors: string[], at: number): Promise<boolean> {
  return page.evaluate(
    ({ selectors, at }) => {
      const row = document.querySelectorAll<HTMLElement>(".cell")[at];
      const root = document.querySelector<HTMLElement>('[data-testid="settings"]') ?? document.body;
      for (const s of selectors) {
        let el: HTMLElement | null = null;
        try {
          el = root.querySelector<HTMLElement>(s);
        } catch {}
        if (el) return !!row && (el === row || row.contains(el) || el.contains(row));
      }
      return false;
    },
    { selectors, at },
  );
}

test("every row rendered in Settings is found by its own label, first", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");
  await expect(page.getByTestId("settings-pane-general")).toBeVisible();
  // every category is in the page (the others hidden); the Booth's groups load once the page is idle
  await expect(page.locator('[data-testid="settings-booth-audio"]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-testid="booth-device-sources"]')).toBeAttached({ timeout: 30_000 });
  await expect(page.locator('[data-testid="key-row-edit.undo"]')).toBeAttached({ timeout: 30_000 });
  await page.waitForLoadState("networkidle");

  const found = await rows(page);
  // the page really is all there: every category has rows, and the ones the function check named are among them
  const sections = new Set(found.map((r) => r.section));
  // (2026-12: nine categories; Appearance and Battery are part of General, Rooms of Connections)
  for (const s of ["general", "booth", "audio", "keyboard", "night", "connections", "ai", "library", "about"])
    expect(sections.has(s), `no rows collected in ${s}`).toBe(true);
  const labels = found.map((r) => r.label);
  for (const l of [
    "Always dark in the Booth",
    "One voice per tanda",
    "Tempo band",
    "Level band",
    "Big four spread",
    "Era badges",
    "Learn from floor reactions",
    "Use the featured night's edits",
    "Key",
  ])
    expect(labels, l).toContain(l);
  expect(found.length).toBeGreaterThan(70);

  const problems: string[] = [];
  for (const r of found) {
    const where = `${r.section} › “${r.label}”`;
    if (!r.marked || !r.label) {
      problems.push(`${where}: a row with a control and no label marker (data-row-label / .cell-label)`);
      continue;
    }
    const results = searchSettings(r.label).flatMap((g) => g.entries);
    if (!results.length) {
      problems.push(`${where}: no result`);
      continue;
    }
    // the entries that carry exactly this label come first (two rows may share one: Deezer the service and Deezer
    // the data source); one of them is this row
    const lead: typeof results = [];
    for (const e of results) {
      if (!labelsOf(e).includes(fold(r.label))) break;
      lead.push(e);
    }
    if (!lead.length) {
      problems.push(`${where}: the first result is “${results[0]!.id}”, not a setting with this label`);
      continue;
    }
    let hit = false;
    for (const e of lead) if (await targets(page, e.target, r.at)) hit = true;
    if (!hit)
      problems.push(`${where}: found ${lead.map((e) => e.id).join(", ")}, which do not point at this row`);
  }
  expect(problems, problems.join("\n")).toEqual([]);

  // the data lists left out above are reached through their group
  for (const d of DATA_LISTS) {
    const first = searchSettings(d.query).flatMap((g) => g.entries)[0];
    expect(first, d.query).toBeTruthy();
    const ok = await page.evaluate(
      ({ sel, group }) => {
        const root = document.querySelector('[data-testid="settings"]') ?? document.body;
        const g = root.querySelector(group);
        for (const s of sel) {
          const el = root.querySelector(s);
          if (el) return !!g && (el === g || g.contains(el) || el.contains(g));
        }
        return false;
      },
      { sel: first!.target, group: d.group },
    );
    expect(ok, `${d.why}: “${d.query}” → ${first!.id}`).toBe(true);
  }
});

test("typing a row's label in the search box lands on that row", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/settings");
  const box = page.locator("#settings-search");
  for (const [q, id, row] of [
    ["Always dark in the Booth", "booth-always-dark", '[data-setting="booth-always-dark"]'],
    ["Tempo band", "tanda-tempo-band", '[data-setting="tanda-tempo-band"]'],
    ["Key", "indicator-key", '[data-setting="indicator-key"]'],
  ] as const) {
    await box.fill(q);
    const first = page.locator('[data-testid^="settings-result-"]').first();
    await expect(first).toHaveAttribute("data-testid", `settings-result-${id}`);
    await first.click();
    await expect(page.locator(row)).toBeVisible();
    await expect(page.locator(row)).toBeInViewport();
  }
  // "sync" and "sync code" open the Sync group
  for (const q of ["sync", "sync code"]) {
    await box.fill(q);
    await expect(page.locator('[data-testid^="settings-result-"]').first()).toHaveAttribute(
      "data-testid",
      /settings-result-sync/,
    );
  }
});
