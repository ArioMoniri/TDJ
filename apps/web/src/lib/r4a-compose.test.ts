/**
 * DJ round 4 (R4a §3–4): Compose's words.
 *  - a soft opener the DJ chose never reads as a red warning about the tanda after it: a calm line in plain words;
 *  - Turkish never shows two different English words as one Turkish word among Compose's short labels (Arc
 *    "Gentle" and Opening "Soft" were both "Yumuşak").
 */
import type { Tanda } from "@tdj/core";
import { afterEach, describe, expect, it } from "vitest";
import { en } from "./i18n/en";
import { setLocale } from "./i18n/index";
import { tr } from "./i18n/tr";
import { tandaSuccessionView } from "./succession";

afterEach(() => setLocale("en"));

const side = (id: string, energy: number) => ({
  id,
  title: id,
  orchestra: "X",
  orchestraId: "x",
  singer: "Ángel Vargas",
  vocal: true,
  rhythm: "tango",
  year: 1942,
  energy,
  durationSec: 170,
});
const tanda = (orchestra: string, orchestraId: string, energy: number, extra: Partial<Tanda> = {}): Tanda =>
  ({
    index: 0,
    rhythm: "tango",
    orchestra,
    orchestraId,
    singer: "Ángel Vargas",
    vocal: true,
    era: "golden",
    songs: [
      side(`${orchestraId}1`, energy),
      side(`${orchestraId}2`, energy),
      side(`${orchestraId}3`, energy),
    ],
    energy,
    energyCurve: [energy, energy, energy],
    targetEnergy: energy - 10,
    phase: "warmup",
    durationSec: 510,
    cortina: null,
    style: "lyrical",
    ...extra,
  }) as unknown as Tanda;

describe("soft opener line", () => {
  it("never a warning for the soft opener the DJ chose", () => {
    const tandas = [
      tanda("Carlos Di Sarli", "carlos-di-sarli", 44, { softOpening: true, style: "lyrical" }),
      tanda("Ángel D'Agostino", "angel-d-agostino", 80, { style: "rhythmic", targetEnergy: 46 }),
    ];
    // the same pair without the DJ's choice is a warning (the fixture is the reported one)
    const plain = [{ ...tandas[0]!, softOpening: undefined }, tandas[1]!];
    expect(tandaSuccessionView({ tandas: plain } as never, 0)?.tone).toBe("warn");
    for (const l of ["en", "tr"] as const) {
      setLocale(l);
      const v = tandaSuccessionView({ tandas } as never, 0);
      if (!v) continue;
      expect(v.tone).not.toBe("warn");
      expect(v.text).not.toMatch(/back to back|above the plan/);
    }
  });
});

describe("Turkish Compose labels", () => {
  it("two different English labels never share one Turkish word", () => {
    const by = new Map<string, string[]>();
    for (const [k, v] of Object.entries(tr))
      if (k.startsWith("composer.") && typeof v === "string" && v.length < 30)
        by.set(v, [...(by.get(v) ?? []), k]);
    const dupes = [...by.entries()].filter(
      ([, ks]) => new Set(ks.map((k) => (en as Record<string, string>)[k])).size > 1,
    );
    expect(dupes).toEqual([]);
    expect(tr["composer.opening_soft"]).not.toBe(tr["composer.gentle"]);
  });
});
