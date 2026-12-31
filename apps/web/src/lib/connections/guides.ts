import type { MsgKey } from "@/lib/i18n/en";

/**
 * 2026-12 — the guided setup of every connector, as data. One source of truth for three readers:
 *   - Settings → Connections (components/Connections.tsx): one sheet per service, numbered steps, each with a button
 *     straight to the provider's page, the values to paste there (with Copy), one field and "Test connection";
 *   - docs/CONNECTORS.md and docs/SELF_DEPLOY.md: the blocks between `<!-- guide:… -->` marks are rendered from here
 *     (guides.docs.test.ts fails when they differ; `pnpm guides:build` rewrites them);
 *   - `tdj connectors` (packages/cli/src/guides.json, written by the same command).
 * A DJ's guide speaks through the dictionaries (en.ts, tr.ts); an owner's guide (a self-deployed server, a release
 * build) is English only, as the docs and the CLI are. Nothing here is a secret or belongs to one deployment: the
 * address is `{origin}`, the apps' bundle ID is `{bundle}` (NEXT_PUBLIC_TDJ_BUNDLE_ID), filled where it is shown.
 */
export type Txt = MsgKey | { en: string };

/** where a step, a value or a link applies: the Mac / iPhone / iPad apps, or the web app in a browser */
export type Platform = "app" | "web";

export interface GuideLink {
  /** the exact page at the provider, never a home page */
  url: string;
  label: Txt;
  /** only for this choice (the AI provider picked in step 1) */
  when?: string;
}
export interface CopyItem {
  /** where the value goes at the provider ("Redirect URI", "Bundle ID", "Scope") */
  label: Txt;
  /** the value, with `{origin}` and `{bundle}` filled by `fill()` */
  value: string;
  on?: Platform;
}
/** what the app puts under a step: the field, the sign-in button, a pasted code, a choice, a way into Settings */
export type StepAction = "paste" | "signin" | "code" | "pick_ai" | "open_sync";
export interface GuideStep {
  text: Txt;
  links?: GuideLink[];
  copy?: CopyItem[];
  on?: Platform;
  action?: StepAction;
}

/** what the DJ pastes at the end: its kind picks the shape check, the place it is kept and the test */
export type FieldKind =
  | "spotify_client_id"
  | "youtube_key"
  | "ai_key"
  | "dropbox_app_key"
  | "google_client_id"
  | "sync_code"
  /** 2026-12: a Musixmatch / Genius key (Settings → Connections → Lyrics), the same field as the guides' */
  | "lyrics_key";
export interface GuideField {
  kind: FieldKind;
  label: Txt;
  /** typed hidden (a key), or shown (a public identifier) */
  secret: boolean;
}

/** the "Test connection" of a guide: one real, minimal request (lib/connections/testConnection.ts) */
export type TestId =
  | "spotify"
  | "youtube"
  | "ai"
  | "dropbox"
  | "google_drive"
  | "sync"
  | "deezer"
  | "musicbrainz"
  | "lrclib";

export type ServiceId =
  | "spotify"
  | "youtube"
  | "google_drive"
  | "dropbox"
  | "ai"
  | "sync"
  | "deezer"
  | "musicbrainz"
  | "lrclib"
  | "apple_music";

export type GuideId =
  | "spotify"
  | "spotify_own"
  | "youtube_key"
  | "ai_key"
  | "dropbox"
  | "dropbox_own"
  | "google_drive"
  | "google_drive_own"
  | "sync"
  | "server_spotify"
  | "server_youtube"
  | "server_google"
  | "server_dropbox"
  | "pipedream"
  | "app_builds";

/** a variable a self-deployer or a release build sets (docs/SELF_DEPLOY.md lists every one) */
export interface EnvVar {
  name: string;
  /** `secret`: a GitHub secret / Parameter Store SecureString; `variable`: a repository variable or plain env */
  kind: "secret" | "variable";
  what: string;
}

export interface Guide {
  id: GuideId;
  service: ServiceId;
  /** a DJ in Settings, or the person who runs a server or builds the apps (docs and CLI only) */
  audience: "dj" | "owner";
  title: Txt;
  /** what it gives */
  gives: Txt;
  /** who needs it */
  who: Txt;
  limits: Txt;
  /** at most five on either platform (guides.test.ts) */
  steps: GuideStep[];
  field?: GuideField;
  test?: TestId;
  troubleshooting: Txt[];
  env?: EnvVar[];
  /** the heading in docs/CONNECTORS.md this guide sits under */
  docs: string;
}

/* ---------- the provider pages (deep links, never a home page) ---------- */

export const LINKS = {
  spotifyDashboard: "https://developer.spotify.com/dashboard",
  googleProject: "https://console.cloud.google.com/projectcreate",
  youtubeApi: "https://console.cloud.google.com/apis/library/youtube.googleapis.com",
  driveApi: "https://console.cloud.google.com/apis/library/drive.googleapis.com",
  googleCredentials: "https://console.cloud.google.com/apis/credentials",
  googleAudience: "https://console.cloud.google.com/auth/audience",
  googleScopes: "https://console.cloud.google.com/auth/scopes",
  googleBranding: "https://console.cloud.google.com/auth/branding",
  dropboxApps: "https://www.dropbox.com/developers/apps",
  anthropicKeys: "https://console.anthropic.com/settings/keys",
  openaiKeys: "https://platform.openai.com/api-keys",
  geminiKeys: "https://aistudio.google.com/apikey",
  openrouterKeys: "https://openrouter.ai/settings/keys",
  pipedreamProjects: "https://pipedream.com/projects",
  pipedreamConnect: "https://pipedream.com/docs/connect",
} as const;

