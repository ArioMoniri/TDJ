import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "./i18n/en";
import { tr } from "./i18n/tr";

/** r6b: the Guide's Tonight factors read as DJ copy in en and tr, one key per factor/option of the research model */
const model = JSON.parse(
  readFileSync(new URL("../../../../data/knowledge/context_factors.json", import.meta.url), "utf8"),
) as {
  factors:
    | Array<{ id: string; options: Array<{ id: string }> }>
    | Record<string, { options: Record<string, { id?: string }> }>;
};
const factors = Array.isArray(model.factors)
  ? model.factors.map((f) => ({ id: f.id, options: f.options.map((o) => o.id) }))
  : Object.entries(model.factors).map(([id, f]) => ({
      id,
      options: Object.entries(f.options).map(([k, o]) => o.id ?? k),
    }));
const keys = factors.flatMap((f) => [
  `guideK.${f.id}`,
  ...f.options.flatMap((o) => [`guideK.${f.id}.${o}`, `guideK.${f.id}.${o}.note`]),
]);

describe("Guide knowledge copy", () => {
  it("every factor and option has a label (and options a note) in English and Turkish", () => {
    const missing = keys.filter((k) => !(k in en) || !(k in tr));
    expect(missing).toEqual([]);
  });
  it("reads as plain words: no code-like operators or developer shorthand", () => {
    const bad = keys.flatMap((k) =>
      [en, tr]
        .map((d) => (d as Record<string, string>)[k])
        .filter((v) => /[<>]=?|\bRH\b|\bcap\b|beginnerWeight|energyShift|\bx\d|\bweather\.|->/.test(v ?? "")),
    );
    expect(bad).toEqual([]);
  });
});
