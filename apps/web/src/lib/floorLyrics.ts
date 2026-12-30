import type { Lyrics } from "./lyrics";
import { activeLine } from "./lyricsSync";

/**
 * 2026-12 (the owner: "the lyrics don't work … length is not shown") — the pure half of the Floor screen's lyrics and
 * song clock. Synced lyrics: the line sounding now with the one gone and the next (an empty stamp is a bar with no
 * words: no "♪", only what comes next); plain lyrics: a stanza at a time, spread over the song; none: nothing. The
 * text is only what the provider returned at run time (lib/lyrics.ts); nothing here keeps it.
 */
export type FloorLyricsView =
  | { kind: "synced"; index: number; prev: string | null; now: string | null; next: string | null }
  | { kind: "plain"; page: number; lines: string[] };

const PAGE_LINES = 4;

/** plain text → pages: its stanzas (blank lines), a long one cut every four lines */
export function plainPages(text: string): string[][] {
  const out: string[][] = [];
  for (const stanza of text.split(/\n\s*\n/)) {
    const lines = stanza
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    for (let i = 0; i < lines.length; i += PAGE_LINES) out.push(lines.slice(i, i + PAGE_LINES));
  }
  return out;
}

export function floorLyricsView(
  l: Lyrics | null,
  recSec: number,
  offsetSec: number,
  clock: { positionSec: number; lengthSec: number },
): FloorLyricsView | null {
  if (!l) return null;
  // another recording of the work (LRCLIB had none of this orchestra or singer): its words are not what is sung now
  // (an estribillista sings one refrain, a cantor the whole text), so the dancers see nothing rather than wrong words
  if (l.match?.kind === "work") return null;
  const lines = l.state === "synced" ? (l.lines ?? []) : [];
  if (lines.some((x) => x.text.trim())) {
    const i = activeLine(lines, recSec, offsetSec);
    const word = (x?: { text: string }) => x?.text.trim() || null;
    const now = i >= 0 ? word(lines[i]) : null;
    let prev: string | null = null;
    for (let j = i - (now ? 1 : 0); j >= 0 && !prev; j--) prev = word(lines[j]);
    const next = word(lines.slice(i + 1).find((x) => x.text.trim()));
    return { kind: "synced", index: i, prev, now, next };
  }
  const text = l.state === "plain" ? l.plain : l.state === "synced" && l.plain ? l.plain : null;
  const pages = text ? plainPages(text.replace(/\[[^\]]*\]/g, "")) : [];
  if (!pages.length) return null;
  const share = clock.lengthSec > 0 ? clock.positionSec / clock.lengthSec : 0;
  const page = Math.min(pages.length - 1, Math.max(0, Math.floor(share * pages.length)));
  return { kind: "plain", page, lines: pages[page]! };
}

/** seconds → "m:ss" */
export const mmss = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** the song's clock as the Floor screen shows it; null when the length is unknown */
export function floorClock(f: { lengthSec: number }, positionSec: number) {
  if (!(f.lengthSec > 0)) return null;
  const p = Math.max(0, Math.min(f.lengthSec, positionSec));
  return {
    elapsed: mmss(p),
    length: mmss(f.lengthSec),
    left: `−${mmss(Math.ceil(f.lengthSec - p))}`,
    share: p / f.lengthSec,
  };
}