/* ---------- redirect addresses and scopes ---------- */

/** the apps' deep link Spotify comes back through (lib/app/pkce.ts SPOTIFY_APP_REDIRECT) */
export const SPOTIFY_APP_REDIRECT = "tdj://spotify-callback";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const YOUTUBE_SCOPE = "https://www.googleapis.com/auth/youtube";

export interface FillContext {
  /** this web app's address (`location.origin`, or the deployment's public URL) */
  origin: string;
  /** the apps' bundle ID (NEXT_PUBLIC_TDJ_BUNDLE_ID); empty in a build without apps */
  bundleId: string;
}
const clean = (origin: string) => origin.replace(/\/+$/, "");

/** Every redirect address T-DJ ever asks a provider to send a sign-in back to, for one address and bundle ID. */
export function redirects(c: FillContext) {
  const o = clean(c.origin);
  return {
    /** Spotify, the apps (PKCE) */
    spotifyApp: SPOTIFY_APP_REDIRECT,
    /** Spotify, the web app in the browser (PKCE) */
    spotifyWeb: `${o}/callback`,
    /** Spotify, a server's own "Log in with Spotify" */
    spotifyServer: `${o}/api/spotify/callback`,
    /** Dropbox, the web app in the browser (PKCE) */
    dropboxWeb: `${o}/connections/callback`,
    dropboxServer: `${o}/api/dropbox/callback`,
    /** Google, the apps: the iOS client's redirect is the bundle ID as a scheme */
    googleApp: `${c.bundleId.toLowerCase()}:/oauth2redirect`,
    googleServer: `${o}/api/google/callback`,
  };
}
export type RedirectId = keyof ReturnType<typeof redirects>;

/** `{origin}` and `{bundle}` in a value, filled. */
export const fill = (value: string, c: FillContext) =>
  value.replaceAll("{origin}", clean(c.origin)).replaceAll("{bundle}", c.bundleId);

const en = (s: string): Txt => ({ en: s });

/* ---------- the guides ---------- */

