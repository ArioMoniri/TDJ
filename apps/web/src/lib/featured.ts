"use client";
import { plural, t } from "@/lib/i18n";
import { nightMusicSec } from "./lengths";
import { asExampleNight } from "./exampleNight";
import { lengthText, nightEraLabel } from "./nightName";
import type { Playlist } from "./types";

/** Built-in nights the app ships under /featured/<id>.json: a full Playlist as the engine returns it. */
export const FEATURED = [
  {
    id: "golden-double-peak",
    get title() {
      return t("featured.golden_title");
    },
    /** the shipped night's settings, so the card's era label is the one nightEraLabel gives the loaded night */
    options: { eras: ["golden"], yearRange: [1935, 1945] as [number, number] },
    /**
     * QA fix 2026-11: the shipped night's sides span 1933–1963 (85 % inside 1935–1945): the card says "mostly", as the
     * loaded night's header does: a sample of its years with the same share inside (nightName.test.ts pins both)
     */
    songYears: [1933, 1940, 1940, 1940, 1940, 1940, 1940, 1963] as number[],
    // (wave 2: the night's real length and the one era label, as History and Share print them)
    get sub() {
      return t("featured.golden_sub", { era: nightEraLabel(this) });
    },
  },
] as const;
export type FeaturedId = (typeof FEATURED)[number]["id"];

const cache = new Map<string, Promise<Playlist>>();

/**
 * Fetches a featured night once per session. The shipped file is either a full Playlist or the engine's compact
 * night (seed + options + the tandas as the spec prints them): the compact form is replayed through /api/compose
 * with its seed and explicit options, which reproduces the same night with every field the cards need.
 */
export function loadFeatured(id: FeaturedId): Promise<Playlist> {
  let p = cache.get(id);
  if (!p) {
    // revalidate every time (a 304 when nothing changed): "force-cache" kept a browser on the first copy it saw, so
    // a corrected night (a cortina's artist, new Spotify ids) never reached it and its export dropped that cortina
    p = fetch(`/featured/${id}.json`, { cache: "no-cache" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`featured night ${id}: ${r.status}`))))
      .then(async (j: Playlist & { seed?: number }) => {
        if (!j || !Array.isArray(j.tandas) || !j.tandas.length || !j.options)
          throw new Error("not a playlist");
        // 2026-11: the owner's night, shown to everyone as a neutral example night (lib/exampleNight.ts)
        if (Array.isArray(j.tandas[0]?.songs) && j.id) return asExampleNight(j);
        const { explicit: _e, ...opts } = j.options;
        const seed = j.seed ?? j.options.seed;
        const r = await fetch("/api/compose", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...opts, seed, explicit: Object.keys(opts).filter((k) => k !== "context") }),
        });
        const full = (await r.json()) as Playlist & { error?: string };
        if (!r.ok || full.error) throw new Error(full.error ?? "compose failed");
        return asExampleNight(full);
      });
    cache.set(id, p);
    p.catch(() => cache.delete(id));
  }
  return p;
}

export function featuredMeta(id: string) {
  return FEATURED.find((f) => f.id === id) ?? null;
}

/**
 * 2026-12 (the testers: "compute the featured night's label from the actual set"): its length as it plays, its tanda
 * count and the era its sides span, read from the night itself — the owner's songs are never changed, only described.
 */
export function featuredLabel(p: Pick<Playlist, "tandas" | "options" | "stats"> & Partial<Playlist>): string {
  const sec = nightMusicSec(p as Playlist) ?? p.stats?.durationSec ?? 0;
  return [lengthText(sec), plural("cover.tandas", p.tandas.length), nightEraLabel(p)].join(" · ");
}
