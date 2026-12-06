/**
 * 2026-12 (the owner: "support notch"): what the system's Now Playing shows for the song that sounds. One builder
 * for both players (the Booth's night and the tap-to-play mini player), so the lock screen, the Dynamic Island's
 * now-playing pill, Control Center, the Mac's menu-bar Now Playing (beside the notch) and a browser's media hub
 * all read the same three lines:
 *   title  = the song
 *   artist = the orchestra, and the singer when there is one
 *   album  = where the night is: "Tanda 3 of 25 · Vals · song 2 of 4"
 * Pure: the callers pass the translated line (lib/i18n) through `say`.
 */
export interface NowPlayingMeta {
  title: string;
  artist: string;
  album: string;
  artwork: Array<{ src: string; sizes: string; type: string }>;
}

/** The app's own mark: songs carry no cover of their own (the night's cover is drawn, not a file). */
export const APP_ARTWORK: NowPlayingMeta["artwork"] = [
  { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
  { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
];

export type MetaLine =
  | { key: "tanda"; tanda: number; tandas: number; rhythm: string; k: number; n: number }
  | { key: "cortina"; tanda: number; tandas: number }
  | { key: "opening" | "closing"; rhythm: string };
export type Say = (line: MetaLine) => string;

/** the orchestra, then the singer when the side is sung ("Di Sarli · Rufino") */
export function artistLine(orchestra: string, singer?: string | null): string {
  const s = singer?.trim();
  const o = orchestra.trim();
  if (!s || s.toLowerCase() === "instrumental" || s === o) return o;
  return o ? `${o} · ${s}` : s;
}

interface Row {
  kind: "track" | "cortina" | "closing" | "break";
  tanda: number;
  title: string;
  artist: string;
  singer?: string | null;
  rhythm: string;
}

/** The night's tandas, and where a song sits in its own: counted from the plan, so a skipped side still counts. */
export function tandaPlace(items: ReadonlyArray<Pick<Row, "kind" | "tanda">>, index: number) {
  const it = items[index];
  let tandas = 0;
  let k = 0;
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const x = items[i]!;
    if (x.kind !== "track") continue;
    if (x.tanda > tandas) tandas = x.tanda;
    if (it && x.tanda === it.tanda) {
      n++;
      if (i <= index) k++;
    }
  }
  return { tandas, k, n };
}

/** The Booth's item at `index` of tonight's plan; null for a break (nothing sounds) or a missing row. */
export function boothMeta(items: ReadonlyArray<Row>, index: number, say: Say): NowPlayingMeta | null {
  const it = items[index];
  if (!it || it.kind === "break") return null;
  const { tandas, k, n } = tandaPlace(items, index);
  let line: MetaLine;
  if (it.kind === "cortina") line = { key: "cortina", tanda: it.tanda, tandas };
  else if (it.kind === "closing" || it.tanda > tandas) line = { key: "closing", rhythm: it.rhythm };
  else if (it.tanda < 1) line = { key: "opening", rhythm: it.rhythm };
  else line = { key: "tanda", tanda: it.tanda, tandas, rhythm: it.rhythm, k, n };
  return {
    title: it.title,
    artist: artistLine(it.artist, it.kind === "cortina" ? null : it.singer),
    album: say(line),
    artwork: APP_ARTWORK,
  };
}

/** The mini player's row (a tap on a song or a cortina, a pre-listen): `where` is the row's own place line. */
export function playerMeta(
  t: { title: string; orchestra: string; singer?: string | null; where?: string; kind?: "song" | "cortina" },
  listLabel?: string | null,
): NowPlayingMeta {
  return {
    title: t.title,
    artist: artistLine(t.orchestra, t.kind === "cortina" ? null : t.singer),
    album: t.where || listLabel || "T-DJ",
    artwork: APP_ARTWORK,
  };
}

/** Position state the Media Session accepts: finite, duration > 0, 0 ≤ position ≤ duration. */
export function positionState(duration: number, position: number) {
  if (!Number.isFinite(duration) || duration <= 0) return null;
  const p = Number.isFinite(position) ? position : 0;
  return { duration, position: Math.max(0, Math.min(duration, p)), playbackRate: 1 };
}