export const GUIDES: readonly Guide[] = [
  {
    id: "spotify",
    service: "spotify",
    audience: "dj",
    title: "guide.spotify.title",
    gives: "guide.spotify.gives",
    who: "guide.spotify.who",
    limits: "guide.spotify.limits",
    steps: [{ text: "guide.spotify.s1", action: "signin" }, { text: "guide.spotify.s2" }],
    test: "spotify",
    troubleshooting: ["guide.spotify.t1", "guide.spotify.t2"],
    docs: "spotify",
  },
  {
    id: "spotify_own",
    service: "spotify",
    audience: "dj",
    title: "guide.spotify_own.title",
    gives: "guide.spotify_own.gives",
    who: "guide.spotify_own.who",
    limits: "guide.spotify_own.limits",
    steps: [
      {
        text: "guide.spotify_own.s1",
        links: [{ url: LINKS.spotifyDashboard, label: "guide.spotify_own.s1_link" }],
      },
      {
        text: "guide.spotify_own.s2",
        copy: [
          { label: "guide.copy.redirect_uri", value: SPOTIFY_APP_REDIRECT, on: "app" },
          { label: "guide.copy.redirect_uri", value: "{origin}/callback", on: "web" },
          { label: "guide.copy.bundle_id", value: "{bundle}", on: "app" },
        ],
      },
      { text: "guide.spotify_own.s3" },
      { text: "guide.spotify_own.s4", action: "paste" },
      { text: "guide.spotify_own.s5", action: "signin" },
    ],
    field: { kind: "spotify_client_id", label: "guide.spotify_own.field", secret: false },
    test: "spotify",
    troubleshooting: ["guide.spotify_own.t1", "guide.spotify_own.t2", "guide.spotify_own.t3"],
    docs: "spotify",
  },
  {
    id: "youtube_key",
    service: "youtube",
    audience: "dj",
    title: "guide.youtube_key.title",
    gives: "guide.youtube_key.gives",
    who: "guide.youtube_key.who",
    limits: "guide.youtube_key.limits",
    steps: [
      {
        text: "guide.youtube_key.s1",
        links: [{ url: LINKS.googleProject, label: "guide.youtube_key.s1_link" }],
      },
      {
        text: "guide.youtube_key.s2",
        links: [{ url: LINKS.youtubeApi, label: "guide.youtube_key.s2_link" }],
      },
      {
        text: "guide.youtube_key.s3",
        links: [{ url: LINKS.googleCredentials, label: "guide.youtube_key.s3_link" }],
      },
      {
        text: "guide.youtube_key.s4",
        copy: [{ label: "guide.copy.website", value: "{origin}/*", on: "web" }],
      },
      { text: "guide.youtube_key.s5", action: "paste" },
    ],
    field: { kind: "youtube_key", label: "guide.youtube_key.field", secret: true },
    test: "youtube",
    troubleshooting: ["guide.youtube_key.t1", "guide.youtube_key.t2", "guide.youtube_key.t3"],
    docs: "youtube-data-api-v3",
  },
  {
    id: "ai_key",
    service: "ai",
    audience: "dj",
    title: "guide.ai_key.title",
    gives: "guide.ai_key.gives",
    who: "guide.ai_key.who",
    limits: "guide.ai_key.limits",
    steps: [
      {
        text: "guide.ai_key.s1",
        action: "pick_ai",
        links: [
          { url: LINKS.anthropicKeys, label: "guide.ai_key.link_anthropic", when: "anthropic" },
          { url: LINKS.openaiKeys, label: "guide.ai_key.link_openai", when: "openai" },
          { url: LINKS.geminiKeys, label: "guide.ai_key.link_gemini", when: "gemini" },
          { url: LINKS.openrouterKeys, label: "guide.ai_key.link_openrouter", when: "openrouter" },
        ],
      },
      { text: "guide.ai_key.s2" },
      { text: "guide.ai_key.s3", action: "paste" },
    ],
    field: { kind: "ai_key", label: "guide.ai_key.field", secret: true },
    test: "ai",
    troubleshooting: ["guide.ai_key.t1", "guide.ai_key.t2", "guide.ai_key.t3"],
    docs: "ai-provider-keys",
  },
  {
    id: "dropbox",
    service: "dropbox",
    audience: "dj",
    title: "guide.dropbox.title",
    gives: "guide.dropbox.gives",
    who: "guide.dropbox.who",
    limits: "guide.dropbox.limits",
    steps: [
      { text: "guide.dropbox.s1", action: "signin" },
      { text: "guide.dropbox.s2_web", on: "web" },
      { text: "guide.dropbox.s2_app", on: "app", action: "code" },
    ],
    test: "dropbox",
    troubleshooting: ["guide.dropbox.t1", "guide.dropbox.t2"],
    docs: "dropbox",
  },
  {
    id: "dropbox_own",
    service: "dropbox",
    audience: "dj",
    title: "guide.dropbox_own.title",
    gives: "guide.dropbox_own.gives",
    who: "guide.dropbox_own.who",
    limits: "guide.dropbox_own.limits",
    steps: [
      {
        text: "guide.dropbox_own.s1",
        links: [{ url: LINKS.dropboxApps, label: "guide.dropbox_own.s1_link" }],
      },
      {
        text: "guide.dropbox_own.s2",
        copy: [
          { label: "guide.copy.permission", value: "files.content.write" },
          { label: "guide.copy.permission", value: "sharing.write" },
        ],
      },
      {
        text: "guide.dropbox_own.s3",
        copy: [{ label: "guide.copy.redirect_uri", value: "{origin}/connections/callback", on: "web" }],
      },
      { text: "guide.dropbox_own.s4", action: "paste" },
      { text: "guide.dropbox_own.s5_web", on: "web", action: "signin" },
      { text: "guide.dropbox_own.s5_app", on: "app", action: "signin" },
    ],
    field: { kind: "dropbox_app_key", label: "guide.dropbox_own.field", secret: false },
    test: "dropbox",
    troubleshooting: ["guide.dropbox_own.t1", "guide.dropbox_own.t2", "guide.dropbox_own.t3"],
    docs: "dropbox",
  },
  {
    id: "google_drive",
    service: "google_drive",
    audience: "dj",
    title: "guide.google_drive.title",
    gives: "guide.google_drive.gives",
    who: "guide.google_drive.who",
    limits: "guide.google_drive.limits",
    steps: [{ text: "guide.google_drive.s1", action: "signin" }, { text: "guide.google_drive.s2" }],
    test: "google_drive",
    troubleshooting: ["guide.google_drive.t1", "guide.google_drive.t2"],
    docs: "google-drive-oauth",
  },
  {
    id: "google_drive_own",
    service: "google_drive",
    audience: "dj",
    title: "guide.google_drive_own.title",
    gives: "guide.google_drive_own.gives",
    who: "guide.google_drive_own.who",
    limits: "guide.google_drive_own.limits",
    steps: [
      {
        text: "guide.google_drive_own.s1",
        links: [
          { url: LINKS.driveApi, label: "guide.google_drive_own.s1_link" },
          { url: LINKS.youtubeApi, label: "guide.google_drive_own.s1_link_youtube" },
        ],
      },
      {
        text: "guide.google_drive_own.s2",
        links: [{ url: LINKS.googleAudience, label: "guide.google_drive_own.s2_link" }],
        copy: [
          { label: "guide.copy.scope", value: DRIVE_SCOPE },
          { label: "guide.copy.scope_youtube", value: YOUTUBE_SCOPE },
        ],
      },
      {
        text: "guide.google_drive_own.s3",
        links: [{ url: LINKS.googleCredentials, label: "guide.google_drive_own.s3_link" }],
        copy: [{ label: "guide.copy.bundle_id", value: "{bundle}" }],
      },
      { text: "guide.google_drive_own.s4", action: "paste" },
      { text: "guide.google_drive_own.s5", action: "signin" },
    ],
    field: { kind: "google_client_id", label: "guide.google_drive_own.field", secret: false },
    test: "google_drive",
    troubleshooting: ["guide.google_drive_own.t1", "guide.google_drive_own.t2", "guide.google_drive_own.t3"],
    docs: "google-drive-oauth",
  },
  {
    id: "sync",
    service: "sync",
    audience: "dj",
    title: "guide.sync.title",
    gives: "guide.sync.gives",
    who: "guide.sync.who",
    limits: "guide.sync.limits",
    steps: [
      { text: "guide.sync.s1", action: "open_sync" },
      { text: "guide.sync.s2" },
      { text: "guide.sync.s3", action: "paste" },
    ],
    field: { kind: "sync_code", label: "guide.sync.field", secret: true },
    test: "sync",
    troubleshooting: ["guide.sync.t1", "guide.sync.t2"],
    docs: "sync-code",
  },

  /* ----- the person who runs a server, or builds the apps: docs and `tdj connectors` ----- */
  {
    id: "server_spotify",
    service: "spotify",
    audience: "owner",
    title: en("Spotify: your server's own “Log in with Spotify”"),
    gives: en(
      "“Log in with Spotify” for every DJ of your server: playlists, full tracks in Listen, ISRC matching.",
    ),
    who: en("A self-deployer who wants DJs to sign in without creating a Spotify app each."),
    limits: en(
      "Personal tier (formerly Development Mode): the owner plus 5 listed users per Spotify app, and the owner needs Premium. Business tier (formerly extended quota, 2026-12): a registered business with KYB verification; the 250,000-user threshold is gone.",
    ),
    steps: [
      {
        text: en("Create app (any name and description). APIs used: Web API and Web Playback SDK."),
        links: [{ url: LINKS.spotifyDashboard, label: en("Open the Spotify dashboard") }],
      },
      {
        text: en("Redirect URIs: add each of these exactly, then save."),
        copy: [
          { label: en("Redirect URI (the server's login)"), value: "{origin}/api/spotify/callback" },
          { label: en("Redirect URI (your own Client ID in the browser)"), value: "{origin}/callback" },
          { label: en("Redirect URI (the Mac, iPhone and iPad apps)"), value: SPOTIFY_APP_REDIRECT },
        ],
      },
      {
        text: en(
          "User Management: add the name and Spotify e-mail of each DJ who logs in (5 at most in Development Mode).",
        ),
      },
      { text: en("Basic Information: copy the Client ID, then View client secret and copy it.") },
      {
        text: en(
          "Give both to the server (`pnpm tdj connectors --only spotify`, or /admin), then press Test at /admin.",
        ),
      },
    ],
    troubleshooting: [
      en(
        "“INVALID_CLIENT: Invalid redirect URI”: the address in the dashboard differs from your server's by a character (http/https, a trailing slash, www).",
      ),
      en(
        "A DJ sees “not registered in the Developer Dashboard”: add them under User Management, or they use their own Spotify app in Settings → Connections.",
      ),
      en("A local run: use http://127.0.0.1:3000, never localhost (Spotify rejects it)."),
    ],
    env: [
      { name: "SPOTIFY_CLIENT_ID", kind: "variable", what: "the Spotify app's Client ID (public)" },
      { name: "SPOTIFY_CLIENT_SECRET", kind: "secret", what: "the Spotify app's client secret" },
    ],
    docs: "spotify",
  },
  {
    id: "server_youtube",
    service: "youtube",
    audience: "owner",
    title: en("YouTube: your server's API key"),
    gives: en("“Find a video” for every DJ of your server without a Google sign-in."),
    who: en("A self-deployer; a DJ's own key in Settings works without it."),
    limits: en(
      "10,000 units a day per Google Cloud project; one search costs 100 (about 100 searches a day, shared by all DJs).",
    ),
    steps: [
      {
        text: en("Create a Google Cloud project (or pick one)."),
        links: [{ url: LINKS.googleProject, label: en("Create a project") }],
      },
      {
        text: en("Enable “YouTube Data API v3”."),
        links: [{ url: LINKS.youtubeApi, label: en("Open YouTube Data API v3") }],
      },
      {
        text: en("Create credentials → API key."),
        links: [{ url: LINKS.googleCredentials, label: en("Open Credentials") }],
      },
      {
        text: en(
          "Edit the key: API restrictions → Restrict key → YouTube Data API v3 only. Application restrictions: None (the server calls Google from changing addresses).",
        ),
      },
      { text: en("Give it to the server: `pnpm tdj connectors --only youtube`.") },
    ],
    troubleshooting: [
      en("“quotaExceeded”: the day's 10,000 units are used; they reset at midnight Pacific time."),
      en("“API key not valid” right after creating it: a new key can take a few minutes."),
    ],
    env: [{ name: "YOUTUBE_API_KEY", kind: "secret", what: "the YouTube Data API key of the server" }],
    docs: "youtube-data-api-v3",
  },
  {
    id: "server_google",
    service: "google_drive",
    audience: "owner",
    title: en("Google: your server's “Connect with Google” (Drive and YouTube playlists)"),
    gives: en(
      "“Connect with Google” for every DJ of your server: export files to Drive (drive.file) and YouTube playlists.",
    ),
    who: en(
      "A self-deployer. It is the only way to Google Drive in a browser: Google's web clients need a client secret, which only a server can keep.",
    ),
    limits: en(
      "While the consent screen is in Testing: 100 test users and sign-ins that expire after 7 days. The youtube scope needs Google's verification before publishing.",
    ),
    steps: [
      {
        text: en("Enable “Google Drive API” (and “YouTube Data API v3” for playlists)."),
        links: [
          { url: LINKS.driveApi, label: en("Open Google Drive API") },
          { url: LINKS.youtubeApi, label: en("Open YouTube Data API v3") },
        ],
      },
      {
        text: en(
          "Branding: app name, support e-mail, your domain. Audience: External, and add each DJ under Test users.",
        ),
        links: [
          { url: LINKS.googleBranding, label: en("Open Branding") },
          { url: LINKS.googleAudience, label: en("Open Audience") },
        ],
      },
      {
        text: en("Data access → Add or remove scopes: openid, email, profile and these."),
        links: [{ url: LINKS.googleScopes, label: en("Open Data access") }],
        copy: [
          { label: en("Scope (Drive, non-sensitive)"), value: DRIVE_SCOPE },
          { label: en("Scope (YouTube playlists, sensitive)"), value: YOUTUBE_SCOPE },
        ],
      },
      {
        text: en("Create credentials → OAuth client ID → Web application → Authorised redirect URIs."),
        links: [{ url: LINKS.googleCredentials, label: en("Open Credentials") }],
        copy: [{ label: en("Authorised redirect URI"), value: "{origin}/api/google/callback" }],
      },
      {
        text: en(
          "Copy the Client ID and the Client secret and give both to the server: `pnpm tdj connectors --only google`.",
        ),
      },
    ],
    troubleshooting: [
      en(
        "“Error 400: redirect_uri_mismatch”: the Authorised redirect URI differs from your server's address by a character.",
      ),
      en(
        "“Access blocked: this app has not completed verification”: the DJ's e-mail is not under Test users.",
      ),
      en(
        "DJs must sign in again every week: the consent screen is still in Testing; publish it (drive.file alone needs only brand verification).",
      ),
    ],
    env: [
      { name: "GOOGLE_CLIENT_ID", kind: "variable", what: "the Web application client's ID (public)" },
      { name: "GOOGLE_CLIENT_SECRET", kind: "secret", what: "the Web application client's secret" },
    ],
    docs: "google-drive-oauth",
  },
  {
    id: "server_dropbox",
    service: "dropbox",
    audience: "owner",
    title: en("Dropbox: your server's “Connect Dropbox”"),
    gives: en(
      "“Connect Dropbox” for every DJ of your server: export files land in /Apps/<your app>/<set name>/ with a shared link.",
    ),
    who: en(
      "A self-deployer who wants the sign-in kept by the server. Without it, the build's Dropbox Client ID or a DJ's own app key signs in from the device (PKCE, no secret).",
    ),
    limits: en(
      "Development status: 500 linked users; Dropbox asks for a production review once 50 have linked.",
    ),
    steps: [
      {
        text: en("Create app → Scoped access → App folder → a name (files land in /Apps/<name>/)."),
        links: [{ url: LINKS.dropboxApps, label: en("Open the Dropbox App Console") }],
      },
      {
        text: en("Permissions tab: tick these (account_info.read is on by default) and press Submit."),
        copy: [
          { label: en("Permission"), value: "files.content.write" },
          { label: en("Permission"), value: "sharing.write" },
        ],
      },
      {
        text: en(
          "Settings tab → OAuth 2 → Redirect URIs: add these. For sign-ins from the device also set “Allow public clients (Implicit Grant & PKCE)” to Allow.",
        ),
        copy: [
          { label: en("Redirect URI (the server's login)"), value: "{origin}/api/dropbox/callback" },
          {
            label: en("Redirect URI (sign-in from the browser, PKCE)"),
            value: "{origin}/connections/callback",
          },
        ],
      },
      {
        text: en(
          "Copy the App key and the App secret and give both to the server: `pnpm tdj connectors --only dropbox`.",
        ),
      },
    ],
    troubleshooting: [
      en(
        "“Invalid redirect_uri”: it must be registered exactly; Dropbox accepts https addresses and http://localhost only.",
      ),
      en(
        "Files do not appear: with App folder access they are under /Apps/<your app name>/ in the DJ's Dropbox.",
      ),
    ],
    env: [
      { name: "DROPBOX_APP_KEY", kind: "variable", what: "the Dropbox app key (public)" },
      { name: "DROPBOX_APP_SECRET", kind: "secret", what: "the Dropbox app secret" },
    ],
    docs: "dropbox",
  },
  {
    id: "pipedream",
    service: "spotify",
    audience: "owner",
    title: en("Pipedream Connect: one-tap sign-ins through your server (optional)"),
    gives: en(
      "“Connect (one tap)” for Spotify, YouTube, Dropbox and Google Drive through Pipedream's own OAuth apps: no developer app per DJ.",
    ),
    who: en("Optional. A self-deployer with many DJs who accepts a third party in the path and its price."),
    limits: en(
      "Free plan: development only (10 test users). Production: the Startup plan, 100 users included, then a fee per user. Spotify through Pipedream cannot play full tracks in Listen.",
    ),
    steps: [
      {
        text: en("Create a project; its ID starts with proj_."),
        links: [{ url: LINKS.pipedreamProjects, label: en("Open Pipedream projects") }],
      },
      {
        text: en("Workspace settings → API → New OAuth client: copy the Client ID and the Client secret."),
      },
      {
        text: en("The project's Connect → Configuration: add your app's address under Allowed origins."),
        copy: [{ label: en("Allowed origin"), value: "{origin}" }],
      },
      {
        text: en(
          "Give the three values to the server's environment: `pnpm tdj connectors --only pipedream --target github`, then deploy again.",
        ),
      },
      {
        text: en("Keep PIPEDREAM_ENVIRONMENT at development until your plan allows production users."),
        links: [{ url: LINKS.pipedreamConnect, label: en("Read the Connect docs") }],
      },
    ],
    troubleshooting: [
      en(
        "No one-tap button in Settings: the three PIPEDREAM_* values must be in the server's environment (not Parameter Store); check with `pnpm tdj connectors --check`.",
      ),
      en(
        "A DJ cannot connect on the free plan: in development each DJ must be signed in to pipedream.com while connecting.",
      ),
    ],
    env: [
      { name: "PIPEDREAM_PROJECT_ID", kind: "variable", what: "the Pipedream project (proj_…)" },
      { name: "PIPEDREAM_CLIENT_ID", kind: "variable", what: "the Pipedream OAuth client's ID" },
      { name: "PIPEDREAM_CLIENT_SECRET", kind: "secret", what: "the Pipedream OAuth client's secret" },
      { name: "PIPEDREAM_ENVIRONMENT", kind: "variable", what: "development (default) or production" },
    ],
    docs: "pipedream-connect-optional",
  },
  {
    id: "app_builds",
    service: "spotify",
    audience: "owner",
    title: en("The Client IDs built into the apps and the web app (one-tap sign-in)"),
    gives: en(
      "One-tap “Log in with Spotify”, “Connect Dropbox” and “Sign in with Google” from the device itself: PKCE, no client secret, no server.",
    ),
    who: en(
      "Whoever builds the Mac, iPhone and iPad apps (repository variables), and a self-deployer who wants one-tap Dropbox in the browser (build-time environment).",
    ),
    limits: en(
      "Public identifiers only. Without one, Settings shows the guided setup for the DJ's own app instead of a sign-in button.",
    ),
    steps: [
      {
        text: en(
          "Spotify: create an app with the apps' redirect URI and bundle ID (iOS), and add each DJ under User Management.",
        ),
        links: [{ url: LINKS.spotifyDashboard, label: en("Open the Spotify dashboard") }],
        copy: [
          { label: en("Redirect URI"), value: SPOTIFY_APP_REDIRECT },
          { label: en("iOS bundle ID"), value: "{bundle}" },
        ],
      },
      {
        text: en(
          "Dropbox: create a Scoped, App folder app with files.content.write and sharing.write; under OAuth 2 allow public clients (PKCE) and add the web redirect URI. The apps need no redirect: Dropbox shows a code the DJ pastes.",
        ),
        links: [{ url: LINKS.dropboxApps, label: en("Open the Dropbox App Console") }],
        copy: [{ label: en("Redirect URI (web)"), value: "{origin}/connections/callback" }],
      },
      {
        text: en(
          "Google (apps only): enable the Drive API, add the drive.file scope, then create an OAuth client ID of type iOS with the apps' bundle ID. No secret is issued.",
        ),
        links: [{ url: LINKS.googleCredentials, label: en("Open Credentials") }],
        copy: [
          { label: en("Bundle ID"), value: "{bundle}" },
          { label: en("Scope"), value: DRIVE_SCOPE },
        ],
      },
      {
        text: en(
          "Set the three public IDs as repository variables (Settings → Secrets and variables → Actions → Variables), or in the build's environment, then build again.",
        ),
      },
    ],
    troubleshooting: [
      en(
        "A row still says “Needs setup” after setting a variable: the IDs are read at build time; build (or deploy) again.",
      ),
      en(
        "Google sign-in opens but never comes back: the iOS client's bundle ID must be the build's own (TDJ_APP_BUNDLE_ID).",
      ),
    ],
    env: [
      {
        name: "TDJ_SPOTIFY_CLIENT_ID",
        kind: "variable",
        what: "the Spotify Client ID the apps sign in with",
      },
      {
        name: "TDJ_DROPBOX_CLIENT_ID",
        kind: "variable",
        what: "the Dropbox app key for one-tap Dropbox (apps and web)",
      },
      {
        name: "TDJ_GOOGLE_CLIENT_ID",
        kind: "variable",
        what: "the Google iOS client ID for one-tap Drive (apps)",
      },
    ],
    docs: "for-whoever-builds-the-apps",
  },
];

