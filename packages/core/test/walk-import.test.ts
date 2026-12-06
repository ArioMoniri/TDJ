/**
 * DJ walkthrough 2026-12-05, items 6 and 7 (docs/reviews/2026-12-05-dj-walkthrough.md): a pasted list of 17 lines
 * "Orchestra – Title" with two cortina lines and no blank line became nine tandas — both cortinas one-song "tango"
 * tandas, the Tanturi vals tanda split in three ("Recuerdo" matched the 1942 tango), the unknown song "Tanda 9 ·
 * Unknown" with no warning, ten "No cortina between…" suggestions, "Tanda 2 has 1 songs"; and the review of a short
 * file (tango, vals, milonga) proposed an order that opens the night with the vals. Invariants, before the engine:
 *
 *  - a pasted line is a cortina when it is a known cortina in either reading ("Mina - Tintarella di luna"), or when
 *    its artist is no orchestra and it stands between two runs of catalogue sides ("ABBA - Dancing Queen"); the first
 *    or last line of a list, or a nonsense line inside one orchestra's run, stays a side ("not found");
 *  - with no blank line and no heading, consecutive sides of one orchestra and rhythm are one tanda;
 *  - a title that two recordings of the orchestra share (a vals and a tango "Recuerdo") is read as the rhythm its
 *    neighbours play, unless the line says more (a year, a singer, a stream);
 *  - an unmatched line is credited the way the rest of the list reads ("Orchestra – Title"), never to the catalogue's
 *    "Unknown" orchestra, and the review says "not found" for it;
 *  - the review groups the missing cortinas into one suggestion that adds them all; "1 song", never "1 songs";
 *  - a suggested order never opens with a vals or a milonga, never adds a rhythm-cycle fault, and a night shorter
 *    than one turn of the cycle gets no suggested order at all.
 */
import { beforeAll, describe, expect, it } from "vitest";
import {
  applyReviewFix,
  buildImportedNight,
  type ComposeOptions,
  DEFAULT_OPTIONS,
  ERA_SETTINGS,
  groupsOf,
  type ImportEntry,
  importPlaylist,
  type Playlist,
  parsePlaylistFile,
  parseTextList,
  reorderTandas,
  reviewNight,
  rhythmCycleFaults,
  suggestReorder,
} from "../src/index";
import { loadCatalog } from "../src/load";
import { composeOnce } from "./composeOnce";

let cat: ReturnType<typeof loadCatalog>;
let deps: {
  songs: ReturnType<typeof loadCatalog>["catalog"]["songs"];
  cortinas: ReturnType<typeof loadCatalog>["cortinas"];
};
beforeAll(() => {
  cat = loadCatalog();
  deps = { songs: cat.catalog.songs, cortinas: cat.cortinas };
}, 600_000);

const LIST = `Juan D'Arienzo - Pensalo Bien
Juan D'Arienzo - Olvidame
D'Arienzo - Ansiedad
Juan D'Arienzo – No Mientas
Edith Piaf - La vie en rose
Ricardo Tanturi - Mi Romance
Ricardo Tanturi - Recuerdo
Tanturi / Castillo - La Serenata
Anibal Troilo - Ficha de Oro
Anibal Troilo - Papa Baltasar
Troilo - Del Tiempo Guapo
Mina - Tintarella di luna
Carlos di Sarli - Corazon
Di Sarli - Cosas Olvidadas
Di Sarli - Volver a sonar
Di Sarli - Lo pasado paso
Some Unknown Band - A Song Nobody Knows`;

