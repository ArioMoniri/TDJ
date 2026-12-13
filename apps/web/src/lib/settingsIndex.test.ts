import { describe, expect, it } from "vitest";
import { en } from "./i18n/en";
import { tr } from "./i18n/tr";
import {
  fold,
  hashTarget,
  LEGACY_SECTIONS,
  labelsOf,
  legacyAnchor,
  SECTION_GROUPS,
  SECTION_META,
  SECTIONS,
  SETTINGS,
  searchSettings,
  sectionOf,
} from "./settingsIndex";

/** the ids of the settings a query finds, best first */
const ids = (q: string, app = false) => searchSettings(q, { app }).flatMap((g) => g.entries.map((e) => e.id));
const first = (q: string, app = false) => ids(q, app)[0];

describe("the Settings map", () => {
  it("every category is in the phone list once, and every setting sits in a category", () => {
    expect(SECTION_GROUPS.flat().sort()).toEqual([...SECTIONS].sort());
    for (const e of SETTINGS) expect(SECTIONS).toContain(e.section);
    for (const s of SECTIONS) expect(SETTINGS.some((e) => e.section === s)).toBe(true);
  });

  it("ids are unique and every label, help and category text exists in English and Turkish, without placeholders", () => {
    expect(new Set(SETTINGS.map((e) => e.id)).size).toBe(SETTINGS.length);
    const keys = [
      ...SETTINGS.flatMap((e) => [e.label, e.help]),
      ...SECTIONS.flatMap((s) => [SECTION_META[s].title, SECTION_META[s].blurb]),
    ].filter((k): k is keyof typeof en => !!k);
    for (const k of keys) {
      expect(en[k], k).toBeTruthy();
      expect(tr[k], k).toBeTruthy();
      expect(en[k], k).not.toMatch(/\{\w+\}/);
    }
  });

  it("every setting names where it is on the page", () => {
    for (const e of SETTINGS) expect(e.target.length, e.id).toBeGreaterThan(0);
  });
});

describe("searchSettings", () => {
  it("finds a setting by its label", () => {
    expect(first("Reduce transparency")).toBe("reduce-transparency");
    expect(first("battery saver")).toBe("battery-saver");
    expect(first("file naming")).toBe("file-naming");
  });

  it("finds a setting by a synonym", () => {
    expect(first("dark mode")).toBe("theme");
    expect(first("hotkey")).toBe("shortcuts");
    expect(first("midi")).toBe("controller");
    expect(ids("rekordbox")).toContain("dj-apps");
  });

  it("finds a setting by its help text", () => {
    expect(ids("chimes")).toContain("sounds");
  });

  it("finds a setting by a Turkish query, with or without the Turkish letters", () => {
    expect(first("karanlık")).toBe("theme");
    expect(first("kulaklık")).toBe("outputs");
    expect(first("KULAKLIK")).toBe("outputs");
    expect(first("kulaklik")).toBe("outputs");
    expect(first("pil tasarrufu")).toBe("battery-saver");
    expect(first("şarkı sözü")).toBe("lyrics");
    expect(first("dil")).toBe("language");
  });

  it("matches the start of words, every word of the query", () => {
    expect(first("transp")).toBe("reduce-transparency");
    expect(ids("spotify login")).toEqual(["spotify"]);
    expect(ids("zzzz")).toEqual([]);
    expect(ids("   ")).toEqual([]);
  });

  it("groups the results by category, the best category first", () => {
    const g = searchSettings("cortina");
    expect(g[0]!.section).toBe("night");
    expect(g[0]!.entries.map((e) => e.id)).toEqual(
      expect.arrayContaining(["cortina-chorus", "cortina-length", "cortina-follow"]),
    );
    for (const x of g) for (const e of x.entries) expect(e.section).toBe(x.section);
  });

  it("finds the merged rows: my own Spotify app, Check for updates (the apps)", () => {
    expect(first("own spotify app")).toBe("spotify-own-app");
    expect(ids("check for updates", true)).toContain("check-updates");
    expect(ids("check for updates")).not.toContain("check-updates");
  });

  it("an app-only setting shows only in the apps", () => {
    expect(ids("server")).not.toContain("tdj-server");
    expect(ids("server", true)).toContain("tdj-server");
  });
});