export const guide = (id: GuideId): Guide => {
  const g = GUIDES.find((x) => x.id === id);
  if (!g) throw new Error(`unknown guide ${id}`);
  return g;
};

/** The steps of a guide on one platform, in order: nothing the other platform needs is in them. */
export function stepsFor(g: Guide, platform: Platform): GuideStep[] {
  return g.steps
    .filter((s) => !s.on || s.on === platform)
    .map((s) => ({ ...s, copy: s.copy?.filter((c) => !c.on || c.on === platform) }));
}

/** Every address a guide sends anyone to. */
export const linksOf = (g: Guide): string[] => g.steps.flatMap((s) => (s.links ?? []).map((l) => l.url));

/** Every value a guide asks to paste at a provider, filled. */
export const copiesOf = (g: Guide, c: FillContext): string[] =>
  g.steps.flatMap((s) => (s.copy ?? []).map((x) => fill(x.value, c)));

/* ---------- which guide a service shows (progressive: one at a time) ---------- */

export interface PlanContext {
  app: boolean;
  /** what this deployment (or, in the apps, the linked server) signs DJs in with */
  server: { spotify: boolean; google: boolean; dropbox: boolean };
  /** the public Client IDs this build ships with */
  builtIn: { spotify: boolean; dropbox: boolean; google: boolean };
  /** the DJ saved an ID of their own for it */
  own: { spotify: boolean; dropbox: boolean; google: boolean };
}
/** who runs the sign-in: the server's app, the build's Client ID (PKCE on the device), or the DJ's own app (PKCE) */
export type Via = "server" | "builtin" | "own";
export interface Plan {
  /** the guide the sheet opens on; null when nothing can be set up here (`note` says why) */
  primary: GuideId | null;
  via: Via | null;
  /** behind the sheet's one disclosure */
  advanced: GuideId[];
  note?: MsgKey;
  /**
   * 2026-12: one-tap sign-in is not in this build, so the DJ sets up their own app or key once. Said plainly above
   * the steps (a current limitation), and only until the service is connected.
   */
  limitation?: MsgKey;
}