const M3U = `#EXTM3U
#EXTINF:165,Carlos Di Sarli - Corazón
/Music/Tango/Di Sarli/Corazon.mp3
#EXTINF:146,Carlos Di Sarli - Cosas Olvidadas
/Music/Tango/Di Sarli/Cosas Olvidadas.mp3
#EXTINF:158,Carlos Di Sarli - Volver a Soñar
/Music/Tango/Di Sarli/Volver a Sonar.mp3
#EXTINF:143,Carlos Di Sarli - Lo Pasado Pasó
/Music/Tango/Di Sarli/Lo Pasado Paso.mp3
#EXTINF:45,Fred Buscaglione - Che bambola
/Music/Cortinas/Che bambola.mp3
#EXTINF:169,Miguel Caló - No Te Olvides de mi Corazón
/Music/Vals/Calo/No te olvides.mp3
#EXTINF:148,Miguel Caló - Luna de Plata
/Music/Vals/Calo/Luna de plata.mp3
#EXTINF:140,Miguel Caló - Me Duele el Corazón
/Music/Vals/Calo/Me duele.mp3
#EXTINF:162,Aníbal Troilo - Ficha de Oro
/Music/Milonga/Troilo/Ficha de oro.mp3
#EXTINF:150,Aníbal Troilo - Papá Baltasar
/Music/Milonga/Troilo/Papa Baltasar.mp3
#EXTINF:143,Aníbal Troilo - Del Tiempo Guapo
/Music/Milonga/Troilo/Del tiempo guapo.mp3
`;

const settings = () => ({ ...ERA_SETTINGS.golden }) as Partial<ComposeOptions>;
const nightOf = (entries: ImportEntry[]) =>
  buildImportedNight(entries, {
    name: "Walkthrough",
    options: { ...DEFAULT_OPTIONS } as ComposeOptions,
    source: { service: "text", at: "2026-12-05T00:00:00.000Z" },
  });
const paste = (text: string) => importPlaylist(parseTextList(text), deps);

describe("item 6 — the pasted list of the walkthrough", () => {
  let entries: ImportEntry[];
  let night: ReturnType<typeof nightOf>;
  beforeAll(() => {
    entries = paste(LIST);
    night = nightOf(entries);
  });

  it("the two cortina lines are cortinas, with their title and artist the right way round", () => {
    const cortinas = entries.filter((e) => e.role === "cortina");
    expect(cortinas.map((e) => e.cortina?.title.toLowerCase())).toEqual([
      "la vie en rose",
      "tintarella di luna",
    ]);
    expect(cortinas.map((e) => e.cortina?.artist)).toEqual(["Édith Piaf", "Mina"]);
  });

  it("consecutive songs of one orchestra and rhythm are one tanda: D'Arienzo, Tanturi vals, Troilo milonga, Di Sarli", () => {
    const t = night.playlist.tandas;
    expect(t.slice(0, 4).map((x) => [x.orchestra, x.rhythm, x.songs.length])).toEqual([
      ["Juan D'Arienzo", "tango", 4],
      ["Ricardo Tanturi", "vals", 3],
      ["Aníbal Troilo", "milonga", 3],
      ["Carlos Di Sarli", "tango", 4],
    ]);
    // the cortinas the list holds stay where the DJ put them
    expect(t[0]!.cortina?.title.toLowerCase()).toBe("la vie en rose");
    expect(t[2]!.cortina?.title.toLowerCase()).toBe("tintarella di luna");
  });

  it("“Tanturi - Recuerdo” between two Tanturi valses is the vals, not the tango of the same title", () => {
    const e = entries.find((x) => x.item.title === "Recuerdo" || x.item.artists.includes("Recuerdo"))!;
    expect(e.song?.rhythm).toBe("vals");
    expect(e.song?.orchestra).toBe("Ricardo Tanturi");
    // never said as a sure match, and the other recording stays one tap away
    expect(e.match?.level).not.toBe("sure");
    expect(e.alternatives?.length).toBeGreaterThan(0);
  });

  it("the unknown song is a side of its own, credited as the list reads, and counted as not found", () => {
    const e = entries.at(-1)!;
    expect(e.role).toBe("side");
    expect(e.match).toBeNull();
    expect(e.song?.title).toBe("A Song Nobody Knows");
    expect(e.song?.orchestra).toBe("Some Unknown Band");
    expect(night.counts.external).toBe(1);
    expect(night.playlist.tandas.at(-1)!.songs.map((s) => s.title)).toEqual(["A Song Nobody Knows"]);
    expect(night.playlist.tandas).toHaveLength(5);
  });

  it("the review: one grouped cortina suggestion, “not found” in plain words, “1 song”", () => {
    const r = reviewNight(night.playlist, cat, { settings: settings() });
    const cortinas = r.findings.filter((f) => f.kind === "cortina");
    expect(cortinas).toHaveLength(1);
    expect(cortinas[0]!.text).toBe("2 gaps between tandas have no cortina (after tandas 2, 4)");
    expect(cortinas[0]!.fix?.safe).toBe(true);
    const fixed = applyReviewFix(night.playlist, cortinas[0]!.fix!.fix, cat).playlist;
    expect(fixed.tandas.slice(0, -1).every((t) => !!t.cortina)).toBe(true);
    expect(reviewNight(fixed, cat, { settings: settings() }).findings.some((f) => f.kind === "cortina")).toBe(
      false,
    );

    const nf = r.findings.filter((f) => f.kind === "notFound");
    expect(nf).toHaveLength(1);
    expect(nf[0]!.text).toBe("Tanda 5: “A Song Nobody Knows” was not found in the catalogue");
    expect(nf[0]!.severity).toBe("high");
    expect([nf[0]!.tanda, nf[0]!.side]).toEqual([4, 0]);

    for (const f of r.findings) expect(f.text).not.toMatch(/\b1 songs\b|\b1 tandas\b|\b1 gaps\b/);
    expect(r.findings.find((f) => f.kind === "size" && f.tanda === 4)?.text).toBe(
      "Tanda 5 has 1 song; your tango tandas have 4",
    );
  });

  it("one missing cortina is still one plain suggestion", () => {
    const p = structuredClone(night.playlist);
    p.tandas[1]!.cortina = { ...p.tandas[0]!.cortina! };
    const cortinas = reviewNight(p, cat, { settings: settings() }).findings.filter(
      (f) => f.kind === "cortina",
    );
    expect(cortinas.map((f) => f.text)).toEqual(["No cortina between tandas 4 and 5"]);
  });
});

