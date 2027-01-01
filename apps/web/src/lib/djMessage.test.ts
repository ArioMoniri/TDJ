import { afterEach, describe, expect, it } from "vitest";
import { autoImproveLine } from "./changes";
import { djMessage, djMessages, tandaNote } from "./djMessage";
import { setLocale } from "./i18n";

/** what no line the DJ reads may carry (wave 2, item 2) */
const ENGINE_WORDS =
  /fell back|\bengine\b|benchmark|take their chairs|no swap keeps|\bT\d{1,2}\b|≥|[a-z]+-[a-z]+:|^\w+:/i;

describe("djMessage: every core fallback in the DJ's words", () => {
  const cases: Array<[string, RegExp]> = [
    [
      "bigFour: Juan D'Arienzo then Aníbal Troilo; Juan D'Arienzo then Carlos Di Sarli (no swap keeps the other rules)",
      // (2026-11, "rarely, not never": the pair is a marked exception, with why and how to part it)
      // (DJ round 5: the app's own choice, never the DJ's to fix)
      /^D'Arienzo and Troilo, D'Arienzo and Di Sarli play back to back tonight: T-DJ kept them together: parting them broke another rule\. Tap Swap on either one to part them\.$/,
    ],
    [
      "bigFour: Juan D'Arienzo again 3 tandas after tanda 4 (≥ 5) (no swap keeps the other rules)",
      /spaced 5 tandas apart tonight; D'Arienzo comes back sooner\./,
    ],
    [
      "bigFour: quartile 2 (tandas 6–11) has no big-four tanda (no swap keeps the other rules)",
      /The second quarter of the night has no big-four tanda\./,
    ],
    [
      "bigFour: no osvaldo-pugliese tanda (no swap keeps the other rules)",
      /Pugliese could not fit in tonight\./,
    ],
    [
      "opening: no Ángel D'Agostino La Cumparsita near 1941; its 1950 version (Ángel Vargas) opens",
      /^D'Agostino has no La Cumparsita from around 1941; the 1950 recording with Ángel Vargas opens instead\.$/,
    ],
    [
      "opening: Rodolfo Biagi has no La Cumparsita; Juan D'Arienzo 1943 (the same rhythmic style) opens",
      /^Biagi has no La Cumparsita near its years \(±12\); D'Arienzo's 1943 version opens instead, in the same rhythmic style\.$/,
    ],
    // 2026-11: the core's note names the window and the nearest own version; the DJ never reads "never recorded"
    [
      "opening: Miguel Caló has no La Cumparsita near its years (±12) — its nearest is 1964; Carlos Di Sarli 1951 (the same lyrical style) opens",
      /^Caló has no La Cumparsita near its years \(±12\); Di Sarli's 1951 version opens instead, in the same lyrical style\.$/,
    ],
    [
      "opening: Lucio Demare has no La Cumparsita near its years (±12); Ricardo Tanturi 1940 (the nearest year) opens",
      /^Demare has no La Cumparsita near its years \(±12\); Tanturi's 1940 version opens instead\.$/,
    ],
    ["opening: no La Cumparsita to open with", /starts with the first tanda/],
    [
      "closer: no Miguel Caló La Cumparsita near 1942–43; its 1951 version closes",
      /^Caló has no La Cumparsita from around 1942–43; the 1951 recording closes instead\.$/,
    ],
    ["closer: no Felicia recording in the index; La Cumparsita closes instead", /No Felicia recording/],
    [
      "closer: no La Cumparsita in 1935–1945; Juan D'Arienzo 1951 closes",
      /No La Cumparsita was recorded in 1935–1945; D'Arienzo's 1951 version closes\./,
    ],
    [
      "opener: Carlos Di Sarli has no tango tanda in the night's years; the opener rule decides",
      /^Di Sarli has no tango tanda in tonight's years, so another orchestra opens\.$/,
    ],
    [
      "ultima: Osvaldo Pugliese has no tanda the night's years and gaps allow; Ricardo Tanturi closes instead",
      /^Pugliese could not take the última tonight; Tanturi closes instead\.$/,
    ],
    [
      "vocalStyle: only 2 tango families sing cantor; every vocal style plays (never mixed in one tanda)",
      /both vocal styles play/,
    ],
    [
      "cortinas: turkish has no Spotify-ready cue; greek / balkan instead",
      /^No turkish cortina plays on Spotify, so greek or balkan play instead\.$/,
    ],
    [
      "family cortinas: only 3 in the pool, fewer than the 21 a night of 22 tandas needs; era-matched cortinas used instead",
      /^Only 3 cortinas match your choice and the night needs 21/,
    ],
  ];
  for (const [raw, want] of cases)
    it(raw.slice(0, 60), () => {
      const out = djMessage(raw);
      expect(out).toMatch(want);
      expect(out).not.toMatch(ENGINE_WORDS);
      expect(out.length).toBeLessThan(180);
    });
  it("an unknown note keeps its words, never its key, ids or tanda codes", () => {
    const out = djMessage("someRule: T16 swapped for juan-d-arienzo-1938a (≥ 3)");
    expect(out).not.toMatch(ENGINE_WORDS);
    expect(out).toMatch(/tanda 16/i);
  });
  it('DJ round 3 (N3): the D\'Arienzo split note names his two tandas, never a count ("twice")', () => {
    const raw =
      "darienzoFamily: D'Arienzo plays twice: his early tanda (tanda 4) keeps to 1936–1937 and his peak tanda (tanda 17) to 1938–1939, so the two do not sound alike";
    const m = djMessage(raw);
    expect(m).toBe(
      "D'Arienzo's early tanda (tanda 4) keeps to 1936–1937 and his peak tanda (tanda 17) to 1938–1939, so the two do not sound alike.",
    );
    expect(djMessage(raw.replace(/^darienzoFamily: /, ""))).toBe(m);
    setLocale("tr");
    expect(djMessage(raw)).not.toMatch(/twice|plays/);
    setLocale("en");
  });
  it("lists each note once", () => {
    expect(
      djMessages(["opening: no La Cumparsita to open with", "opening: no La Cumparsita to open with"]),
    ).toHaveLength(1);
  });
});

