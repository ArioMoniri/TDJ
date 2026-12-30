/**
 * The engine worker's `fetch` (src/workers/engine.worker.ts). The device routes' outbound lookups go through the
 * app's native client (`net_fetch`, src-tauri/src/net.rs: Deezer, MusicBrainz, the Cover Art Archive, Discogs),
 * except Spotify's Web API: it answers CORS, takes the DJ's bearer token, and is called by the web view itself, as
 * the Listen tab does. (1.1.6 sent /v1/me to net_fetch, which refused it: "The app does not contact that site.")
 * Only calls the DJ starts reach Spotify; the token exchange and refresh stay native (src-tauri/src/spotify.rs).
 */
export const PAGE_DIRECT_HOSTS = ["api.spotify.com"] as const;

export function pageDirect(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      u.protocol === "https:" &&
      !u.port &&
      !u.username &&
      !u.password &&
      (PAGE_DIRECT_HOSTS as readonly string[]).includes(u.hostname)
    );
  } catch {
    return false;
  }
}

/**
 * The two lyrics searches the DJ starts with their own key (lib/api/lyrics.ts). Their APIs answer no browser (no
 * CORS), and net_fetch never carries a key, so they go to the app's own `lyrics_fetch` (src-tauri/src/net.rs →
 * lyrics_target): these exact paths, GET only, the DJ's key put in from the Keychain in place of the page's mark.
 */
export const LYRICS_NATIVE: ReadonlyArray<readonly [host: string, path: string]> = [
  ["api.musixmatch.com", "/ws/1.1/matcher.lyrics.get"],
  ["api.genius.com", "/search"],
];

/** the native command a worker lookup goes to */
export function nativeCommand(raw: string): "lyrics_fetch" | "net_fetch" {
  try {
    const u = new URL(raw);
    if (u.protocol === "https:" && !u.port && !u.username && !u.password)
      if (LYRICS_NATIVE.some(([h, p]) => h === u.hostname && p === u.pathname)) return "lyrics_fetch";
  } catch {}
  return "net_fetch";
}

/** A request T-DJ itself could not make or refused (no connection, a host it does not contact): never the provider's answer. */
export class DeviceNetError extends Error {
  status?: number;
  readonly device = true;
  constructor(message: string, status?: number) {
    super(message);
    this.name = "DeviceNetError";
    this.status = status;
  }
}
export const isDeviceNetError = (e: unknown): e is DeviceNetError =>
  e instanceof DeviceNetError ||
  (!!e && typeof e === "object" && (e as { device?: unknown }).device === true);

type NativeFetch = (url: string, init?: RequestInit) => Promise<Response>;

export function workerFetch(native: NativeFetch, page: typeof fetch): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (!pageDirect(url)) return native(url, init);
    try {
      return await page(url, init);
    } catch (e) {
      if ((e as { name?: string })?.name === "AbortError") throw e;
      throw new DeviceNetError((e as Error)?.message || "No connection.");
    }
  }) as typeof fetch;
}