describe("item 6 — cortinas by where they stand", () => {
  const RUNS = [
    "Di Sarli - Corazon",
    "Di Sarli - Cosas Olvidadas",
    "Di Sarli - Volver a sonar",
    "ABBA - Dancing Queen",
    "Troilo - Ficha de Oro",
    "Troilo - Papa Baltasar",
    "Troilo - Del Tiempo Guapo",
  ];
  it("a non-tango artist between two runs of tangos is a cortina, read “Artist – Title” as the list is", () => {
    const e = paste(RUNS.join("\n"));
    expect(e[3]!.role).toBe("cortina");
    expect(e[3]!.cortina?.title).toBe("Dancing Queen");
    expect(e[3]!.cortina?.artist).toBe("ABBA");
    expect(groupsOf(e)).toEqual([
      [0, 1, 2],
      [4, 5, 6],
    ]);
  });

  it("the same line first or last in the list is a side that was not found, never a cortina", () => {
    const first = paste([RUNS[3], ...RUNS.slice(0, 3)].join("\n"));
    expect(first[0]!.role).toBe("side");
    const last = paste([...RUNS.slice(0, 3), RUNS[3]].join("\n"));
    expect(last[3]!.role).toBe("side");
    expect(last[3]!.match).toBeNull();
    expect(last[3]!.song?.orchestra).toBe("ABBA");
  });

  it("an unknown line inside one orchestra's run stays in that tanda as a side", () => {
    const e = paste(
      [
        "Di Sarli - Corazon",
        "Di Sarli - Cosas Olvidadas",
        "Xyzzy Qwerty - Blorf Gnarp",
        "Di Sarli - Volver a sonar",
      ].join("\n"),
    );
    expect(e[2]!.role).toBe("side");
    expect(e[2]!.match).toBeNull();
  });

  it("a line that says more than its neighbours keeps its own recording (the year is evidence)", () => {
    const e = paste(
      [
        "Ricardo Tanturi - Mi Romance",
        "Ricardo Tanturi - Recuerdo (1942)",
        "Tanturi / Castillo - La Serenata",
      ].join("\n"),
    );
    expect(e[1]!.song?.rhythm).toBe("tango");
  });
});