/**
 * The DJ's own ID wins (they chose it); then one tap with what is already there (the server's app in a browser,
 * the build's Client ID in the apps and for Dropbox on the web); else the guided setup of their own app, never a
 * button that cannot work.
 */
export function planFor(service: ServiceId, c: PlanContext): Plan {
  const oneTap = (key: "spotify" | "dropbox" | "google"): Via | null => {
    if (c.app) return c.builtIn[key] ? "builtin" : c.server[key] ? "server" : null;
    // a browser: the server's own sign-in first; Dropbox can also sign in from the page itself (PKCE)
    return c.server[key] ? "server" : key === "dropbox" && c.builtIn.dropbox ? "builtin" : null;
  };
  switch (service) {
    case "spotify": {
      if (c.own.spotify) return { primary: "spotify_own", via: "own", advanced: [] };
      const via = oneTap("spotify");
      return via
        ? { primary: "spotify", via, advanced: ["spotify_own"] }
        : { primary: "spotify_own", via: "own", advanced: [], limitation: "guide.limitation" };
    }
    case "dropbox": {
      if (c.own.dropbox) return { primary: "dropbox_own", via: "own", advanced: [] };
      const via = oneTap("dropbox");
      return via
        ? { primary: "dropbox", via, advanced: ["dropbox_own"] }
        : { primary: "dropbox_own", via: "own", advanced: [], limitation: "guide.limitation" };
    }
    case "google_drive": {
      if (c.app && c.own.google) return { primary: "google_drive_own", via: "own", advanced: [] };
      const via = oneTap("google");
      if (via) return { primary: "google_drive", via, advanced: c.app ? ["google_drive_own"] : [] };
      // a browser cannot keep the secret Google's web clients need: the apps, or the server's owner
      if (!c.app) return { primary: null, via: null, advanced: [], note: "guide.google_drive.web_none" };
      return { primary: "google_drive_own", via: "own", advanced: [], limitation: "guide.limitation" };
    }
    case "youtube":
      return { primary: "youtube_key", via: "own", advanced: [], limitation: "guide.limitation" };
    case "ai":
      return { primary: "ai_key", via: "own", advanced: [] };
    case "sync":
      return { primary: "sync", via: null, advanced: [] };
    case "apple_music":
      return { primary: null, via: null, advanced: [], note: "guide.apple_music.note" };
    default:
      return { primary: null, via: null, advanced: [], note: "guide.keyless.note" };
  }
}

