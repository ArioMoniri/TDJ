import { describe, expect, it } from "vitest";
import { en } from "./i18n/en";
import { tr } from "./i18n/tr";
import {
  APP_ARTWORK,
  artistLine,
  boothMeta,
  type MetaLine,
  playerMeta,
  positionState,
  tandaPlace,
} from "./nowPlayingMeta";

const fill = (s: string, v: Record<string, unknown>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k]));
const KEY = {
  tanda: "booth.media.tanda",
  cortina: "booth.media.cortina",
  opening: "booth.media.opening",
  closing: "booth.media.closing",
} as const;
const sayIn = (d: Record<string, string>) => (l: MetaLine) =>
  fill(d[KEY[l.key]]!, l as unknown as Record<string, unknown>);
const say = sayIn(en);

const song = (tanda: number, title: string, singer: string | null = null, rhythm = "Tango") =>
  ({ kind: "track", tanda, title, artist: "Carlos Di Sarli", singer, rhythm }) as const;
const cortina = (tanda: number) =>
  ({
    kind: "cortina",
    tanda,
    title: "Uzun İnce Bir Yoldayım",
    artist: "Aşık Veysel",
    rhythm: "Cortina",
  }) as const;
// opening, tanda 1 (3 songs), cortina, a break, tanda 2 (2 valses), closing
const NIGHT = [
  { ...song(0, "La Cumparsita"), artist: "Juan D'Arienzo" },
  song(1, "Bahía Blanca"),
  song(1, "Verdemar", "Roberto Rufino"),
  song(1, "Indio manso"),
  cortina(2),
  { kind: "break", tanda: 1, title: "Break", artist: "", rhythm: "" } as const,
  song(2, "Desde el alma", null, "Vals"),
  song(2, "Corazón de oro", "Instrumental", "Vals"),
  { kind: "closing", tanda: 3, title: "La Cumparsita", artist: "Carlos Di Sarli", rhythm: "Tango" } as const,
];

describe("the system's Now Playing for the Booth", () => {
  it("a song: its title, the orchestra with the singer, and where the night is", () => {
    expect(boothMeta(NIGHT, 2, say)).toEqual({
      title: "Verdemar",
      artist: "Carlos Di Sarli · Roberto Rufino",
      album: "Tanda 1 of 2 · Tango · song 2 of 3",
      artwork: APP_ARTWORK,
    });
    expect(boothMeta(NIGHT, 7, say)?.album).toBe("Tanda 2 of 2 · Vals · song 2 of 2");
  });
  it("an instrumental names the orchestra alone", () => {
    expect(boothMeta(NIGHT, 1, say)?.artist).toBe("Carlos Di Sarli");
    expect(boothMeta(NIGHT, 7, say)?.artist).toBe("Carlos Di Sarli");
    expect(artistLine("Di Sarli", " ")).toBe("Di Sarli");
    expect(artistLine("", "Rufino")).toBe("Rufino");
  });
  it("a cortina says which tanda it leads to, the opening and the closing say so", () => {
    expect(boothMeta(NIGHT, 4, say)).toMatchObject({
      title: "Uzun İnce Bir Yoldayım",
      artist: "Aşık Veysel",
      album: "Cortina · tanda 2 of 2",
    });
    expect(boothMeta(NIGHT, 0, say)?.album).toBe("Opening · Tango");
    expect(boothMeta(NIGHT, 8, say)?.album).toBe("Last song of the night · Tango");
  });
  it("a break and a missing row show nothing new", () => {
    expect(boothMeta(NIGHT, 5, say)).toBeNull();
    expect(boothMeta(NIGHT, 99, say)).toBeNull();
  });
  it("counts tandas from the songs, not from the cortinas or the closing", () => {
    expect(tandaPlace(NIGHT, 3)).toEqual({ tandas: 2, k: 3, n: 3 });
  });
  it("Turkish has every line, with the same numbers", () => {
    expect(boothMeta(NIGHT, 2, sayIn(tr))?.album).toBe("Tanda 1/2 · Tango · şarkı 2/3");
    for (const i of [0, 4, 8]) expect(boothMeta(NIGHT, i, sayIn(tr))?.album).not.toMatch(/\{/);
  });
  it("carries artwork at both sizes the systems ask for", () => {
    expect(APP_ARTWORK.map((a) => a.sizes)).toEqual(["192x192", "512x512"]);
  });
});

describe("the system's Now Playing for the mini player", () => {
  const t = { title: "Poema", orchestra: "Francisco Canaro", singer: "Roberto Maida" };
  it("a tapped row: the row's own place, else the list, else the app", () => {
    expect(playerMeta({ ...t, where: "Tanda 3" }, "From tanda 3 to the end")).toMatchObject({
      title: "Poema",
      artist: "Francisco Canaro · Roberto Maida",
      album: "Tanda 3",
    });
    expect(playerMeta(t, "Search").album).toBe("Search");
    expect(playerMeta(t).album).toBe("T-DJ");
  });
  it("a cortina never shows a singer", () => {
    expect(playerMeta({ ...t, kind: "cortina" }).artist).toBe("Francisco Canaro");
  });
});

describe("position state", () => {
  it("is clamped into the item, and absent until the length is known", () => {
    expect(positionState(180, 200)).toEqual({ duration: 180, position: 180, playbackRate: 1 });
    expect(positionState(180, -3)?.position).toBe(0);
    expect(positionState(0, 0)).toBeNull();
    expect(positionState(Number.NaN, 4)).toBeNull();
    expect(positionState(30, Number.NaN)?.position).toBe(0);
  });
});
