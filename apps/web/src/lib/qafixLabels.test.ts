/**
 * QA fix (2026-11), the featured night's labels in Compose: the header's era claims only what the night plays
 * ("mostly Golden Age 1935–1945" over sides from 1933 to 1963), one length everywhere (the night's music as it plays,
 * the same number the sidebar and "plays" print), a vocal tanda with an instrumental side reads "Vocal &
 * instrumental", a tango tanda with a vals in it carries "+ Vals", a duet reads in full.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { orchestraLabel, singerLabel } from "@/components/search/SearchChips";
import { modeWords, otherRhythms, tandaTypeWords } from "@/components/ui/TandaTypeBadge";
import { stableSeed } from "./api/engine";
import { failed } from "./api/net";
import { fmtNumber } from "./i18n";
import { nightMusicSec } from "./lengths";
import { lengthText, nightEraLabel, nightSub } from "./nightName";
import { energyWords } from "./succession";
import type { Playlist } from "./types";

const featured = JSON.parse(
  readFileSync(new URL("../../public/featured/golden-double-peak.json", import.meta.url), "utf8"),
) as Playlist;

describe("the featured night's card label", () => {
  it("is read from the set itself: its length as it plays, its tanda count, its era", async () => {
    const { featuredLabel } = await import("./featured");
    const label = featuredLabel(featured);
    expect(label).toBe(
      `${lengthText(nightMusicSec(featured)!)} · ${featured.tandas.length} tandas · ${nightEraLabel(featured)}`,
    );
    expect(label).toContain("25 tandas");
  });
});

describe("the featured night's header", () => {
  it("says “mostly” when sides fall outside its year range (it never claims 1935–1945 alone)", () => {
    expect(nightEraLabel(featured)).toBe("mostly Golden Age 1935–1945");
    const inside = {
      options: { eras: ["golden"], yearRange: [1935, 1945] },
      tandas: [{ songs: [{ year: 1940 }, { year: 1941 }] }],
    };
    expect(nightEraLabel(inside)).toBe("Golden Age 1935–1945");
    const outside = {
      options: { eras: ["golden"], yearRange: [1935, 1945] },
      tandas: [{ songs: [{ year: 1950 }, { year: 1952 }, { year: 1940 }] }],
    };
    expect(nightEraLabel(outside)).toBe("1940–1952");
  });
  it("prints the same length as the sidebar and “plays” (the night's music)", () => {
    const sec = nightMusicSec(featured)!;
    expect(nightSub(featured, sec).startsWith(lengthText(sec))).toBe(true);
    // (before: the engine's planned 4 h 35 min beside "plays 4:37:07")
    expect(lengthText(sec)).toBe("4 h 37 min");
  });
});

describe("a tanda's type says what its sides are", () => {
  const t2 = featured.tandas[1]!;
  const t7 = featured.tandas[6]!;
  const t11 = featured.tandas[10]!;
  it("T2 Di Sarli with an instrumental side and T11 Federico ending instrumental: “Vocal & instrumental”", () => {
    for (const t of [t2, t11]) {
      expect(t.songs.some((s) => !s.vocal)).toBe(true);
      expect(modeWords({ vocal: t.vocal, singer: t.singer, songs: t.songs })).toBe("Vocal & instrumental");
    }
  });
  it("T7 Donato, a tango tanda with a vals: the “+ Vals” chip", () => {
    expect(t7.rhythm).toBe("tango");
    expect(otherRhythms(t7.rhythm, t7.songs)).toEqual(["vals"]);
    expect(
      tandaTypeWords({ rhythm: t7.rhythm, vocal: t7.vocal, singer: t7.singer, songs: t7.songs }),
    ).toMatch(/\+ Vals/);
  });
  it("a duet in full (De Angelis / Dante–Martel)", () => {
    const t9 = featured.tandas[8]!;
    expect(modeWords({ vocal: t9.vocal, singer: t9.singer })).toBe("Vocal · Carlos Dante & Julio Martel");
  });
});

describe("item 10: chips, numbers and choices", () => {
  it("facet chips read as names: a glued credit as two names, the unspecified orchestra as “Other orchestras”", () => {
    // (2026-11, the owner: the full names, lib/orchestraName.ts creditName — "J.ricardo-G.barbieri-J.m.aguilar 52")
    expect(orchestraLabel("J.ricardo-G.barbieri")).toBe("José Ricardo, Guillermo Barbieri (guitars)");
    expect(orchestraLabel("J.ricardo-G.barbieri-J.m.aguilar")).toBe(
      "José Ricardo, Guillermo Barbieri, José María Aguilar (guitars)",
    );
    expect(orchestraLabel("Orquesta (unspecified)")).toBe("Other orchestras");
    expect(orchestraLabel("Carlos Di Sarli")).toBe("Carlos Di Sarli");
    expect(singerLabel("C. Dante - J. Martel")).toBe("Duo · Carlos Dante & Julio Martel");
  });
  it("a count reads with the locale's grouping (“1,068 singers”)", () => {
    expect(fmtNumber(1068)).toBe("1,068");
  });
  it("a service's failure in words (item 12: “MusicBrainz 503”)", () => {
    expect(failed(new Error("MusicBrainz 503"), "MusicBrainz")).toBe("MusicBrainz is busy — try again");
    expect(failed(new Error("Deezer 502"), "Deezer")).toBe("Deezer is not answering — try again later");
    expect(failed(new Error("The operation was aborted"), "Spotify")).toBe(
      "Spotify took too long — try again",
    );
  });
  it("energy steps in plain words (item 12: “energy 0 (plan +2)”)", () => {
    expect(energyWords(4, 0)).toBe("energy up 4");
    // DJ round 3 (N6): never "energy down 2 (the plan lifts 2)" — the step against the plan in one plain clause
    expect(energyWords(0, 2)).toBe("energy level, 2 below the plan");
    expect(energyWords(-2, 2)).toBe("energy down 2, 4 below the plan");
    expect(energyWords(1, 2)).toBe("energy up 1, as planned");
    expect(energyWords(-3, -1)).toBe("energy down 3, 2 below the plan");
    expect(energyWords(4, 2)).toBe("energy up 4, 2 above the plan");
    for (const [a, b] of [
      [-2, 2],
      [1, 2],
      [0, 2],
      [3, -2],
    ] as const)
      expect(energyWords(a, b)).not.toMatch(/\(the plan|plan lifts|plan eases/);
  });
  it("the swap / insert choices are seeded by the night and the slot, never the clock", () => {
    const p = { options: { seed: 42 } } as unknown as Playlist;
    expect(stableSeed(p, 3)).toBe(stableSeed(p, 3));
    expect(stableSeed(p, 3)).not.toBe(stableSeed(p, 4));
    expect(stableSeed(p, 3, 77)).toBe(77);
  });
});