/* ---------- the list: one row, one status, one button ---------- */

export type RowState =
  | "connected"
  | "rejected"
  | "unreachable"
  | "untested"
  | "needs_setup"
  | "optional"
  | "checking"
  | "soon";
export interface RowFacts {
  /** signed in, a key saved, sync on: it works now */
  connected: boolean;
  /** still asking the server what it has */
  checking?: boolean;
  /** what the last "Test connection" said, for what is in use now (lib/connections/lastTest.ts) */
  test?: "connected" | "rejected" | "unreachable" | "untested";
  /** it rests on a key the DJ pasted: never tested reads "Not tested", not "Connected" */
  keyed?: boolean;
}
/** Spotify is what a night is played and exported with: without it the row asks for setup; the rest are optional. */
export function rowState(service: ServiceId, f: RowFacts): RowState {
  if (service === "deezer" || service === "musicbrainz" || service === "lrclib") return "connected";
  if (service === "apple_music") return "soon";
  if (f.connected) {
    // 2026-12 (DJ round 2): the status is the last test's answer, never "Connected" over a rejected key
    if (f.test === "rejected" || f.test === "unreachable") return f.test;
    if (f.keyed && (!f.test || f.test === "untested")) return "untested";
    return "connected";
  }
  if (f.checking) return "checking";
  return service === "spotify" ? "needs_setup" : "optional";
}

