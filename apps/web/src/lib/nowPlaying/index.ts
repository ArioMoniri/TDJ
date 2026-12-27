/**
 * Now Playing (2026-12): the pure parts of the full-screen player — the artwork's backdrop colour, worked out once per
 * track from a small canvas read and kept in a small LRU, and when a downward drag closes the screen.
 */
export type RGB = [number, number, number];

/**
 * The colour an artwork reads as: the saturation-weighted mean of its opaque, not-quite-white, not-quite-black
 * pixels (RGBA bytes, as `getImageData` gives them). Falls back to the plain mean of the opaque pixels; null when
 * nothing is opaque.
 */
export function dominantColor(data: Uint8ClampedArray): RGB | null {
  let r = 0;
  let g = 0;
  let b = 0;
  let w = 0;
  let mr = 0;
  let mg = 0;
  let mb = 0;
  let n = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    const pr = data[i] as number;
    const pg = data[i + 1] as number;
    const pb = data[i + 2] as number;
    if ((data[i + 3] as number) < 128) continue;
    mr += pr;
    mg += pg;
    mb += pb;
    n++;
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    if (max < 24 || min > 235) continue;
    const weight = 0.1 + (max - min) / 255;
    r += pr * weight;
    g += pg * weight;
    b += pb * weight;
    w += weight;
  }
  if (!n) return null;
  if (!w) return [Math.round(mr / n), Math.round(mg / n), Math.round(mb / n)];
  return [Math.round(r / w), Math.round(g / w), Math.round(b / w)];
}

/** one colour per track, computed on first ask (a failure is remembered as null); least recently used goes first */
export class ArtColorCache {
  private map = new Map<string, RGB | null>();
  constructor(private size = 48) {}
  has(key: string) {
    return this.map.has(key);
  }
  peek(key: string): RGB | null | undefined {
    return this.map.get(key);
  }
  get(key: string, compute: () => RGB | null): RGB | null {
    if (this.map.has(key)) {
      const v = this.map.get(key) as RGB | null;
      this.map.delete(key);
      this.map.set(key, v);
      return v;
    }
    const v = compute();
    this.map.set(key, v);
    while (this.map.size > this.size) this.map.delete(this.map.keys().next().value as string);
    return v;
  }
}

export const artColors = new ArtColorCache();

/** a drag past this share of the screen's height closes Now Playing */
export const DISMISS_FRACTION = 0.22;
/** or a downward flick at least this fast (px/ms) once it has moved past the jitter */
export const DISMISS_VELOCITY = 0.6;
const JITTER_PX = 24;

/** whether letting go of a drag of `dy` px (down is positive) at `vy` px/ms closes the screen */
export function shouldDismiss(dy: number, vy: number, height: number): boolean {
  if (dy < JITTER_PX || vy < 0) return false;
  return dy > height * DISMISS_FRACTION || vy > DISMISS_VELOCITY;
}

/** the backdrop's tint: the artwork colour, softened toward the page for legibility */
export function backdropTint([r, g, b]: RGB, dark: boolean): string {
  const mix = dark ? 0.55 : 0.4;
  const base = dark ? 0 : 255;
  const m = (c: number) => Math.round(c * mix + base * (1 - mix));
  return `rgb(${m(r)} ${m(g)} ${m(b)})`;
}

const lin = (c: number) => {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const lum = ([r, g, b]: RGB) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
/** WCAG contrast ratio of two colours */
export function contrast(a: RGB, b: RGB): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}
/** the artwork colour as a backdrop for white text: darkened (same hue) until white keeps AA, 4.5:1 */
export function onColour(c: RGB): RGB {
  let out: RGB = [...c];
  for (let k = 1; contrast(out, [255, 255, 255]) < 4.5 && k <= 40; k++) {
    const f = 1 - k * 0.025;
    out = [Math.round(c[0] * f), Math.round(c[1] * f), Math.round(c[2] * f)];
  }
  return out;
}

/** what Up Next shows: the rows after the playing one (up to `limit`), where the next tanda starts, and the place */
export function upNextOf<T extends { kind: string; tanda?: number }>(
  items: readonly T[],
  index: number,
  limit: number,
): {
  rows: Array<{ item: T; at: number; startsTanda?: number }>;
  nextTanda: number | null;
  position: { n: number; of: number; tanda: number } | null;
} {
  const cur = items[index];
  const tanda = cur?.tanda;
  let position: { n: number; of: number; tanda: number } | null = null;
  if (cur && tanda !== undefined && cur.kind === "song") {
    const songs = items.filter((it) => it.kind === "song" && it.tanda === tanda);
    position = { n: songs.indexOf(cur) + 1, of: songs.length, tanda };
  }
  const rows: Array<{ item: T; at: number; startsTanda?: number }> = [];
  let nextTanda: number | null = null;
  let prev = tanda;
  for (let i = index + 1; i < items.length && rows.length < limit; i++) {
    const it = items[i] as T;
    const starts = it.tanda !== undefined && it.tanda !== prev ? it.tanda : undefined;
    if (starts !== undefined && nextTanda === null) nextTanda = starts;
    rows.push(starts !== undefined ? { item: it, at: i, startsTanda: starts } : { item: it, at: i });
    prev = it.tanda ?? prev;
  }
  return { rows, nextTanda, position };
}
