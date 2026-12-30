import type { Song } from "@tdj/core";
import type { PlanEntity } from "./plan";

/**
 * What the Now view's tabs (Lyrics · Video · Rhythm · About) are about. A song shows itself. During a cortina (or a
 * break) the tabs used to be empty, only the word "Cortina": they now say the cortina's own name and length, and offer
 * the next tanda's first song, marked "Next: <song>" (its lyrics are not synced to anything playing).
 */
export interface NowSubject {
  /** the song the tabs describe: the one playing, or the first one coming after a cortina or a break */
  song: Song | null;
  /** true when `song` is the next one, not the one playing */
  next: boolean;
  /** the cortina playing, when one is */
  cortina: { title: string; artist: string; lengthSec: number } | null;
}

export const isSongEntity = (e: PlanEntity | undefined): e is Song =>
  !!e && "rhythm" in e && "orchestraId" in e;

export function nowSubject(
  items: ReadonlyArray<{ kind: string; lengthSec?: number; title?: string; artist?: string }>,
  entities: ReadonlyArray<PlanEntity | undefined>,
  i: number,
): NowSubject {
  const here = entities[i];
  if (isSongEntity(here)) return { song: here, next: false, cortina: null };
  const it = items[i];
  const cortina =
    it?.kind === "cortina"
      ? {
          title: (here && "title" in here ? here.title : it.title) || "",
          artist: (here && "artist" in here ? here.artist : it.artist) || "",
          lengthSec: it.lengthSec ?? 0,
        }
      : null;
  for (let k = i + 1; k < entities.length; k++) {
    const e = entities[k];
    if (isSongEntity(e)) return { song: e, next: true, cortina };
  }
  return { song: null, next: false, cortina };
}