describe("deep links", () => {
  it("a hash finds its setting's category; an old anchor still works", () => {
    expect(hashTarget("#ai-key")).toEqual({ id: "ai-key", section: "ai" });
    expect(hashTarget("#app-connections")).toEqual({ id: "app-connections", section: "connections" });
    expect(hashTarget("#settings-keyboard")).toEqual({ id: "settings-keyboard", section: "keyboard" });
    expect(hashTarget("#lyrics-sources")).toEqual({ id: "lyrics-sources", section: "connections" });
    expect(hashTarget("#connections")).toEqual({ id: "", section: "connections" });
    expect(hashTarget("#connectors")).toEqual({ id: "connectors", section: "connections" });
    // 2026-12: Battery is part of General; the old hash lands on that part
    expect(hashTarget("#battery")).toEqual({ id: "settings-battery", section: "general" });
    expect(hashTarget("#settings-rooms")).toEqual({ id: "settings-rooms", section: "connections" });
    expect(hashTarget("#something-else")).toEqual({ id: "something-else", section: null });
  });

  it("a query names a category; a sign-in coming back opens Connections", () => {
    expect(sectionOf({ section: "ai" })).toBe("ai");
    expect(sectionOf({ section: "nope" })).toBeNull();
    // 2026-12: the three categories that became part of another still open: their pane, and the part to land on
    expect(sectionOf({ section: "appearance" })).toBe("general");
    expect(legacyAnchor({ section: "appearance" })).toBe("settings-appearance");
    expect(sectionOf({ section: "battery" })).toBe("general");
    expect(legacyAnchor({ section: "battery" })).toBe("settings-battery");
    expect(sectionOf({ section: "rooms" })).toBe("connections");
    expect(legacyAnchor({ section: "rooms" })).toBe("settings-rooms");
    expect(legacyAnchor({ section: "ai" })).toBeNull();
    for (const l of Object.values(LEGACY_SECTIONS)) expect(SECTIONS).toContain(l.section);
    expect(sectionOf({ error: "spotify_denied" })).toBe("connections");
    expect(sectionOf({ connected: "dropbox" })).toBe("connections");
    expect(sectionOf({})).toBeNull();
  });

  it("folds case and Turkish letters", () => {
    expect(fold("İstanbul KULAKLIK Müzik")).toBe("istanbul kulaklik muzik");
  });
});

/** 2026-12 (function check): queries that found nothing, or the wrong setting first */
describe("every setting is found by its own label", () => {
  it("finds the settings the function check missed", () => {
    expect(first("Always dark in the Booth")).toBe("booth-always-dark");
    expect(first("big four")).toMatch(/^tanda-big-four-/);
    expect(ids("big four")).toEqual(
      expect.arrayContaining(["tanda-big-four-spread", "tanda-big-four-apart"]),
    );
    expect(first("one voice")).toBe("tanda-one-voice");
    expect(first("Tempo band")).toBe("tanda-tempo-band");
    expect(first("Level band")).toBe("tanda-level-band");
    expect(first("Era badges")).toBe("indicator-era");
    expect(first("Learn from floor reactions")).toBe("floor-learn-switch");
    expect(first("Use the featured night's edits")).toBe("featured-use");
    // the switch itself is in Compose and the Booth's night bar: Settings lands on the night's closing rules
    expect(ids("last four").length).toBeGreaterThan(0);
    expect(ids("last four")).toContain("night-closing");
  });

  it('"sync" and "sync code" return the Sync group', () => {
    expect(first("sync")).toBe("sync");
    expect(searchSettings("sync")[0]?.section).toBe("library");
    const code = ids("sync code");
    expect(code.slice(0, 3).every((id) => id.startsWith("sync"))).toBe(true);
    expect(code).toEqual(expect.arrayContaining(["sync", "sync-join", "sync-show-code"]));
    expect(first("eşitleme")).toBe("sync");
    expect(first("eşitleme kodu")).toMatch(/^sync/);
  });

  it('"Key" is the Key indicator, before the AI key', () => {
    const got = ids("Key");
    expect(got[0]).toBe("indicator-key");
    expect(got).toContain("ai-key");
    expect(first("API key")).toBe("ai-key");
    expect(first("Ton")).toBe("indicator-key");
  });

  it("a whole label typed as shown, in English or Turkish, puts its own setting first", () => {
    for (const e of SETTINGS) {
      const labels = [e.label, ...(e.also ?? [])].filter((k): k is keyof typeof en => !!k);
      const shown = [...labels.flatMap((k) => [en[k], tr[k]]), e.name].filter((x): x is string => !!x);
      expect(shown.length, e.id).toBeGreaterThan(0);
      for (const text of shown) {
        if (/\{\w+\}/.test(text)) continue;
        // (two rows may share a label: Deezer the service and Deezer the data source; each leads with the others)
        const same = SETTINGS.filter((x) => labelsOf(x).includes(fold(text))).map((x) => x.id);
        const got = [...ids(text, false), ...ids(text, true)];
        expect(same, `${e.id}: ${text}`).toContain(e.id);
        expect(same, `${e.id}: ${text}`).toContain(got[0]);
        const lead = ids(text, e.only === "app").slice(0, same.length);
        expect(lead, `${e.id}: ${text}`).toContain(e.id);
      }
    }
  });

  it("Turkish synonyms find the new entries", () => {
    expect(first("kabin hep koyu")).toBe("booth-always-dark");
    expect(first("büyük dört")).toMatch(/^tanda-big-four-/);
    expect(first("tek ses")).toBe("tanda-one-voice");
    expect(first("tempo aralığı")).toBe("tanda-tempo-band");
    expect(first("seviye aralığı")).toBe("tanda-level-band");
    expect(first("dönem rozetleri")).toBe("indicator-era");
    expect(first("pist tepkilerinden öğren")).toBe("floor-learn-switch");
    expect(ids("son dört").length).toBeGreaterThan(0);
  });
});
