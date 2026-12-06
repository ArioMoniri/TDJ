/**
 * "Edición" in motion: the store creative's print look (docs/store/ART_DIRECTION.md) for every video T-DJ makes.
 * The inks, the faces and the devices' proportions are the same numbers as apps/desktop/store/creative/print.ts
 * (which reads files and so cannot be bundled into a composition); apps/desktop/test/creative.test.ts holds the two
 * together.
 */
export const INK = {
  paper: "#E9DECA",
  cream: "#F6F1E8",
  ink: "#0B0A10",
  text: "#15121A",
  rose: "#C9426A",
  roseOnInk: "#E0557A",
  roseGround: "#D24E73",
} as const;

export type Ground = "paper" | "ink" | "rose";

export const ON: Record<Ground, { bg: string; text: string; accent: string; muted: string; rule: string }> = {
  paper: { bg: INK.paper, text: INK.text, accent: INK.rose, muted: "rgba(21,18,26,.66)", rule: INK.text },
  ink: {
    bg: INK.ink,
    text: INK.cream,
    accent: INK.roseOnInk,
    muted: "rgba(246,241,232,.68)",
    rule: INK.cream,
  },
  rose: { bg: INK.roseGround, text: INK.ink, accent: INK.cream, muted: "rgba(11,10,16,.74)", rule: INK.ink },
};

export const FACE = {
  display: '"TDJ Fatface", "Abril Fatface", Georgia, serif',
  label: '"TDJ Archivo", Archivo, "Helvetica Neue", Arial, sans-serif',
  mono: '"TDJ Mono", "Chivo Mono", ui-monospace, Menlo, monospace',
  /** only inside a device's own status bar */
  system: '-apple-system, "SF Pro Text", Inter, system-ui, sans-serif',
} as const;

/** a field of halftone dots in one ink (a CSS background) */
export const dots = (color: string, dot: number, fill = 34) =>
  `radial-gradient(circle at center, ${color} 0 ${fill}%, transparent ${fill + 3}%) 0 0 / ${dot}px ${dot}px`;

const unit = (p: number) => Math.min(1, Math.max(0, p));
/** the press's ease: quick off the mark, a soft landing */
export const press = (p: number) => 1 - (1 - unit(p)) ** 3;
export const inOut = (p: number) => {
  const q = unit(p);
  return q < 0.5 ? 4 * q * q * q : 1 - (-2 * q + 2) ** 3 / 2;
};
