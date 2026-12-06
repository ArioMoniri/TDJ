/**
 * A recording's track (what the Recorder writes beside the frames) and its timeline: pure, so the capture scripts
 * and the tests can read it without the renderer.
 */
export type Track = {
  name: string;
  kind: "desktop" | "tablet" | "phone";
  pointer: "mouse" | "touch";
  width: number;
  height: number;
  durationMs: number;
  cursor: Array<{ t: number; x: number; y: number }>;
  clicks: Array<{ t: number; x: number; y: number }>;
  focus: Array<{ t: number; x: number; y: number; zoom: number }>;
  cuts: Array<{ from: number; to: number; keep: number }>;
  pair?: string;
  /** the page's background at the start (a phone's status bar takes it) and its colour scheme */
  bg?: string;
  dark?: boolean;
  /** chapter marks in source ms (the store previews cut the recording at them) */
  marks?: Array<{ id: string; t: number }>;
  /** what the hand did, in source ms and CSS px: the auto-zoom reads it (the cursor's moves are `cursor`) */
  events?: Event[];
};
export type Event = { t: number; x: number; y: number; kind: "click" | "tap" | "scroll" | "key" };

/** a track's events; a capture made before the recorder wrote them has its clicks */
export const eventsOf = (t: Track): Event[] =>
  t.events?.length
    ? t.events
    : t.clicks.map((c) => ({ ...c, kind: t.pointer === "touch" ? ("tap" as const) : ("click" as const) }));

/**
 * The auto-zoom's plan, from the events alone (the Screen Studio / Recordly manner, written here): activity that
 * comes within `join` ms is one stretch; the camera eases in on it a moment before its first event, follows the
 * latest event while it lasts, holds a beat after the last and eases back out. A scroll is read wide, so it ends a
 * stretch. Returns focus points like the recorder's own.
 */
export function autoFocus(t: Track, zoom = 1.7, join = 1700): Track["focus"] {
  const wide = { x: t.width / 2, y: t.height / 2, zoom: 1 };
  const out: Track["focus"] = [{ t: 0, ...wide }];
  let open: number | null = null;
  for (const e of [...eventsOf(t)].sort((a, b) => a.t - b.t)) {
    if (open !== null && (e.t - open > join || e.kind === "scroll")) {
      out.push({ t: Math.min(open + 900, e.t - 350), ...wide });
      open = null;
    }
    if (e.kind === "scroll") continue;
    out.push({ t: Math.max(0, e.t - (open === null ? 380 : 120)), x: e.x, y: e.y, zoom });
    open = e.t;
  }
  if (open !== null) out.push({ t: open + 900, ...wide });
  return out.sort((a, b) => a.t - b.t);
}

/** source ms ↔ clip ms through the compressed waits */
export type Piece = { src0: number; src1: number; out0: number; out1: number };
export function pieces(t: Track): Piece[] {
  const out: Piece[] = [];
  let src = 0;
  let o = 0;
  for (const c of [...t.cuts].sort((a, b) => a.from - b.from)) {
    if (c.from > src) {
      out.push({ src0: src, src1: c.from, out0: o, out1: o + (c.from - src) });
      o += c.from - src;
    }
    out.push({ src0: c.from, src1: c.to, out0: o, out1: o + c.keep });
    o += c.keep;
    src = c.to;
  }
  out.push({ src0: src, src1: t.durationMs, out0: o, out1: o + (t.durationMs - src) });
  return out.filter((p) => p.out1 > p.out0);
}
export const toSrc = (ps: Piece[], ms: number) => {
  const p = ps.find((q) => ms < q.out1) ?? ps[ps.length - 1]!;
  return p.src0 + ((Math.min(ms, p.out1) - p.out0) / (p.out1 - p.out0)) * (p.src1 - p.src0);
};
/** clip ms for a source ms (the inverse of toSrc) */
export const toOut = (ps: Piece[], src: number) => {
  const p = ps.find((q) => src < q.src1) ?? ps[ps.length - 1]!;
  return (
    p.out0 + ((Math.min(Math.max(src, p.src0), p.src1) - p.src0) / (p.src1 - p.src0)) * (p.out1 - p.out0)
  );
};
export const outLength = (t: Track) => {
  const ps = pieces(t);
  return ps[ps.length - 1]!.out1;
};
/** the eased path between cursor samples */
export function cursorAt(t: Track, ms: number) {
  const c = t.cursor;
  if (!c.length) return { x: t.width / 2, y: t.height / 2 };
  const i = c.findIndex((p) => p.t > ms);
  if (i === -1) return c[c.length - 1]!;
  if (i === 0) return c[0]!;
  const a = c[i - 1]!;
  const b = c[i]!;
  const k = b.t === a.t ? 1 : (ms - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}
