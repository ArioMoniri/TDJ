/**
 * The app's colour coding in one place (2026-12): the rhythm of a tanda, the Floor's stage of a tanda, and the energy
 * levels. Each entry names the CSS custom property (app/colour-tokens.css holds the values, light and dark) and its
 * light-theme hex for places that cannot read a variable (canvas, exported images). A colour never travels alone:
 * the badge's word and glyph, the curve's marker shape (dot, ring, square, diamond) carry the same meaning.
 */
export type Rhythm = "tango" | "vals" | "milonga" | "cortina";
export type Stage = "invite" | "start" | "fine" | "last";

export const RHYTHM_TOKENS: Record<Rhythm, { solid: string; fg: string; bg: string; hex: string }> = {
  tango: {
    solid: "var(--rhythm-tango)",
    fg: "var(--rhythm-tango-fg)",
    bg: "var(--rhythm-tango-bg)",
    hex: "#a10c41",
  },
  vals: {
    solid: "var(--rhythm-vals)",
    fg: "var(--rhythm-vals-fg)",
    bg: "var(--rhythm-vals-bg)",
    hex: "#206e7a",
  },
  milonga: {
    solid: "var(--rhythm-milonga)",
    fg: "var(--rhythm-milonga-fg)",
    bg: "var(--rhythm-milonga-bg)",
    hex: "#434bd4",
  },
  cortina: {
    solid: "var(--rhythm-cortina)",
    fg: "var(--rhythm-cortina-fg)",
    bg: "var(--rhythm-cortina-bg)",
    hex: "#625e59",
  },
};
export const STAGE_TOKENS: Record<Stage, string> = {
  invite: "var(--stage-invite)",
  start: "var(--stage-start)",
  fine: "var(--stage-fine)",
  last: "var(--stage-last)",
};
/** energy 1 (calm) … 5 (driving): blue → indigo → purple → pink → red, darker as it rises in light, lighter in dark */
export const ENERGY_TOKENS = [1, 2, 3, 4, 5].map((n) => `var(--energy-${n})`);

/** the solid fill of a rhythm, for an SVG `style.fill` (a presentation attribute cannot read a variable) */
export const rhythmFill = (r: string): string =>
  RHYTHM_TOKENS[(r as Rhythm) in RHYTHM_TOKENS ? (r as Rhythm) : "tango"].solid;
