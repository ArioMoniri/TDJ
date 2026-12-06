/**
 * 2026-12 — the DJ walkthrough of 2026-12-05 (docs/reviews/2026-12-05-dj-walkthrough.md), the parts that are logic:
 * item 10 (a malformed Spotify Client ID is never kept and never sent), item 32 (the featured night's exceptions and
 * choices in the DJ's language), item 39 (one time format, plural words).
 */
import { readFileSync } from "node:fs";
import type { LearnedPreferences } from "@tdj/core";
import { afterEach, describe, expect, it } from "vitest";
import { featuredNightLines } from "./featuredLearned";
import { fmtClock, getLocale, plural, setLocale, tIn } from "./i18n";
import { en } from "./i18n/en";
import { tr } from "./i18n/tr";
import { beginAuth } from "./spotify";
import { validSpotifyClientId } from "./spotifyOwnApp";
import { useStore } from "./store";

const GOOD = "0123456789abcdef0123456789abcdef";

describe("item 10: a malformed Spotify Client ID", () => {
  it("is told from a real one by its shape", () => {
    expect(validSpotifyClientId(GOOD)).toBe(true);
    expect(validSpotifyClientId(` ${GOOD} `)).toBe(true);
    for (const bad of [
      "not-a-client-id",
      "abc",
      "",
      null,
      undefined,
      `${GOOD}!`,
      "https://spotify.com/x",
      "a".repeat(65),
    ])
      expect(validSpotifyClientId(bad), String(bad)).toBe(false);
  });

  it("is never kept in the settings", () => {
    useStore.getState().setSettings({ spotifyClientId: GOOD });
    expect(useStore.getState().settings.spotifyClientId).toBe(GOOD);
    useStore.getState().setSettings({ spotifyClientId: "not-a-client-id" });
    expect(useStore.getState().settings.spotifyClientId).toBe("");
    // another setting leaves a good ID alone
    useStore.getState().setSettings({ spotifyClientId: GOOD });
    useStore.getState().setSettings({ aiKeys: {} });
    expect(useStore.getState().settings.spotifyClientId).toBe(GOOD);
    useStore.getState().setSettings({ spotifyClientId: "" });
  });

  it("is never sent to Spotify: the sign-in refuses before it leaves the page", async () => {
    const g = globalThis as { location?: unknown };
    const before = g.location;
    let left = false;
    g.location = {
      origin: "https://tdj.test",
      assign: () => {
        left = true;
      },
    };
    try {
      expect(await beginAuth("not-a-client-id")).toBe(false);
      expect(await beginAuth("")).toBe(false);
      expect(left).toBe(false);
    } finally {
      g.location = before;
    }
  });
});

describe("item 32: the featured night's reasons in the DJ's language", () => {
  const store = JSON.parse(
    readFileSync(new URL("../../../../data/knowledge/dj_preferences.json", import.meta.url), "utf8"),
  ) as LearnedPreferences;
  const was = getLocale();
  afterEach(() => setLocale(was));

  it("names the cortina cultures in Turkish, not in the store's English", () => {
    setLocale("tr");
    const lines = featuredNightLines(store.night, (x) => x).join(" | ");
    expect(lines).not.toMatch(/\bturkish\b/i);
    setLocale("en");
    expect(featuredNightLines(store.night, (x) => x).join(" | ")).not.toMatch(/\bturkish kortina/i);
  });

  it("words an exception from what the tanda mixes, never from the stored English reason", () => {
    for (const k of ["mode", "singer", "years"] as const) {
      expect(tIn("tr", `featuredLearned.mixed.${k}`)).not.toBe(tIn("en", `featuredLearned.mixed.${k}`));
    }
    expect(tIn("tr", "featuredLearned.exception_mixes", { what: "x" })).toContain("x");
    expect(tIn("tr", "praise.featured_reason")).not.toMatch(/[A-Za-z]+ tanda was/);
  });
});

describe("item 39: one time format and plural words", () => {
  const was = getLocale();
  afterEach(() => setLocale(was));

  it("writes a time of day the same way in every language: the device's 12- or 24-hour habit", () => {
    const at = new Date(2026, 11, 5, 21, 55);
    const twelve = !!new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12;
    setLocale("en");
    const e = fmtClock(at);
    setLocale("tr");
    const t = fmtClock(at);
    if (twelve) {
      expect(e).toMatch(/^9:55/);
      expect(t).toMatch(/9:55/);
    } else {
      expect(e).toBe("21:55");
      expect(t).toBe("21:55");
    }
    expect(fmtClock("not a date")).toBe("");
  });

  it("counts nights and results with a singular", () => {
    setLocale("en");
    expect(plural("history.kept", 1)).toBe("1 night kept · last 50");
    expect(plural("history.kept", 3)).toBe("3 nights kept · last 50");
    expect(plural("library.results_n", 1)).toBe("1 result");
    expect(plural("library.results_n", 2)).toBe("2 results");
  });

  it("calls the product T-DJ and the person who runs a site one thing", () => {
    for (const [k, v] of Object.entries(en)) {
      // (the one exception is the app-only "TDJ server" label: the Settings search finds it by that one word, and
      // "T-DJ server" would be answered by every row whose help names T-DJ; lib/settingsIndex.test.ts holds it)
      if (k === "appConnections.tdj_server") continue;
      expect(v, k).not.toMatch(/\bTDJ (server|suggests|keeps|user|compose)/);
      expect(v, k).not.toMatch(/\borganiser\b|person who runs this T-DJ site|whoever runs this server/i);
      // a UI text links to a guide: it never prints a file path of the repository
      expect(v, k).not.toMatch(/docs\/[A-Za-z_]+\.md/);
    }
    expect(Object.keys(tr).length).toBe(Object.keys(en).length);
  });
});
