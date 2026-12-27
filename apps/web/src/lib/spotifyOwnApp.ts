import { t } from "@/lib/i18n";

/**
 * "Use my own Spotify app" (2026-02: Spotify's Development Mode, renamed the Personal tier in 2026-12, admits the owner
 * and 5 listed users; the Business tier, formerly Extended Quota, needs a registered business and KYB verification), so any DJ can sign in with a free Spotify app of their own. PKCE only:
 * a Client ID is public and no client secret is ever asked for. The steps are the ones in docs/CONNECTORS.md.
 */
export const SPOTIFY_DASHBOARD = "https://developer.spotify.com/dashboard";
export const APP_REDIRECT = "tdj://spotify-callback";
/** the apps' bundle ID (root package.json release.bundleId, set at build time; empty in a build without apps) */
export const BUNDLE_ID = process.env.NEXT_PUBLIC_TDJ_BUNDLE_ID ?? "";

/** The redirect URIs a DJ adds: the apps' deep link, or this browser's PKCE page (and a server's hosted login). */
export function ownAppRedirects(o: { app: boolean; origin?: string }): { uris: string[]; server?: string } {
  if (o.app) return { uris: [APP_REDIRECT] };
  const origin = (o.origin ?? "").replace(/\/$/, "");
  return { uris: [`${origin}/callback`], server: `${origin}/api/spotify/callback` };
}

/** The steps at developer.spotify.com/dashboard, in order, as Settings lists them. */
export function ownAppSteps(o: { app: boolean; origin?: string }): string[] {
  const r = ownAppRedirects(o);
  return [
    t("spotify_own.step_create"),
    t("spotify_own.step_redirect", { uris: r.uris.join(", ") }),
    ...(o.app && BUNDLE_ID ? [t("spotify_own.step_bundle", { bundle: BUNDLE_ID })] : []),
    t("spotify_own.step_apis"),
    t("spotify_own.step_users"),
    t("spotify_own.step_copy"),
  ];
}

/** A Spotify Client ID: 32 hexadecimal characters today (letters and digits, at most 64; src-tauri spotify.rs). */
export const isSpotifyClientId = (s: string) => /^[A-Za-z0-9]{1,64}$/.test(s.trim());
/**
 * 2026-12 (the DJ walkthrough, item 10: "not-a-client-id" was saved and sent to accounts.spotify.com, which showed
 * its own error page with no way back) — the shape a Client ID must have before T-DJ keeps it or sends it anywhere:
 * letters and digits only, 16 to 64 of them. The settings store drops anything else (lib/store.ts) and `beginAuth`
 * refuses to leave for Spotify with it (lib/spotify.ts).
 */
export const validSpotifyClientId = (s: string | null | undefined) =>
  /^[A-Za-z0-9]{16,64}$/.test((s ?? "").trim());

/**
 * 2026-12 (the owner: "it doesn't accept my own Client ID"): what a DJ pastes from the dashboard, made into the ID.
 * The dashboard's copy carries the label ("Client ID"), a non-breaking or zero-width space, a line break, or the ID
 * split by spaces on a phone; the 32 hexadecimal characters inside are the ID. Anything else is left as typed (trimmed)
 * for `validSpotifyClientId` to judge.
 */
export function cleanSpotifyClientId(raw: string | null | undefined): string {
  const s = (raw ?? "")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const hex = s.match(/(?:^|[^A-Za-z0-9])([0-9a-fA-F]{32})(?![A-Za-z0-9])/);
  if (hex?.[1]) return hex[1].toLowerCase();
  const unlabelled = s.replace(/^client\s*id\s*[:=]?\s*/i, "");
  const joined = unlabelled.replace(/\s/g, "");
  return /^[0-9a-fA-F]{32}$/.test(joined) ? joined.toLowerCase() : unlabelled;
}

/** Why Spotify refused a sign-in (the apps' `error=spotify_<why>`, src-tauri spotify.rs), and the one thing to check. */
export type SpotifyRefusal = "redirect" | "client" | "premium" | "not_listed" | "denied" | "state" | "failed";

/** "Spotify says: <its words>. <the one thing to check>" — what Settings shows for a refused sign-in. */
export function spotifyRefusalText(why: string, said?: string | null): string {
  const hint = ((): string => {
    switch (why) {
      case "redirect":
        return t("spotify_own.fix_redirect", { uri: APP_REDIRECT });
      case "client":
        return t("spotify_own.fix_client");
      case "premium":
        return t("spotify_own.fix_premium");
      case "not_listed":
        return t("spotify_own.fix_not_listed");
      case "denied":
        return t("spotify_own.fix_denied");
      case "state":
        return t("connectors.the_login_expired_try_again");
      default:
        return t("spotify_own.fix_failed", { uri: APP_REDIRECT });
    }
  })();
  const words = (said ?? "")
    .replace(/\p{Cc}/gu, "")
    .trim()
    .slice(0, 300);
  return words ? `${t("spotify_own.spotify_says", { words })} ${hint}` : hint;
}

/**
 * 2026-12 (the owner, 1.1.4: listed in their own app and still refused): what to check in the dashboard when Spotify
 * refuses an account signed in through the DJ's own app, in order, as the refusal sheet numbers it. Spotify's 2026
 * rules: the exact redirect URI, users added by their Spotify account e-mail, a Premium owner, one Development Mode
 * app per developer account.
 */
export function refusalChecklist(o: { app: boolean; origin?: string }): string[] {
  const uri = ownAppRedirects(o).uris.join(", ");
  return [
    t("connectors.app_check_redirect", { uri }),
    t("connectors.app_check_email"),
    t("connectors.app_check_premium"),
    t("connectors.app_check_one_app"),
    t("connectors.app_check_wait"),
  ];
}
