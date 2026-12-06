import { type BoothPlan, type Playlist, planFor, type Song } from "@tdj/core";

/**
 * 2026-12 — the printed set list (Export → "Print / Save as PDF", the Mac's File → Print Set List…, app/print).
 * The night as a DJ reads it on paper in a dim booth: every tanda with its orchestra, singer, years, titles and
 * lengths, the cortina after it, and when each one starts — clock times when the night has a start time (the plan's
 * `startAt`, or the one typed on the print page), else time from the start. No React here: the page renders this
 * model, `printDocument` writes the same model as one HTML file (iPhone and iPad hand that to the share sheet), and
 * the vitest reads both.
 */
export interface PrintSong {
  n: number;
  title: string;
  year: number | null;
  /** only when it differs from the tanda's singer (a tanda of two voices) */
  singer: string | null;
  /** `2:47`; "" when the recording's length is unknown */
  length: string;
}
export interface PrintSide {
  title: string;
  orchestra: string;
  singer: string | null;
  year: number | null;
  length: string;
}
export type PrintBlock =
  | ({ kind: "opening" | "closing"; at: string } & PrintSide)
  | {
      kind: "tanda";
      /** 1-based, as the night numbers it */
      number: number;
      at: string;
      rhythm: string;
      orchestra: string;
      /** null: instrumental */
      singer: string | null;
      /** `1938–1941`, `1940`, or "" */
      years: string;
      songs: PrintSong[];
      /** the tanda's songs together, `11:32` */
      length: string;
      cortina: { title: string; artist: string; length: string } | null;
    }
  | { kind: "break"; at: string; label: string; minutes: number };

export interface PrintModel {
  name: string;
  /** "clock": real times (`22:07`); "elapsed": from the night's start (`1:07`) */
  times: "clock" | "elapsed";
  start: string;
  end: string;
  /** `4 h 02 min` in numbers: hours and minutes of the whole night with gaps and cortinas */
  hours: number;
  minutes: number;
  tandas: number;
  songs: number;
  blocks: PrintBlock[];
}