/** The services of Settings → Connections, in order; the keyless ones and Apple Music fold under "More". */
export const MAIN_SERVICES: readonly ServiceId[] = [
  "spotify",
  "youtube",
  "google_drive",
  "dropbox",
  "ai",
  "sync",
];
export const MORE_SERVICES: readonly ServiceId[] = ["deezer", "musicbrainz", "lrclib", "apple_music"];
/** the test of a keyless service's sheet */
export const KEYLESS_TEST: Partial<Record<ServiceId, TestId>> = {
  deezer: "deezer",
  musicbrainz: "musicbrainz",
  lrclib: "lrclib",
};

/* ---------- rendering for the docs and the CLI (English) ---------- */

export type Dict = Partial<Record<string, string>>;
export const english = (x: Txt, dict: Dict): string => (typeof x === "string" ? (dict[x] ?? x) : x.en);

/** the placeholders the docs and the CLI show where the app shows the real values */
export const DOC_FILL: FillContext = { origin: "https://your-app.example", bundleId: "<bundle id>" };

const where = (on?: Platform) => (on === "app" ? "the apps" : on === "web" ? "the web app" : "");

/** A guide as Markdown: what it gives, who needs it, its limits, the numbered steps with their links and values, then the troubleshooting. */
export function guideMarkdown(g: Guide, dict: Dict, c: FillContext = DOC_FILL): string {
  const out: string[] = [
    `**What it gives:** ${english(g.gives, dict)}`,
    "",
    `**Who needs it:** ${english(g.who, dict)}`,
    "",
    `**Limits:** ${english(g.limits, dict)}`,
    "",
  ];
  g.steps.forEach((s, i) => {
    out.push(`${i + 1}. ${s.on ? `*${where(s.on)}:* ` : ""}${english(s.text, dict)}`);
    for (const l of s.links ?? []) out.push(`   - [${english(l.label, dict)}](${l.url})`);
    for (const x of s.copy ?? [])
      out.push(`   - ${english(x.label, dict)}${x.on ? ` (${where(x.on)})` : ""}: \`${fill(x.value, c)}\``);
  });
  if (g.troubleshooting.length) {
    out.push("", "If it does not work:", "");
    for (const t of g.troubleshooting) out.push(`- ${english(t, dict)}`);
  }
  return out.join("\n");
}

