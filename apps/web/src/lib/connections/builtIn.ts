import type { OwnProvider } from "./byo";
import { validDropboxAppKey, validGoogleClientId } from "./catalog";

/**
 * 2026-12 — the public Client IDs a build ships with for one-tap Dropbox and Google Drive (PKCE from the device, no
 * secret, no server), the same way the apps carry a Spotify Client ID. They come from the build's environment
 * (repository variables TDJ_DROPBOX_CLIENT_ID / TDJ_GOOGLE_CLIENT_ID → scripts/release/version.mjs releaseEnv),
 * never from the source: a fork's build has none until its owner sets them, and Settings then shows the guided
 * setup of the DJ's own app instead of a button that cannot work. A DJ's own ID (lib/connections/byo.ts) wins.
 *
 * - Dropbox: the app key of a Scoped, App-folder app with "Allow public clients" on. Web and apps.
 * - Google: an OAuth client of type iOS (no secret exists for it). The apps only: Google's Web application clients
 *   need a client secret at the token exchange, which a browser cannot keep.
 */
export interface BuiltInIds {
  dropbox?: string;
  google?: string;
}
const FROM_BUILD: BuiltInIds = {
  dropbox: process.env.NEXT_PUBLIC_TDJ_DROPBOX_CLIENT_ID,
  google: process.env.NEXT_PUBLIC_TDJ_GOOGLE_CLIENT_ID,
};

/** The build's Client ID for a provider, or "" when the build has none (or a malformed one). */
export function builtInClientId(provider: OwnProvider, ids: BuiltInIds = FROM_BUILD): string {
  const v = (ids[provider] ?? "").trim();
  if (!v) return "";
  return (provider === "dropbox" ? validDropboxAppKey(v) : validGoogleClientId(v)) ? v : "";
}
