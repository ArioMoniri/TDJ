/**
 * 2026-11: Spotify Connect takes play requests in bursts (a transfer, a play, the volume steps of a fade, a seek).
 * The exported playlists' sync (lib/playlistSync.ts) never writes to Spotify inside one: a play request marks the
 * next few seconds, and the sync waits them out.
 */
let until = 0;
export function markSpotifyBurst(ms = 4000) {
  until = Math.max(until, Date.now() + ms);
}
export const spotifyBurstActive = () => Date.now() < until;

/**
 * 2026-12: is a night playing from Spotify? The Booth's store answers (lib/booth/store.ts registers itself when it
 * loads; until then no night plays). While it does, the playlists' sync holds every automatic retry of a Spotify
 * playlist: those requests count against the same rate limit as the Booth's play requests.
 */
export interface NightGlance {
  started: boolean;
  state: string;
  sourceMode: string;
  sources: readonly string[];
}
export const spotifyNightLive = (b: NightGlance): boolean =>
  b.started &&
  b.state !== "stopped" &&
  b.state !== "idle" &&
  (b.sourceMode === "spotify" || b.sources.includes("spotify"));
let nightProbe: (() => boolean) | null = null;
export function setSpotifyNightProbe(fn: (() => boolean) | null) {
  nightProbe = fn;
}
export function spotifyNightPlaying(): boolean {
  try {
    return nightProbe?.() ?? false;
  } catch {
    return false;
  }
}
