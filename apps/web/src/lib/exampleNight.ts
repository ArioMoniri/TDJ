import type { AppOptions, Playlist, Song, Tanda } from "./types";

/**
 * 2026-11 (the owner: "have the night we created as the example night in the app, but it should not have texts like
 * 'your tanda kept as it is'"). The featured night (public/featured/golden-double-peak.json) IS the owner's night:
 * their tandas pinned as they made them, their closing version, their notes ("the DJ's Di Sarli tanda (…)"). Shown to
 * everyone as the app's example night it reads as a neutral example:
 *
 * - every pinned tanda stays pinned (the rules leave it as it is and the strict panel accepts its exceptions FOR THIS
 *   NIGHT ONLY — the owner's rule: their featured-night choices are never rules), but its reason is the example's
 *   own mark (`EXAMPLE_PIN`): the card says "Hand-picked", never "Your tanda · kept as is";
 * - the owner's notes on tandas, and the catalogue notes about "the DJ's featured-night tanda" on its sides, go;
 * - the composer's reason for a pinned tanda ("The DJ's tanda, kept as is") becomes a neutral one.
 *
 * Nothing about the music changes: the same sides, order, cortinas, Cumparsitas and booth plan. Pure (vitest).
 */
export const EXAMPLE_PIN = "example-night";
export const EXAMPLE_REASON = "hand-picked for the example night";

/** words that speak of the night's maker (the owner) rather than of the music */
const OWNER =
  /\bthe DJ\b|\bDJ's\b|\byour\b|\bkept as is\b|\bkept\b|\bmy\b|\bTDJ's pick\b|\bfeatured-night\b/i;
export const speaksOfOwner = (s: string | null | undefined) => !!s && OWNER.test(s);

const cleanSong = <S extends Song | null | undefined>(s: S): S => {
  if (!s || !speaksOfOwner(s.notes)) return s;
  return { ...s, notes: null };
};

const cleanTanda = (t: Tanda): Tanda => {
  const { note, ...rest } = t;
  const out: Tanda = {
    ...rest,
    ...(note && !speaksOfOwner(note) ? { note } : {}),
    songs: t.songs.map(cleanSong),
    cortina: t.cortina,
  };
  if (t.pinned) {
    out.pinned = { ...t.pinned, reason: EXAMPLE_PIN };
    if (speaksOfOwner(t.reason) || !t.reason) out.reason = EXAMPLE_REASON;
  } else if (speaksOfOwner(t.reason)) out.reason = EXAMPLE_REASON;
  return out;
};

/** the featured night as every user sees it (see above) */
export function asExampleNight(p: Playlist): Playlist {
  return {
    ...p,
    tandas: p.tandas.map(cleanTanda),
    opening: cleanSong(p.opening),
    closing: cleanSong(p.closing),
    ...(p.closingPinned ? { closingPinned: { ...p.closingPinned, reason: EXAMPLE_PIN } } : {}),
  };
}

/** a pinned tanda of the example night (the card's "Hand-picked", not the DJ's own "Your tanda") */
export const isExamplePin = (t: Pick<Tanda, "pinned">) => t.pinned?.reason === EXAMPLE_PIN;

/** the night still carries words about its maker (an older copy kept in this browser or in History) */
export function needsExample(p: Playlist): boolean {
  return (
    p.tandas.some(
      (t) =>
        speaksOfOwner(t.note) ||
        (t.pinned && t.pinned.reason !== EXAMPLE_PIN) ||
        speaksOfOwner(t.reason) ||
        t.songs.some((s) => speaksOfOwner(s.notes)),
    ) ||
    speaksOfOwner(p.closing?.notes) ||
    speaksOfOwner(p.opening?.notes) ||
    (!!p.closingPinned && p.closingPinned.reason !== EXAMPLE_PIN)
  );
}

/** the night on screen is the example night (its hand-picked tandas, or its closing, carry the example's mark) */
export const isExampleNight = (p: Pick<Playlist, "tandas" | "closingPinned">) =>
  p.tandas.some(isExamplePin) || p.closingPinned?.reason === EXAMPLE_PIN;

/** option keys that are not the night's setup (bookkeeping, the seed, the name, what the device learned) */
const NOT_SETUP = new Set([
  "seed",
  "name",
  "explicit",
  "pinned",
  "touched",
  "recent",
  "learned",
  "favourites",
  "locale",
  "overrides",
]);
/**
 * the example's own choices (the owner's families, cortina cultures and trend, its name and seed): a new night takes
 * one only when the DJ set it again in the setup
 */
const OWNER_KEYS = ["preferFamilies", "cortinaCultures", "cortinaTrend", "name", "seed"] as const;

/** the setup keys whose value differs between the night as composed and the form now (deep, by JSON) */
export function setupChanged(applied: object, now: object): string[] {
  const a = applied as Record<string, unknown>;
  const b = now as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => !NOT_SETUP.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  );
}

/**
 * 2026-12 (the DJ walkthrough: "2 h, Single peak, Matched cortinas" composed over the example gave the example's
 * hand-picked tandas and its Turkish cortinas, cut to 2 h). Composing with a CHANGED setup while the example night is
 * on screen starts a new night: none of the example's locked tandas travel, and the example's own choices (the
 * owner's families, cortina cultures, name, seed — one-night exceptions, never rules) leave the options unless the
 * DJ set them again. Returns those options, or null when the night is not the example or the setup is unchanged — a
 * recompose of the same night, which keeps its locks as before. Pure (vitest).
 */
export function freshFromExample(live: Playlist | null | undefined, o: AppOptions): AppOptions | null {
  if (!live || !isExampleNight(live)) return null;
  const changed = setupChanged(live.options, o);
  if (!changed.length) return null;
  const drop = new Set<string>(OWNER_KEYS.filter((k) => !changed.includes(k)));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (!drop.has(k)) out[k] = v;
  out.touched = (o.touched ?? []).filter((k) => !drop.has(k));
  return out as AppOptions;
}