/** `2:47`, `11:32`, `1:02:10` */
export function printLength(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || !Number.isFinite(sec) || sec <= 0) return "";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${r}` : `${m}:${r}`;
}

/** a start time as the DJ types it (`21:30`) or as the plan keeps it (ISO 8601): minutes after midnight, or null */
export function startMinutes(startAt: string | null | undefined): number | null {
  if (!startAt) return null;
  const hm = /^(\d{1,2}):(\d{2})$/.exec(startAt.trim());
  if (hm) {
    const h = Number(hm[1]);
    const m = Number(hm[2]);
    return h < 24 && m < 60 ? h * 60 + m : null;
  }
  const d = new Date(startAt);
  return Number.isFinite(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null;
}

function clock(times: "clock" | "elapsed", start: number, atSec: number): string {
  const min = Math.floor(Math.max(0, atSec) / 60);
  if (times === "elapsed") return `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`;
  const t = (start + min) % (24 * 60);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

const years = (songs: Song[], range: [number, number] | null): string => {
  const ys = songs.map((s) => s.year).filter((y): y is number => typeof y === "number");
  const lo = ys.length ? Math.min(...ys) : range?.[0];
  const hi = ys.length ? Math.max(...ys) : range?.[1];
  if (lo === undefined || hi === undefined) return "";
  return lo === hi ? String(lo) : `${lo}–${hi}`;
};

/**
 * The night as it prints. `startAt` (`21:30`) is the start time typed on the print page; without it the plan's own
 * start time is used, and without either the times count from the night's start.
 */
export function printModel(p: Playlist, o: { startAt?: string | null } = {}): PrintModel {
  const plan: BoothPlan = planFor(p);
  const start = startMinutes(o.startAt) ?? startMinutes(plan.settings.startAt);
  const times = start === null ? "elapsed" : "clock";
  const at = (sec: number) => clock(times, start ?? 0, sec);
  const marker = (kind: string, tanda?: number) =>
    plan.markers.find((m) => m.kind === kind && (tanda === undefined || m.tanda === tanda));
  const side = (s: Song): PrintSide => ({
    title: s.title,
    orchestra: s.orchestra,
    singer: s.singer,
    year: s.year,
    length: printLength(s.durationSec),
  });

  const blocks: PrintBlock[] = [];
  if (p.opening) blocks.push({ kind: "opening", at: at(marker("opening")?.atSec ?? 0), ...side(p.opening) });
  // a night without a plan marker for a tanda (a skipped one) still prints it, at the time the sums give
  let run = 0;
  p.tandas.forEach((t, i) => {
    const m = marker("tanda", i + 1);
    const startSec = m?.atSec ?? run;
    const cortinaItem = plan.items.find((x) => x.kind === "cortina" && x.tanda === i + 1);
    blocks.push({
      kind: "tanda",
      number: i + 1,
      at: at(startSec),
      rhythm: t.rhythm,
      orchestra: t.orchestra,
      singer: t.singer,
      years: years(t.songs, t.yearRange),
      songs: t.songs.map((s, j) => ({
        n: j + 1,
        title: s.title,
        year: s.year,
        singer: s.singer && s.singer !== t.singer ? s.singer : null,
        length: printLength(s.durationSec),
      })),
      length: printLength(t.songs.reduce((n, s) => n + (s.durationSec ?? 0), 0)),
      cortina: t.cortina
        ? {
            title: t.cortina.title,
            artist: t.cortina.artist,
            length: printLength(cortinaItem?.lengthSec ?? t.cortina.lengthSec),
          }
        : null,
    });
    run = startSec + t.durationSec + (cortinaItem?.lengthSec ?? 0);
    for (const b of plan.markers.filter((x) => x.kind === "break" && x.tanda === i + 1)) {
      const br = p.breaks?.find((x) => x.afterTanda === i);
      blocks.push({ kind: "break", at: at(b.atSec), label: br?.label ?? b.label, minutes: br?.minutes ?? 0 });
    }
  });
  if (p.closing)
    blocks.push({
      kind: "closing",
      at: at(plan.cumparsitaAtSec ?? marker("closing")?.atSec ?? run),
      ...side(p.closing),
    });

  const total = Math.round((plan.wallClockSec || p.stats.durationSec || 0) / 60);
  return {
    name: p.name,
    times,
    start: at(0),
    end: at(plan.wallClockSec || p.stats.durationSec || 0),
    hours: Math.floor(total / 60),
    minutes: total % 60,
    tandas: p.tandas.length,
    songs: p.tandas.reduce((n, t) => n + t.songs.length, 0) + (p.opening ? 1 : 0) + (p.closing ? 1 : 0),
    blocks,
  };
}

/** The words the set list prints (the page passes its translations; the tests pass English). */
export interface PrintWords {
  instrumental: string;
  cortina: string;
  opening: string;
  closing: string;
  break: (minutes: number) => string;
  rhythm: (r: string) => string;
  /** "4 h 02 min · 20 tandas · 83 songs" */
  summary: (m: PrintModel) => string;
  /** "21:30 → 01:32" or "0:00 → 4:02 from the start" */
  span: (m: PrintModel) => string;
  footer: string;
}

/**
 * The sheet's own styles: black on white, sized in points for paper, A4 and Letter alike (the margins are the
 * page's, the content is one flexible column: nothing is sized to one paper width). A tanda never splits across
 * two pages; the break falls between tandas. The same text styles the print page on screen (app/print) and the
 * standalone file.
 */
export const PRINT_CSS = `
@page { size: auto; margin: 14mm 14mm 16mm; }
.print-sheet { color: #000; background: #fff; font: 10.5pt/1.35 -apple-system, "Helvetica Neue", Helvetica, Arial, sans-serif; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.print-sheet * { box-sizing: border-box; }
.print-sheet h1 { font-size: 18pt; line-height: 1.15; font-weight: 700; margin: 0 0 2pt; }
.print-sheet .print-meta { font-size: 10pt; margin: 0; color: #000; }
.print-sheet .print-head { border-bottom: 1.5pt solid #000; padding-bottom: 6pt; margin-bottom: 8pt; break-after: avoid; page-break-after: avoid; }
.print-sheet .print-block { break-inside: avoid; page-break-inside: avoid; padding: 6pt 0 7pt; border-bottom: 0.5pt solid #000; }
.print-sheet .print-block-head { display: flex; align-items: baseline; gap: 8pt; break-after: avoid; page-break-after: avoid; }
.print-sheet .print-at { flex: none; min-width: 34pt; font-weight: 700; font-variant-numeric: tabular-nums; }
.print-sheet .print-title { flex: 1 1 auto; min-width: 0; font-weight: 700; font-size: 11.5pt; }
.print-sheet .print-title small { font-size: 9.5pt; font-weight: 400; }
.print-sheet .print-len { flex: none; font-variant-numeric: tabular-nums; text-align: right; min-width: 30pt; }
.print-sheet ol.print-songs { list-style: none; margin: 2pt 0 0; padding: 0 0 0 42pt; }
.print-sheet ol.print-songs li { display: flex; align-items: baseline; gap: 6pt; padding: 0.5pt 0; }
.print-sheet .print-n { flex: none; width: 12pt; font-variant-numeric: tabular-nums; }
.print-sheet .print-song { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.print-sheet .print-year { flex: none; width: 30pt; text-align: right; font-variant-numeric: tabular-nums; }
.print-sheet .print-cortina { margin: 2pt 0 0; padding-left: 42pt; display: flex; align-items: baseline; gap: 6pt; font-style: italic; }
.print-sheet .print-cortina > span:first-child { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.print-sheet .print-foot { margin-top: 8pt; font-size: 8.5pt; }
`;

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** the sheet's markup (what app/print renders as React, as a string) */
export function printBody(m: PrintModel, w: PrintWords): string {
  const out: string[] = [
    `<header class="print-head"><h1>${esc(m.name)}</h1><p class="print-meta">${esc(w.span(m))} · ${esc(w.summary(m))}</p></header>`,
  ];
  for (const b of m.blocks) {
    if (b.kind === "tanda") {
      out.push(
        `<section class="print-block" data-print="tanda"><div class="print-block-head"><span class="print-at">${esc(b.at)}</span>` +
          `<span class="print-title">${b.number}. ${esc(b.orchestra)} <small>· ${esc(b.singer ?? w.instrumental)} · ${esc(w.rhythm(b.rhythm))}${b.years ? ` · ${esc(b.years)}` : ""}</small></span>` +
          `<span class="print-len">${esc(b.length)}</span></div><ol class="print-songs">` +
          b.songs
            .map(
              (s) =>
                `<li><span class="print-n">${s.n}</span><span class="print-song">${esc(s.title)}${s.singer ? ` (${esc(s.singer)})` : ""}</span>` +
                `<span class="print-year">${s.year ?? ""}</span><span class="print-len">${esc(s.length)}</span></li>`,
            )
            .join("") +
          `</ol>${b.cortina ? `<p class="print-cortina"><span>${esc(w.cortina)}: ${esc(b.cortina.artist)} – ${esc(b.cortina.title)}</span><span class="print-len">${esc(b.cortina.length)}</span></p>` : ""}</section>`,
      );
    } else if (b.kind === "break") {
      out.push(
        `<section class="print-block" data-print="break"><div class="print-block-head"><span class="print-at">${esc(b.at)}</span><span class="print-title">${esc(b.label || w.break(b.minutes))}</span><span class="print-len">${b.minutes ? esc(printLength(b.minutes * 60)) : ""}</span></div></section>`,
      );
    } else {
      out.push(
        `<section class="print-block" data-print="${b.kind}"><div class="print-block-head"><span class="print-at">${esc(b.at)}</span>` +
          `<span class="print-title">${esc(b.kind === "opening" ? w.opening : w.closing)}: ${esc(b.title)} <small>· ${esc(b.orchestra)}${b.singer ? ` · ${esc(b.singer)}` : ""}${b.year ? ` · ${b.year}` : ""}</small></span>` +
          `<span class="print-len">${esc(b.length)}</span></div></section>`,
      );
    }
  }
  out.push(`<p class="print-foot">${esc(w.footer)}</p>`);
  return out.join("\n");
}

/** One self-contained HTML file of the set list (no script, no network): opens and prints anywhere. */
export function printDocument(m: PrintModel, w: PrintWords, lang = "en"): string {
  return `<!doctype html>
<html lang="${esc(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(m.name)}</title>
<style>
html, body { margin: 0; background: #fff; }
body { padding: 14mm; }
@media print { body { padding: 0; } }
${PRINT_CSS}</style>
</head>
<body>
<main class="print-sheet">
${printBody(m, w)}
</main>
</body>
</html>
`;
}

/** a file name for the set list: the night's name without what a file system refuses */
export function printFileName(name: string, ext = "html"): string {
  const safe = name
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${safe || "T-DJ night"} set list.${ext}`;
}

/**
 * How this device prints the sheet:
 *  - "dialog": the system print dialog (`window.print`): every browser, and the Mac app (its native print command);
 *  - "share": iPhone and iPad in the app, where the web view has no print dialog of its own: the set list goes to
 *    the share sheet as a file (Print is one of its actions), or to Files when sharing files is not offered.
 */
export function printWay(env: { app: boolean; platform?: string | null }): "dialog" | "share" {
  return env.app && (env.platform === "ipados" || env.platform === "ios") ? "share" : "dialog";
}

/** where the Export sheet leaves a night that is not the one open in Compose (a History snapshot), for app/print */
export const PRINT_STASH = "tdj-print-night";

/** the print page's address: `go` opens the print dialog on arrival, `given` reads the night left in PRINT_STASH */
export function printHref(o: { go?: boolean; given?: boolean } = {}): string {
  const q = [o.given ? "night=given" : "", o.go ? "go=1" : ""].filter(Boolean).join("&");
  return q ? `/print?${q}` : "/print";
}
