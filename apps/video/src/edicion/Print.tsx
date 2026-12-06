/**
 * Printed matter in motion: the page's folio line with its double rule, a headline fitted to its box and printed in
 * line by line, the deck under it, the shellac record, a spot-colour disc, a halftone tint and the paper's grain.
 * The drawings are the store creative's (apps/desktop/store/creative/print.ts), as components.
 */
import type { CSSProperties, ReactNode } from "react";
import { useMemo } from "react";
import { dots, FACE, type Ground, INK, ON, press } from "./ink";

const abs = (s: CSSProperties): CSSProperties => ({ position: "absolute", display: "block", ...s });

/* ------------------------------------------------------------------ the folio line */

/** `T-DJ / COMPOSE … Nº 1 / 7` over a double rule, across the page's margins */
export function Folio({
  W,
  top,
  margin,
  size,
  ground,
  left,
  right,
  style,
}: {
  W: number;
  top: number;
  margin: number;
  size: number;
  ground: Ground;
  left?: string;
  right?: string;
  style?: CSSProperties;
}) {
  const c = ON[ground];
  const thick = Math.max(3, Math.round(size * 0.16));
  const y = top + size * 1.25;
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", ...style }}>
      <div
        style={abs({
          left: margin,
          width: W - 2 * margin,
          top: top - size * 0.5,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          fontFamily: FACE.label,
          fontWeight: 800,
          fontStretch: "68%",
          letterSpacing: ".17em",
          textTransform: "uppercase",
          whiteSpace: "nowrap",
          fontSize: size,
          color: c.text,
        })}
      >
        <span>
          <b>T-DJ</b>
          {left ? (
            <>
              &ensp;<span style={{ color: c.accent }}>/</span>&ensp;{left}
            </>
          ) : null}
        </span>
        {right ? (
          <span
            style={{
              fontFamily: FACE.mono,
              fontWeight: 500,
              letterSpacing: ".06em",
              fontStretch: "100%",
              fontSize: size * 0.86,
              color: c.muted,
            }}
          >
            {right}
          </span>
        ) : null}
      </div>
      <i style={abs({ left: margin, width: W - 2 * margin, top: y, height: thick, background: c.rule })} />
      <i
        style={abs({
          left: margin,
          width: W - 2 * margin,
          top: y + thick * 2.2,
          height: Math.max(1, Math.round(thick / 3)),
          background: c.rule,
        })}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ headlines */

/** `glue`: set against the word before it (an accent that ends inside a word: *Kabin*'den) */
type Word = { t: string; em: boolean; glue?: boolean };
/** `Hear every *transition*` → words, the starred run in the accent ink; "\n" is a line the writer chose */
export function words(text: string): Word[][] {
  const lines: Word[][] = [[]];
  let em = false;
  let cur = "";
  let spaced = true;
  const push = () => {
    if (cur) {
      lines[lines.length - 1]!.push({ t: cur, em, glue: !spaced });
      spaced = false;
    }
    cur = "";
  };
  for (const ch of text) {
    if (ch === "*") {
      push();
      em = !em;
    } else if (ch === " ") {
      push();
      spaced = true;
    } else if (ch === "\n") {
      push();
      spaced = true;
      lines.push([]);
    } else cur += ch;
  }
  push();
  return lines.filter((l) => l.length);
}

let canvas: CanvasRenderingContext2D | null = null;
const measure = (s: string, font: string) => {
  canvas ??= document.createElement("canvas").getContext("2d");
  if (!canvas) return s.length * 55;
  canvas.font = font;
  return canvas.measureText(s).width;
};

/** every way to cut `ws` into n lines, in order */
function cuts<T>(ws: T[], n: number): T[][][] {
  if (n === 1) return [[ws]];
  const out: T[][][] = [];
  for (let i = 1; i <= ws.length - (n - 1); i++)
    for (const rest of cuts(ws.slice(i), n - 1)) out.push([ws.slice(0, i), ...rest]);
  return out;
}

const LEAD = 0.96;
/**
 * The largest setting of a headline in a box: the writer's own lines if the text has them, else the best cut into
 * one to three lines. Measured in the display face (call after the faces are loaded).
 */
export function fitHeadline(text: string, w: number, h: number, max: number) {
  const given = words(text);
  const options = given.length > 1 ? [given] : [1, 2, 3].flatMap((n) => cuts(given[0] ?? [], n));
  let best = { size: 0, lines: given };
  const set = (l: Word[]) => l.map((x, j) => (j && !x.glue ? " " : "") + x.t).join("");
  for (const lines of options) {
    // a line never starts inside a word
    if (lines.some((l, i) => i > 0 && l[0]?.glue)) continue;
    const widest = Math.max(...lines.map((l) => measure(set(l), `400 100px ${FACE.display}`) / 100));
    const size = Math.min(max, w / (widest * 1.01), h / (lines.length * LEAD));
    // the same size on fewer lines wins; so does a slightly smaller one that fills the box's width better
    if (size > best.size * 1.02) best = { size, lines };
  }
  return best;
}

/** a headline printed in, line by line (a roller passing left to right) */
export function Headline({
  text,
  w,
  h,
  max,
  ground,
  p = 1,
  align = "left",
  ready = true,
  style,
}: {
  text: string;
  w: number;
  h: number;
  max: number;
  ground: Ground;
  /** 0..1: how far the print has come */
  p?: number;
  align?: "left" | "center";
  /** the faces are loaded (the fit measures them) */
  ready?: boolean;
  style?: CSSProperties;
}) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: `ready` flips once, when the faces can be measured
  const fit = useMemo(() => fitHeadline(text, w, h, max), [text, w, h, max, ready]);
  const c = ON[ground];
  const n = fit.lines.length;
  return (
    <div
      style={{
        width: w,
        fontFamily: FACE.display,
        fontWeight: 400,
        fontSize: fit.size,
        lineHeight: LEAD,
        letterSpacing: "-.012em",
        color: c.text,
        textAlign: align,
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      {fit.lines.map((line, i) => {
        const q = press((p * (n + 1.2) - i) / 2.2);
        return (
          <div
            key={i}
            style={{
              clipPath: `inset(-10% ${(1 - q) * 100}% -10% 0)`,
              transform: `translateY(${(1 - q) * fit.size * 0.08}px)`,
            }}
          >
            {line.map((x, j) => (
              <span key={j} style={x.em ? { color: c.accent } : undefined}>
                {j && !x.glue ? " " : ""}
                {x.t}
              </span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** the sentence under a headline */
export function Deck({
  children,
  size,
  ground,
  p = 1,
  style,
}: {
  children: ReactNode;
  size: number;
  ground: Ground;
  p?: number;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        fontFamily: FACE.label,
        fontWeight: 500,
        fontStretch: "92%",
        fontSize: size,
        lineHeight: 1.28,
        color: ON[ground].muted,
        opacity: press(p),
        transform: `translateY(${(1 - press(p)) * size * 0.5}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** a small typed note, as the DJ's own (the kicker over a headline, a stamp's line) */
export function Typed({
  children,
  size,
  color,
  style,
}: {
  children: ReactNode;
  size: number;
  color: string;
  style?: CSSProperties;
}) {
  return (
    <div
      style={{
        fontFamily: FACE.mono,
        fontWeight: 500,
        fontSize: size,
        letterSpacing: ".05em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        lineHeight: 1,
        color,
        ...style,
      }}
    >
      {children}
    </div>
  );
}

/** a condensed, wide-tracked label (the folio's own setting): `T-DJ / WORDS` */
export function Label({
  children,
  size,
  ground,
  style,
}: {
  children: ReactNode;
  size: number;
  ground: Ground;
  style?: CSSProperties;
}) {
  const c = ON[ground];
  return (
    <div
      style={{
        fontFamily: FACE.label,
        fontWeight: 800,
        fontStretch: "68%",
        letterSpacing: ".17em",
        textTransform: "uppercase",
        whiteSpace: "nowrap",
        fontSize: size,
        lineHeight: 1,
        color: c.text,
        ...style,
      }}
    >
      <b>T-DJ</b>&ensp;<span style={{ color: c.accent }}>/</span>&ensp;{children}
    </div>
  );
}

/* ------------------------------------------------------------------ printed art */

/**
 * A 10-inch shellac record, flat: four bands of grooves (the four songs of a tanda) and a rose label printed a hair
 * out of register. Drawn centred on (cx, cy); `turn` in degrees (the label turns, the sheen stays where the light is).
 */
export function Record({ cx, cy, r, turn = 0 }: { cx: number; cy: number; r: number; turn?: number }) {
  const rings: ReactNode[] = [];
  const bands = [
    [0.44, 0.555],
    [0.575, 0.69],
    [0.71, 0.825],
    [0.845, 0.955],
  ];
  for (const [a, b] of bands)
    for (let i = 0; i <= 9; i++) {
      const rr = (a! + ((b! - a!) * i) / 9) * r;
      rings.push(
        <circle
          key={`${a}-${i}`}
          r={rr}
          fill="none"
          stroke={`rgba(246,241,232,${i % 3 === 0 ? 0.13 : 0.07})`}
          strokeWidth={r * 0.0022}
        />,
      );
    }
  const shift = r * 0.007;
  const fs = r * 0.058;
  return (
    <svg
      style={abs({ left: cx - r, top: cy - r })}
      width={2 * r}
      height={2 * r}
      viewBox={`${-r} ${-r} ${2 * r} ${2 * r}`}
      aria-hidden="true"
    >
      <defs>
        <path id="rec-a" d={`M${-r * 0.275},0 A${r * 0.275},${r * 0.275} 0 0 1 ${r * 0.275},0`} />
        <path id="rec-b" d={`M${-r * 0.315},0 A${r * 0.315},${r * 0.315} 0 0 0 ${r * 0.315},0`} />
      </defs>
      <circle r={r} fill={INK.ink} />
      <circle r={r * 0.992} fill="none" stroke="rgba(246,241,232,.2)" strokeWidth={r * 0.004} />
      {rings}
      <path
        d={`M0,0 L${r * 0.99},${-r * 0.1} A${r},${r} 0 0 1 ${r * 0.99},${r * 0.1} Z`}
        fill="rgba(246,241,232,.045)"
      />
      <path
        d={`M0,0 L${-r * 0.99},${r * 0.1} A${r},${r} 0 0 1 ${-r * 0.99},${-r * 0.1} Z`}
        fill="rgba(246,241,232,.045)"
      />
      <g transform={`rotate(${turn})`}>
        <circle cx={shift} cy={shift} r={r * 0.37} fill={INK.roseOnInk} />
        <circle r={r * 0.37} fill="none" stroke={INK.cream} strokeOpacity=".8" strokeWidth={r * 0.004} />
        <circle r={r * 0.345} fill="none" stroke={INK.ink} strokeOpacity=".7" strokeWidth={r * 0.003} />
        <g
          fontFamily={FACE.label}
          fontWeight="800"
          fontStretch="70%"
          fontSize={fs}
          fill={INK.ink}
          letterSpacing={fs * 0.14}
          textAnchor="middle"
        >
          <text>
            <textPath href="#rec-a" startOffset="50%">
              TANGO · VALS · MILONGA
            </textPath>
          </text>
          <text fontWeight="600" fontSize={fs * 0.72} letterSpacing={fs * 0.16}>
            <textPath href="#rec-b" startOffset="50%">
              FOUR SONGS · ONE TANDA
            </textPath>
          </text>
        </g>
        <text y={-r * 0.075} textAnchor="middle" fontFamily={FACE.display} fontSize={r * 0.15} fill={INK.ink}>
          T-DJ
        </text>
        <line
          x1={-r * 0.17}
          x2={r * 0.17}
          y1={r * 0.11}
          y2={r * 0.11}
          stroke={INK.ink}
          strokeWidth={r * 0.004}
        />
        <text
          y={r * 0.19}
          textAnchor="middle"
          fontFamily={FACE.mono}
          fontSize={r * 0.042}
          fill={INK.ink}
          letterSpacing={r * 0.008}
        >
          78 RPM
        </text>
      </g>
      <circle r={r * 0.028} fill={INK.paper} />
      <circle r={r * 0.028} fill="none" stroke={INK.ink} strokeOpacity=".5" strokeWidth={r * 0.004} />
    </svg>
  );
}

/** a flat disc of one ink with a halftone rim that fades outwards (a spot colour running out) */
export function Disc({
  cx,
  cy,
  r,
  color,
  halo = true,
  style,
}: {
  cx: number;
  cy: number;
  r: number;
  color: string;
  halo?: boolean;
  style?: CSSProperties;
}) {
  const dot = Math.max(6, Math.round(r * 0.03));
  const R = r * 1.28;
  const mask = "radial-gradient(circle closest-side,#000 76%,transparent 100%)";
  return (
    <>
      {halo ? (
        <i
          style={abs({
            left: cx - R,
            top: cy - R,
            width: 2 * R,
            height: 2 * R,
            borderRadius: "50%",
            background: dots(color, dot, 36),
            WebkitMaskImage: mask,
            maskImage: mask,
            ...style,
          })}
        />
      ) : null}
      <i
        style={abs({
          left: cx - r,
          top: cy - r,
          width: 2 * r,
          height: 2 * r,
          borderRadius: "50%",
          background: color,
          ...style,
        })}
      />
    </>
  );
}

/** a field of halftone dots fading in one direction (a tint laid behind a device or along an edge) */
export function Halftone({
  x,
  y,
  w,
  h,
  color,
  dot,
  fade,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  color: string;
  dot: number;
  fade: string;
}) {
  return (
    <i
      style={abs({
        left: x,
        top: y,
        width: w,
        height: h,
        background: dots(color, dot, 33),
        WebkitMaskImage: fade,
        maskImage: fade,
      })}
    />
  );
}

const GRAIN = `url("data:image/svg+xml;utf8,${encodeURIComponent(
  "<svg xmlns='http://www.w3.org/2000/svg' width='600' height='600'><filter id='n' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='2' seed='7' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.1 -.32'/></filter><rect width='600' height='600' filter='url(#n)'/></svg>",
)}")`;

/** the stock's grain over a page (not for GIFs: it costs bytes in every frame the camera moves) */
export const Grain = ({ dark }: { dark?: boolean }) => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      pointerEvents: "none",
      background: GRAIN,
      mixBlendMode: dark ? "screen" : "multiply",
      opacity: dark ? 0.22 : 0.5,
    }}
  />
);