describe("tandaNote and the improve line", () => {
  it("drops the engine's bookkeeping from a moved tanda's note", () => {
    const n = tandaNote(
      "the última, Tanturi / Castillo: Pocas Palabras and La Vida Es Corta now play in T16, so Muñeca Brava and Como Se Pianta la Vida (1942) take their chairs; it still ends on Así Se Baila el Tango",
    );
    expect(n).toBe("The última, Tanturi / Castillo, ending on Así Se Baila el Tango");
    expect(n).not.toMatch(ENGINE_WORDS);
  });
  it("leaves a plain note alone", () => {
    expect(tandaNote("Vals de cumpleaños")).toBe("Vals de cumpleaños");
  });
  it("the auto-improve line carries no engine or benchmark numbers", () => {
    const line = autoImproveLine({
      changes: [
        { kind: "tighten", tanda: 3, text: "" },
        { kind: "heatmap", tanda: 5, text: "" },
      ],
      before: { score: 86, inRange: 15, scored: 18 },
      after: { score: 86, inRange: 15, scored: 18 },
    });
    expect(line).toBe("Polished against published DJ sets: 2 changes (one recording period, heatmap years)");
    expect(line).not.toMatch(ENGINE_WORDS);
  });
});

describe("tandaNote in Turkish (QA 2026-11)", () => {
  afterEach(() => setLocale("en"));
  it("the DJ's own tanda and the composer's short notes are said in Turkish; English bookkeeping is left out", () => {
    setLocale("tr");
    expect(tandaNote("the DJ's Canaro valses, instrumental (Desde el Alma 1940, Francia)")).toBe(
      "DJ'in kendi tandası, seçildiği gibi",
    );
    expect(tandaNote("colour tanda · ends with its own La Cumparsita")).toBe(
      "renk tandası · kendi La Cumparsita'sıyla biter",
    );
    expect(tandaNote("Vals de cumpleaños")).toBe("Vals de cumpleaños");
    expect(tandaNote("something the engine wrote")).toBe("");
  });
});