/** The environment table of the owner guides (docs/SELF_DEPLOY.md). */
export function envMarkdown(): string {
  const rows = GUIDES.flatMap((g) =>
    (g.env ?? []).map(
      (e) => `| \`${e.name}\` | ${e.kind === "secret" ? "**secret**" : "variable"} | ${e.what} |`,
    ),
  );
  return ["| Name | Kind | What |", "|---|---|---|", ...rows].join("\n");
}

export interface CliGuide {
  id: GuideId;
  audience: "dj" | "owner";
  title: string;
  gives: string;
  who: string;
  limits: string;
  console: string | null;
  /** `{origin}` and `{bundle}` are filled by the CLI with the deployment's address */
  steps: Array<{ text: string; links: string[]; copy: Array<{ label: string; value: string }> }>;
  troubleshooting: string[];
  env: EnvVar[];
  docs: string;
}
/** What `tdj connectors` prints: every guide, in English, values unfilled. */
export function cliGuides(dict: Dict): CliGuide[] {
  return GUIDES.map((g) => ({
    id: g.id,
    audience: g.audience,
    title: english(g.title, dict),
    gives: english(g.gives, dict),
    who: english(g.who, dict),
    limits: english(g.limits, dict),
    console: linksOf(g)[0] ?? null,
    steps: g.steps.map((s) => ({
      text: `${s.on ? `${where(s.on)}: ` : ""}${english(s.text, dict)}`,
      links: (s.links ?? []).map((l) => l.url),
      copy: (s.copy ?? []).map((x) => ({
        label: `${english(x.label, dict)}${x.on ? ` (${where(x.on)})` : ""}`,
        value: x.value,
      })),
    })),
    troubleshooting: g.troubleshooting.map((t) => english(t, dict)),
    env: g.env ?? [],
    docs: g.docs,
  }));
}