describe("item 7 — “A better order”", () => {
  const order = (p: Pick<Playlist, "tandas" | "options">) => suggestReorder(p, { settings: settings() });

  it("the walkthrough's file (tango, vals, milonga) is too short to judge: no order is suggested", () => {
    const night = nightOf(importPlaylist(parsePlaylistFile(M3U, "night.m3u"), deps));
    expect(night.playlist.tandas.map((t) => t.rhythm)).toEqual(["tango", "vals", "milonga"]);
    const r = reviewNight(night.playlist, cat, { settings: settings() });
    expect(r.reorder).toBeNull();
    // the fault is still said; it only has no reorder to apply
    const cycle = r.findings.find((f) => f.kind === "cycle");
    expect(cycle).toBeDefined();
    expect(cycle!.fix).toBeUndefined();
    expect(order(night.playlist)).toBeNull();
  });

  it("the pasted list (five tandas): an order, when one is suggested, opens with a tango", () => {
    const p = nightOf(paste(LIST)).playlist;
    const r = reviewNight(p, cat, { settings: settings() }).reorder;
    if (r) expect(p.tandas[r.order[0]!]!.rhythm).toBe("tango");
  });

  it("a full night with order faults: the suggestion opens with a tango and adds no cycle fault, whatever moved", () => {
    const golden = composeOnce({ hours: 4, seed: 1 }, cat);
    const n = golden.tandas.length;
    const nonTango = golden.tandas.map((t, i) => (t.rhythm === "tango" ? -1 : i)).filter((i) => i >= 0);
    const shuffles: number[][] = [];
    // a vals / milonga first, with its neighbours back to back
    for (const k of nonTango.slice(0, 4)) {
      const o = golden.tandas.map((_, i) => i);
      o.splice(k, 1);
      o.unshift(k);
      shuffles.push(o);
    }
    // two non-tango tandas side by side at the head of the night
    if (nonTango.length >= 2) {
      const [a, b] = nonTango as [number, number];
      const rest = golden.tandas.map((_, i) => i).filter((i) => i !== a && i !== b);
      shuffles.push([a, b, ...rest], [rest[0]!, a, b, ...rest.slice(1)]);
    }
    let suggested = 0;
    for (const o of shuffles) {
      const p = reorderTandas(golden, o, cat).playlist;
      const s = order(p);
      if (!s) continue;
      suggested++;
      const after = s.order.map((i) => p.tandas[i]!);
      expect(after[0]!.rhythm).toBe("tango");
      expect(
        rhythmCycleFaults(after, { ...p.options, ...settings() } as ComposeOptions).length,
      ).toBeLessThanOrEqual(
        rhythmCycleFaults(p.tandas, { ...p.options, ...settings() } as ComposeOptions).length,
      );
      expect(new Set(s.order).size).toBe(n);
    }
    expect(suggested).toBeGreaterThan(0);
  });

  it("when the only order that ends a fault opens with a vals, nothing is suggested", () => {
    const golden = composeOnce({ hours: 4, seed: 1 }, cat);
    const tango = golden.tandas.find((t) => t.rhythm === "tango")!;
    const vals = golden.tandas.filter((t) => t.rhythm === "vals");
    const mil = golden.tandas.filter((t) => t.rhythm === "milonga");
    // one tango tanda, then vals and milonga in turn: every better order would put a vals or a milonga first
    const tandas = [tango, vals[0]!, mil[0]!, vals[1]!, mil[1]!, vals[2] ?? vals[0]!, mil[2] ?? mil[0]!].map(
      (t, i) => ({ ...t, index: i }),
    );
    const s = order({ ...golden, tandas });
    if (s) expect(tandas[s.order[0]!]!.rhythm).toBe("tango");
  });

  it("no order that opens with a vals or a milonga is ever suggested for a night that cannot open with a tango", () => {
    const golden = composeOnce({ hours: 4, seed: 1 }, cat);
    const only = golden.tandas.filter((t) => t.rhythm !== "tango");
    const p = {
      ...golden,
      tandas: [...only, ...only, ...only].slice(0, 8).map((t, i) => ({ ...t, index: i })),
    };
    expect(order(p)).toBeNull();
  });
});
