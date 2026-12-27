import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrast, type Rgb } from "./contrast";

/**
 * 2026-12 — the colour coding (rhythm, the Floor's stage, energy) stays distinguishable under the three
 * dichromacies. Simulated with Machado, Oliveira & Fernandes (2009) at full severity in linear sRGB, compared in
 * CIELAB (ΔE76). A colour never travels alone (word, glyph, marker shape), so the floor is "tellable apart side by
 * side", not "nameable": ΔE ≥ 12 between any two rhythms or stages, ≥ 8 between adjacent energy levels, and the
 * text pairs keep AA (≥ 4.5:1) after the transform.
 */
const css = readFileSync(fileURLToPath(new URL("../app/colour-tokens.css", import.meta.url)), "utf8");
const tok = (name: string, theme: "light" | "dark" = "light"): string => {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`no ${name}`);
  const v = m[1]!.trim();
  const ld = v.match(/^light-dark\(\s*(#[0-9a-f]{6}),\s*(#[0-9a-f]{6})\s*\)$/i);
  return ld ? ld[theme === "light" ? 1 : 2]! : v;
};
const hex = (h: string): Rgb => {
  const n = Number.parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255] as unknown as Rgb;
};
const lin = (c: number) => {
  const x = c / 255;
  return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
};
const gam = (x: number) => {
  const y = Math.min(1, Math.max(0, x));
  return 255 * (y <= 0.0031308 ? 12.92 * y : 1.055 * y ** (1 / 2.4) - 0.055);
};
const M = {
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritan: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const;
type Vision = keyof typeof M | "normal";
const sim = (c: Rgb, v: Vision): Rgb => {
  if (v === "normal") return c;
  const l = [lin(c[0]), lin(c[1]), lin(c[2])];
  return M[v].map((r) => gam(r[0]! * l[0]! + r[1]! * l[1]! + r[2]! * l[2]!)) as unknown as Rgb;
};
const lab = (c: Rgb): [number, number, number] => {
  const [r, g, b] = [lin(c[0]), lin(c[1]), lin(c[2])];
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 / 116) * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
};
const dE = (a: Rgb, b: Rgb) => {
  const [p, q] = [lab(a), lab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};
const VISIONS: Vision[] = ["normal", "protan", "deutan", "tritan"];
const pairs = <T>(xs: T[]) => xs.flatMap((a, i) => xs.slice(i + 1).map((b) => [a, b] as const));
const minDelta = (names: string[], theme: "light" | "dark", v: Vision, adjacent = false) => {
  const cs = names.map((n) => sim(hex(tok(n, theme)), v));
  const ps = adjacent ? cs.slice(1).map((c, i) => [cs[i]!, c] as const) : pairs(cs);
  return Math.min(...ps.map(([a, b]) => dE(a, b)));
};

const RHYTHMS = ["tango", "vals", "milonga", "cortina"];
const STAGES = ["invite", "start", "fine", "last"];

describe("colour coding under colour-blind simulation", () => {
  for (const v of VISIONS) {
    it(`${v}: the four rhythm fills are apart (ΔE ≥ 12)`, () => {
      expect(
        minDelta(
          RHYTHMS.map((r) => `--rhythm-${r}`),
          "light",
          v,
        ),
      ).toBeGreaterThanOrEqual(12);
    });
    for (const theme of ["light", "dark"] as const)
      it(`${v}, ${theme}: the rhythm badges' tints are apart (ΔE ≥ 6) and their text keeps AA`, () => {
        expect(
          minDelta(
            RHYTHMS.map((r) => `--rhythm-${r}-bg`),
            theme,
            v,
          ),
        ).toBeGreaterThanOrEqual(6);
        for (const r of RHYTHMS) {
          const fg = sim(hex(tok(`--rhythm-${r}-fg`, theme)), v);
          const bg = sim(hex(tok(`--rhythm-${r}-bg`, theme)), v);
          expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
        }
      });
    it(`${v}: white text on every rhythm fill keeps AA (the tiles, the number badges)`, () => {
      for (const r of RHYTHMS)
        expect(
          contrast([255, 255, 255] as unknown as Rgb, sim(hex(tok(`--rhythm-${r}`)), v)),
        ).toBeGreaterThanOrEqual(4.5);
    });
    it(`${v}: the Floor's four stages are apart (ΔE ≥ 12)`, () => {
      expect(
        minDelta(
          STAGES.map((s) => `--stage-${s}`),
          "light",
          v,
        ),
      ).toBeGreaterThanOrEqual(12);
    });
    for (const theme of ["light", "dark"] as const)
      it(`${v}, ${theme}: adjacent energy levels are apart (ΔE ≥ 8)`, () => {
        expect(
          minDelta(
            [1, 2, 3, 4, 5].map((n) => `--energy-${n}`),
            theme,
            v,
            true,
          ),
        ).toBeGreaterThanOrEqual(8);
      });
  }
});
