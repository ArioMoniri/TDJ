# Connectors

T-DJ talks to a handful of music services. Some need nothing; some need a sign-in; YouTube search and the AI features
run on a key. This page is the complete guide: for each service what it gives, who needs it, the exact steps with a
link straight to the right page of the provider, its limits, and what to do when it does not work.

**In the app you do not need this page.** Settings → Connections shows one row per service with its status
(*Connected*, *Needs setup* or *Optional*) and one button. The button opens the same steps as below: a link to the
exact page, each value to paste with a Copy button, one field for the result, and **Test connection**, which makes one
real request and says in plain words what is wrong. The steps here, the steps in the app and what `pnpm tdj connectors`
prints are the same text: all three are rendered from `apps/web/src/lib/connections/guides.ts`
(`pnpm guides:build` rewrites the blocks on this page; a test fails when they drift).

Nothing here ships with the code: **the repository contains no client secret and no API key**. Each service works
with one of these:

1. **One tap**, when the build you use carries a public Client ID for that service (Spotify, Dropbox, and Google Drive
   in the apps). The sign-in runs on your device with PKCE: no client secret exists, and no server is in the path.
2. **Your own credentials**, where the provider allows a public client. You follow the guided setup once; the result
   stays on your device (the Keychain in the Mac, iPhone and iPad apps, this browser's storage on the web), goes only
   to that provider, and is never stored on or logged by a TDJ server.
3. **The server's credentials**, when the person who runs a T-DJ server set them (see
   [SELF_DEPLOY.md](SELF_DEPLOY.md#connectors-for-your-own-deployment)).
4. **Nothing**: Deezer, MusicBrainz and LRCLIB work for everyone.

`<bundle id>` below is the bundle ID of the apps you use, and `https://your-app.example` the address of the web app
you use. In the app both are filled in for you.

- [Every connector at a glance](#every-connector-at-a-glance)
- [Spotify](#spotify)
- [YouTube Data API v3](#youtube-data-api-v3)
- [Google Drive (OAuth)](#google-drive-oauth)
- [Dropbox](#dropbox)
- [AI provider keys](#ai-provider-keys)
- [Sync code](#sync-code)
- [Apple Music (MusicKit)](#apple-music-musickit)
- [Deezer, MusicBrainz, LRCLIB](#deezer-musicbrainz-lrclib)
- [Pipedream Connect (optional)](#pipedream-connect-optional)
- [For whoever builds the apps](#for-whoever-builds-the-apps)
- [For self-hosters: environment variables](#for-self-hosters-environment-variables)
- [For organisations](#for-organisations)

## Every connector at a glance

| Connector | What T-DJ uses it for | How a DJ connects | Limits and costs | Without a server |
|---|---|---|---|---|
| **Spotify** | Playlists of a night, full tracks in Listen and the live view, ISRC matching | One tap (the build's Spotify app), or your own Client ID | Free. Development Mode: **5 users** per app, each listed by e-mail; the app's owner needs Premium | **Yes**: PKCE, no secret, web and apps |
| **YouTube** | "Find a video" (Now playing → Video); YouTube playlists of a night, their sync, and Import from YouTube | Search: your own API key (the apps never use a server's). Playlists and import: the apps sign in with your own Google client (the Google Drive one, which also asks for YouTube); the web uses its server's Google sign-in | Free. **10,000 units a day per Google Cloud project**; one search costs **100** | **Yes** in the apps: your key and your Google client |
| **Google Drive** | Export files (Rekordbox, Traktor, M3U8, CSV…) into a `TDJ` folder; in the apps the same sign-in carries YouTube | Apps: your own iOS client (guided in Settings; a build's built-in client is optional, never required). Web: the server's Google client | Free. In Testing: 100 test users, sign-ins last 7 days | **Apps only** (Google's web clients need a secret) |
| **Dropbox** | Export files into `/Apps/<app name>/<set name>/` | One tap (the build's Dropbox app; the apps then ask for a code), or your own app key | Free. 500 linked users in development; a production review at 50 | **Yes**: PKCE, no secret, web and apps |
| **AI provider** | The assistant, reviews of a night, rule proposals | Your own key (Anthropic, OpenAI, Google, OpenRouter…) | Paid by use, to the provider | **Yes**: your key |
| **Sync** | The same nights and settings on every device | A sync code made on one device, entered on the next | Free | **Yes**: iCloud (App Store builds) or a **sync folder** you pick in iCloud Drive, Dropbox or Syncthing (Mac); a sync server is optional ([SYNC.md](SYNC.md)) |
| **Apple Music** | Not in T-DJ yet (planned: playlists) | — | Apple Developer Program, $99 a year | No |
| **Deezer**, **MusicBrainz**, **LRCLIB** | Previews and song details; recording dates; synced lyrics | Nothing | Public and free | Not needed |
| **Pipedream Connect** (optional, server) | One-tap sign-ins through Pipedream's own OAuth apps | The server's Pipedream project (web only: the apps never offer it, even linked to a server) | Free in development (10 test users); production from $99 a month | No: it needs a server's secret |

---

## Spotify

Every T-DJ (the Mac app, the iPhone and iPad app, the web and a self-hosted server) signs in to Spotify with
Authorization Code + PKCE: a public client, so **no client secret is ever needed or asked for** on a device.

### Sign in

<!-- guide:spotify -->
**What it gives:** Playlists of your nights in your Spotify, and full tracks when you listen to a tanda and in the Booth.

**Who needs it:** Every DJ who plays or exports with Spotify.

**Limits:** Spotify lets a small app sign in 5 listed people. If Spotify refuses you, use your own Spotify app (More options). Full tracks need Spotify Premium.

1. Press Log in with Spotify. Spotify's own page opens.
2. Press Agree there. T-DJ comes back signed in.

If it does not work:

- Spotify says you are not registered: the Spotify app that signs you in admits 5 listed people. Open More options and use your own Spotify app: free, about five minutes.
- Songs play for 30 seconds only: full tracks need Spotify Premium.
<!-- /guide:spotify -->

### Use my own Spotify app

Since February 2026 a Spotify app in Development Mode admits **5 listed users**. Past those 5, a DJ signs in with a
free Spotify app of their own; it takes about five minutes. When Spotify refuses an account ("User not registered in
the Developer Dashboard", `invalid_client`, a 403 from `/v1/me`), Settings says so and opens this guide. Your Client
ID is kept on this device only: the Keychain in the apps (`spotify.client_id`), this browser's storage on the web.

<!-- guide:spotify_own -->
**What it gives:** The same Spotify sign-in, through a free Spotify app that is yours.

**Who needs it:** A DJ whom Spotify refuses with the built-in sign-in, or anyone on a server without Spotify set up.

**Limits:** Free. Your app signs in you and up to 4 more people you list. You need Spotify Premium to own the app. No client secret is ever needed: never paste one.

1. Press Create app. Any name and description will do.
   - [Open the Spotify dashboard](https://developer.spotify.com/dashboard)
2. In the form, paste the values below exactly, tick Web API and Web Playback SDK, accept the terms and save.
   - Redirect URI (the apps): `tdj://spotify-callback`
   - Redirect URI (the web app): `https://your-app.example/callback`
   - Bundle ID (under iOS) (the apps): `<bundle id>`
3. Open your app's Settings → User Management and add your name and the e-mail of your Spotify account.
4. Copy the Client ID from Basic Information and paste it here.
5. Log in with Spotify.

If it does not work:

- “Invalid redirect URI”: the address in the dashboard differs from the one above by a character. Copy it again.
- Spotify says you are not registered: add your own account under User Management (step 3).
- A new app can take a few minutes before Spotify accepts it.
<!-- /guide:spotify_own -->

### A self-hosted server's own login

The secret stays on the server ([environment variables](#for-self-hosters-environment-variables)), never in an app.

<!-- guide:server_spotify -->
**What it gives:** “Log in with Spotify” for every DJ of your server: playlists, full tracks in Listen, ISRC matching.

**Who needs it:** A self-deployer who wants DJs to sign in without creating a Spotify app each.

**Limits:** Personal tier (formerly Development Mode): the owner plus 5 listed users per Spotify app, and the owner needs Premium. Business tier (formerly extended quota, 2026-12): a registered business with KYB verification; the 250,000-user threshold is gone.

1. Create app (any name and description). APIs used: Web API and Web Playback SDK.
   - [Open the Spotify dashboard](https://developer.spotify.com/dashboard)
2. Redirect URIs: add each of these exactly, then save.
   - Redirect URI (the server's login): `https://your-app.example/api/spotify/callback`
   - Redirect URI (your own Client ID in the browser): `https://your-app.example/callback`
   - Redirect URI (the Mac, iPhone and iPad apps): `tdj://spotify-callback`
3. User Management: add the name and Spotify e-mail of each DJ who logs in (5 at most in Development Mode).
4. Basic Information: copy the Client ID, then View client secret and copy it.
5. Give both to the server (`pnpm tdj connectors --only spotify`, or /admin), then press Test at /admin.

If it does not work:

- “INVALID_CLIENT: Invalid redirect URI”: the address in the dashboard differs from your server's by a character (http/https, a trailing slash, www).
- A DJ sees “not registered in the Developer Dashboard”: add them under User Management, or they use their own Spotify app in Settings → Connections.
- A local run: use http://127.0.0.1:3000, never localhost (Spotify rejects it).
<!-- /guide:server_spotify -->

### How the apps' sign-in works

1. The page makes the PKCE verifier, challenge and state (`apps/web/src/lib/app/pkce.ts`) and hands the verifier
   and state to the native side (`spotify_begin`) before it opens the system browser.
2. Spotify redirects to `tdj://spotify-callback?code=…&state=…`. The deep-link plugin delivers it once
   (`links.rs` `Recent`); the native side checks the state (a mismatch is refused), exchanges the code at
   `accounts.spotify.com/api/token`, keeps the refresh token in the Keychain and the access token in memory
   (`apps/desktop/src-tauri/src/spotify.rs`, `commands.rs`).
3. The window opens `next?connected=spotify` (or `?error=spotify_denied|spotify_not_listed|spotify_state|…`); the
   page reads the session back from the native side (`syncAppSpotify`, also on every launch) and Settings shows
   "Logged in as …". A token the Keychain no longer backs is dropped, so nothing shows "connected" without one.
4. A sign-in begun before the app restarted is finished by the page's `/callback` with what it kept.

Release builds must carry the built-in Client ID: `release-apps.yml` passes the repository variable
`TDJ_SPOTIFY_CLIENT_ID`, and `scripts/release/mac-build.sh` stops when it is missing (`TDJ_ALLOW_NO_SPOTIFY=1` builds
without it) and checks that the bundle and the DMG's binary carry it.

### Development Mode and extended quota

- **Development Mode** (every new app): 5 users, listed by hand; the owner needs Premium. Refresh tokens last six
  months, then each DJ logs in again.
- **Extended quota mode** is granted only to **organisations** (a registered business, not an individual) with an
  **established service of 250,000+ monthly active users**, available in Spotify's key markets, that complies with the
  Developer Terms and Design Guidelines. It is requested from the dashboard (your app → **Extension request**) and
  reviewed by Spotify; see [Quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes).
- So for a club or a school, the practical path is **each DJ (or each group of 5) uses their own Spotify app** with the
  bring-your-own Client ID above. It is free and takes about five minutes.

---

## YouTube Data API v3

**What it unlocks:** "Find a video" (Now playing → Video: five embeddable candidates), and YouTube playlists of a night
(Export → Send to → YouTube; YouTube Music shows them too).

**Which credential does what:**

| Credential | Search ("Find a video") | Create a playlist |
|---|---|---|
| **Your own API key** (Settings → Connections → YouTube) | Yes, straight from your device to Google | No (an API key cannot write to an account) |
| **The server's key** (`YOUTUBE_API_KEY`) | Yes, for every DJ, without a Google login | No |
| **A Google login** with the YouTube permission | Yes | Yes |

T-DJ tries them in that order. Your own key's errors (quota used up, key refused) are said as they are.

### Get an API key

<!-- guide:youtube_key -->
**What it gives:** “Find a video” for the song playing, straight from this device to YouTube.

**Who needs it:** A DJ who wants videos without a Google sign-in. Free.

**Limits:** YouTube allows about 100 searches a day per key. A key cannot create playlists.

1. Create a Google Cloud project, or pick one you have.
   - [Create a project](https://console.cloud.google.com/projectcreate)
2. Press Enable on YouTube Data API v3.
   - [Open YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
3. Press Create credentials → API key.
   - [Open Credentials](https://console.cloud.google.com/apis/credentials)
4. Edit the key: under API restrictions choose Restrict key → YouTube Data API v3. Under Application restrictions choose Websites with the address below in a browser, or None in the apps.
   - Website (the web app): `https://your-app.example/*`
5. Copy the key and paste it here.

If it does not work:

- A new key can take a few minutes before YouTube accepts it.
- Today's searches are used up: the allowance starts again at midnight Pacific time.
- The key is refused here but works elsewhere: check its Application restrictions (step 4).
<!-- /guide:youtube_key -->

How to restrict the key (Edit API key):

- **API restrictions** → *Restrict key* → **YouTube Data API v3** only. Always do this: it limits what a leaked key
  can do.
- **Application restrictions**: a key for **your browser** on the web → *Websites* → your T-DJ address, e.g.
  `https://your-app.example/*`; a key for **the Mac, iPhone or iPad app** → *None* (the Mac app does not send a
  bundle ID); a key for **a server** → *None* (AWS Lambda has no fixed address).

### A server's key

<!-- guide:server_youtube -->
**What it gives:** “Find a video” for every DJ of your server without a Google sign-in.

**Who needs it:** A self-deployer; a DJ's own key in Settings works without it.

**Limits:** 10,000 units a day per Google Cloud project; one search costs 100 (about 100 searches a day, shared by all DJs).

1. Create a Google Cloud project (or pick one).
   - [Create a project](https://console.cloud.google.com/projectcreate)
2. Enable “YouTube Data API v3”.
   - [Open YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
3. Create credentials → API key.
   - [Open Credentials](https://console.cloud.google.com/apis/credentials)
4. Edit the key: API restrictions → Restrict key → YouTube Data API v3 only. Application restrictions: None (the server calls Google from changing addresses).
5. Give it to the server: `pnpm tdj connectors --only youtube`.

If it does not work:

- “quotaExceeded”: the day's 10,000 units are used; they reset at midnight Pacific time.
- “API key not valid” right after creating it: a new key can take a few minutes.
<!-- /guide:server_youtube -->

### Quota math

Every Google Cloud project gets **10,000 units a day**, reset at midnight Pacific time, shared by every key and every
login of that project. What T-DJ spends ([costs](https://developers.google.com/youtube/v3/determine_quota_cost)):

| Call | Units | Used for |
|---|---|---|
| `search.list` | **100** | one "Find a video", or one track of a playlist export |
| `playlists.insert` | 50 | creating the export playlist |
| `playlistItems.insert` | 50 | each track added |
| `playlistItems.list`, `videos.list` | 1 | reading the playlist back, checking each video plays in your country |

- **Find a video**: 100 units → about **100 searches a day** per project.
- **Exporting a 50-track night**: 50 + 50 × 100 + 50 × 50 ≈ **7,550 units**, so one full export a day per project.
  The Export sheet sends 10 searches per request, stops at the first quota error and lists the tracks it had to leave
  out.
- Your own key has its own project, so its 10,000 units are yours alone. More: see
  [For organisations](#for-organisations).

---

## Google Drive (OAuth)

T-DJ asks for **`drive.file`** only: it sees the files it created and nothing else in your Drive, which keeps it out
of Google's restricted-scope review.

**What Google allows, and what T-DJ therefore does** (Google's OAuth documentation for
[native apps](https://developers.google.com/identity/protocols/oauth2/native-app) and
[web servers](https://developers.google.com/identity/protocols/oauth2/web-server), read 5 December 2026):

- A client of type **iOS** has no client secret; the app signs in with PKCE and comes back through the bundle ID as
  a URL scheme, `<bundle id>:/oauth2redirect`. This is what the Mac, iPhone and iPad apps use, with the Client ID the
  build carries (one tap) or your own.
- A client of type **Web application** is refused at the token exchange without its client secret, PKCE or not. A
  browser cannot keep a secret, so **the web app never signs in to Google by itself**: it uses the server's Google
  client, and says so when the server has none.

### Sign in (the apps)

<!-- guide:google_drive -->
**What it gives:** Export files saved into a T-DJ folder of your Google Drive.

**Who needs it:** Optional: a DJ who keeps export files in Google Drive.

**Limits:** T-DJ sees only the files it creates, never the rest of your Drive.

1. Press Sign in with Google. Google's own page opens.
2. Choose your account and press Continue. T-DJ comes back connected.

If it does not work:

- Google says access is blocked: this sign-in is still in testing and does not list you. Use your own Google client (More options), or ask the site owner to add your e-mail.
- Google asks again every week: that is Google's rule while a sign-in is in testing.
<!-- /guide:google_drive -->

### Use my own Google client (the apps)

<!-- guide:google_drive_own -->
**What it gives:** Drive export, YouTube playlists of your nights and YouTube import, through a free Google client that is yours.

**Who needs it:** Any DJ in the Mac, iPhone or iPad app. Nothing of T-DJ's author is needed.

**Limits:** Free. While your consent screen is in testing, Google asks you to sign in again every 7 days. No client secret exists for this kind of client.

1. Pick or create a project, then press Enable on Google Drive API and on YouTube Data API v3.
   - [Open Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)
   - [Open YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
2. Set up the consent screen: Audience External, publishing status Testing, add your own Google e-mail under Test users, and under Data access add the two scopes below.
   - [Open Audience](https://console.cloud.google.com/auth/audience)
   - Scope: `https://www.googleapis.com/auth/drive.file`
   - YouTube scope: `https://www.googleapis.com/auth/youtube`
3. Press Create credentials → OAuth client ID. Application type: iOS. Paste the bundle ID below.
   - [Open Credentials](https://console.cloud.google.com/apis/credentials)
   - Bundle ID (under iOS): `<bundle id>`
4. Copy the Client ID and paste it here.
5. Sign in with Google.

If it does not work:

- Google says access is blocked: add your own e-mail under Test users (step 2).
- Google opens but T-DJ never comes back: the client's type must be iOS and its bundle ID exactly the one above.
- Uploads fail: check that Google Drive API is enabled for the same project (step 1).
<!-- /guide:google_drive_own -->

### A server's Google client

<!-- guide:server_google -->
**What it gives:** “Connect with Google” for every DJ of your server: export files to Drive (drive.file) and YouTube playlists.

**Who needs it:** A self-deployer. It is the only way to Google Drive in a browser: Google's web clients need a client secret, which only a server can keep.

**Limits:** While the consent screen is in Testing: 100 test users and sign-ins that expire after 7 days. The youtube scope needs Google's verification before publishing.

1. Enable “Google Drive API” (and “YouTube Data API v3” for playlists).
   - [Open Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)
   - [Open YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com)
2. Branding: app name, support e-mail, your domain. Audience: External, and add each DJ under Test users.
   - [Open Branding](https://console.cloud.google.com/auth/branding)
   - [Open Audience](https://console.cloud.google.com/auth/audience)
3. Data access → Add or remove scopes: openid, email, profile and these.
   - [Open Data access](https://console.cloud.google.com/auth/scopes)
   - Scope (Drive, non-sensitive): `https://www.googleapis.com/auth/drive.file`
   - Scope (YouTube playlists, sensitive): `https://www.googleapis.com/auth/youtube`
4. Create credentials → OAuth client ID → Web application → Authorised redirect URIs.
   - [Open Credentials](https://console.cloud.google.com/apis/credentials)
   - Authorised redirect URI: `https://your-app.example/api/google/callback`
5. Copy the Client ID and the Client secret and give both to the server: `pnpm tdj connectors --only google`.

If it does not work:

- “Error 400: redirect_uri_mismatch”: the Authorised redirect URI differs from your server's address by a character.
- “Access blocked: this app has not completed verification”: the DJ's e-mail is not under Test users.
- DJs must sign in again every week: the consent screen is still in Testing; publish it (drive.file alone needs only brand verification).
<!-- /guide:server_google -->

### The consent screen (Google Auth Platform)

1. **[Google Cloud console](https://console.cloud.google.com/)** → your project. Turn on
   **[Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)** (and **YouTube Data API
   v3** for playlists).
2. **[Google Auth Platform → Branding](https://console.cloud.google.com/auth/branding)**: app name (e.g. "T-DJ"), user
   support e-mail, logo (optional; a logo triggers brand verification), **App domain** (your T-DJ address, privacy
   policy and terms links), **Authorised domains** (your domain), developer contact e-mail.
3. **[Audience](https://console.cloud.google.com/auth/audience)**: **External**. While the app is in **Testing**, add
   each person under **Test users** (at most **100**); their sign-ins expire after **7 days**.
4. **[Data access](https://console.cloud.google.com/auth/scopes)** → **Add or remove scopes**: `openid`, `.../auth/userinfo.email`,
   `.../auth/userinfo.profile`, **`.../auth/drive.file`** (non-sensitive), and for playlists **`.../auth/youtube`**
   (sensitive).

### Verification

- **Testing** works at once for up to 100 test users, with weekly sign-ins.
- **In production**, `drive.file` alone needs only **brand verification** (your domain verified in
  [Search Console](https://search.google.com/search-console), a privacy policy on that domain, the app name and logo
  matching). It usually takes a few days.
- The **`youtube`** scope is **sensitive**: publishing needs **sensitive-scope verification**, with a short demo video
  of the consent flow and of how T-DJ uses the scope, and a written justification. Plan for one to several weeks.
  Start it from the **[Verification centre](https://console.cloud.google.com/auth/verification)**.
- T-DJ never asks for restricted scopes (full Drive access), so the paid security assessment (CASA) does not apply.

---

## Dropbox

**What Dropbox allows, and what T-DJ therefore does** (Dropbox's
[OAuth documentation](https://docs.dropboxapi.com/dropbox-api/docs/oauth), read 5 December 2026): PKCE without a client secret is supported for public clients, with refresh tokens
(`token_access_type=offline`). A redirect URI must be **https** (or `http://localhost`); a custom scheme such as
`tdj://` is not documented. So:

- **the web app** comes back to `https://your-app.example/connections/callback` and you are connected in one tap;
- **the Mac, iPhone and iPad apps** use Dropbox's documented flow without a redirect: Dropbox shows a code after you
  allow access, and you paste it once. The refresh token goes to the Keychain.

### Sign in

<!-- guide:dropbox -->
**What it gives:** Export files (Rekordbox, Traktor, M3U8…) saved into a T-DJ folder of your Dropbox.

**Who needs it:** Optional: a DJ who moves export files between devices with Dropbox.

**Limits:** T-DJ sees only its own folder, never the rest of your Dropbox.

1. Press Connect Dropbox. Dropbox's own page opens.
2. *the web app:* Press Allow there. T-DJ comes back connected.
3. *the apps:* Press Allow there. Dropbox shows a code: copy it, come back and paste it here.

If it does not work:

- The code is refused: it works once and for a few minutes. Press Connect Dropbox again.
- Files are in Apps → the T-DJ folder of your Dropbox.
<!-- /guide:dropbox -->

### Use my own Dropbox app

<!-- guide:dropbox_own -->
**What it gives:** The same Dropbox export, through a free Dropbox app that is yours.

**Who needs it:** A DJ on a build or server without Dropbox set up.

**Limits:** Free. Only the App key is needed, never the App secret.

1. Press Create app: Scoped access, App folder, any name.
   - [Open the Dropbox App Console](https://www.dropbox.com/developers/apps)
2. Open the Permissions tab, tick these two and press Submit.
   - Permission: `files.content.write`
   - Permission: `sharing.write`
3. Open the Settings tab. Under OAuth 2, set Allow public clients (Implicit Grant & PKCE) to Allow, and add any address shown below under Redirect URIs.
   - Redirect URI (the web app): `https://your-app.example/connections/callback`
4. Copy the App key from the Settings tab and paste it here.
5. *the web app:* Connect Dropbox.
6. *the apps:* Connect Dropbox, then paste the code Dropbox shows.

If it does not work:

- “Invalid redirect URI”: the address in step 3 must be added exactly as shown.
- Dropbox refuses the sign-in: check that public clients are allowed (step 3).
- Uploads fail after connecting: tick the two permissions, press Submit, then connect again.
<!-- /guide:dropbox_own -->

### A server's Dropbox app

<!-- guide:server_dropbox -->
**What it gives:** “Connect Dropbox” for every DJ of your server: export files land in /Apps/<your app>/<set name>/ with a shared link.

**Who needs it:** A self-deployer who wants the sign-in kept by the server. Without it, the build's Dropbox Client ID or a DJ's own app key signs in from the device (PKCE, no secret).

**Limits:** Development status: 500 linked users; Dropbox asks for a production review once 50 have linked.

1. Create app → Scoped access → App folder → a name (files land in /Apps/<name>/).
   - [Open the Dropbox App Console](https://www.dropbox.com/developers/apps)
2. Permissions tab: tick these (account_info.read is on by default) and press Submit.
   - Permission: `files.content.write`
   - Permission: `sharing.write`
3. Settings tab → OAuth 2 → Redirect URIs: add these. For sign-ins from the device also set “Allow public clients (Implicit Grant & PKCE)” to Allow.
   - Redirect URI (the server's login): `https://your-app.example/api/dropbox/callback`
   - Redirect URI (sign-in from the browser, PKCE): `https://your-app.example/connections/callback`
4. Copy the App key and the App secret and give both to the server: `pnpm tdj connectors --only dropbox`.

If it does not work:

- “Invalid redirect_uri”: it must be registered exactly; Dropbox accepts https addresses and http://localhost only.
- Files do not appear: with App folder access they are under /Apps/<your app name>/ in the DJ's Dropbox.
<!-- /guide:server_dropbox -->

**Development** status serves up to **500** linked users; once **50** have linked it, Dropbox asks you to **Apply for
production** (a short form, usually a few days).

---

## AI provider keys

The assistant, the review of a night and rule proposals run on a model of a provider you choose, with your own key.
The key stays on your device (the Keychain in the apps) and is sent with each request to that provider only; a TDJ
server that relays the request never stores or logs it. A server's owner can also share one key with every DJ at
`/admin`; Settings then says the server's key is in use.

<!-- guide:ai_key -->
**What it gives:** Reviews, ideas and answers about your night from the model you choose.

**Who needs it:** Optional. T-DJ composes without it; a key adds the assistant.

**Limits:** You pay the provider for what you use, usually a few cents a night.

1. Choose a provider and open its keys page.
   - [Open Anthropic's keys](https://console.anthropic.com/settings/keys)
   - [Open OpenAI's keys](https://platform.openai.com/api-keys)
   - [Open Gemini's keys](https://aistudio.google.com/apikey)
   - [Open OpenRouter's keys](https://openrouter.ai/settings/keys)
2. Create a key there and copy it at once: it is shown only once.
3. Paste the key here.

If it does not work:

- The key is refused: copy it again, all of it, and check you chose its provider in step 1.
- The provider says there is no credit: a new account often needs a payment method first.
- A key made for an organisation also needs its organisation ID (More options).
<!-- /guide:ai_key -->

Where each provider issues keys: [Anthropic](https://console.anthropic.com/settings/keys) ·
[OpenAI](https://platform.openai.com/api-keys) · [Google AI Studio](https://aistudio.google.com/apikey) ·
[OpenRouter](https://openrouter.ai/settings/keys).

---

## Sync code

No account: a sync code made on one device is the only thing that links your devices. Everything is encrypted on the
device before it leaves; how it works and how to run a sync server of your own: [SYNC.md](SYNC.md).

<!-- guide:sync -->
**What it gives:** Your nights, History and settings the same on your phone, tablet, Mac and the web.

**Who needs it:** Optional: a DJ with more than one device.

**Limits:** No account and no password: a sync code is the only key, and everything is encrypted with it. Keep the code private.

1. On your first device, open Sync, turn it on and choose Link another device. It shows a QR code, a link and the sync code.
2. On this device, scan the QR code with the camera or open the link: T-DJ shows the library and asks before it joins.
3. Or paste the code here to join. This device's nights are kept and added to the library.

If it does not work:

- The code is refused: check the last group; a typo is caught by its two check characters.
- Nothing arrives: both devices must use the same sync server (Settings → Library & Data → Sync → Sync server).
<!-- /guide:sync -->

---

## Apple Music (MusicKit)

**Not in T-DJ yet.** It is planned (playlists with ISRC matching; see `docs/research/connectors.md`), and these are the
owner-only steps to prepare, because Apple Music is not OAuth: every request carries a **developer token** that the
owner signs with a private key, plus each listener's **Music User Token** from MusicKit. There is no
bring-your-own: the developer token is the owner's, and a listener needs an Apple Music subscription.

1. **Apple Developer Program** membership ($99 a year), signed in at
   **[developer.apple.com/account](https://developer.apple.com/account)**. Note the **Team ID** (Membership details).
2. **Media ID** (for MusicKit on the web and the server):
   **[Identifiers](https://developer.apple.com/account/resources/identifiers/list/mediaId)** → **+** → **Media IDs** →
   description and a reverse-domain identifier (e.g. `media.com.example.tdj`) → tick **MusicKit** → Register.
3. **Private key**: **[Keys](https://developer.apple.com/account/resources/authkeys/list)** → **+** → name it, tick
   **Media Services (MusicKit, ShazamKit, Apple Music Feed)** → **Configure** → choose the Media ID → Save → Continue
   → Register → **Download** the `.p8` file (**once only**) and note the **Key ID**.
4. **The apps** (MusicKit on device): in **Identifiers → App IDs** → the app's bundle ID (`<bundle id>` for
   T-DJ's) → **App Services** → tick **MusicKit**.
5. **Developer token**: a JWT signed **ES256** with the `.p8` key, header `{ "alg": "ES256", "kid": "<Key ID>" }`,
   claims `{ "iss": "<Team ID>", "iat": <now>, "exp": <at most 6 months later> }` and, for the web, an
   `"origin": ["https://your-app.example"]` claim so it only works from your site. The server signs it; the key
   never leaves the server.
6. Keep them as `APPLE_TEAM_ID`, `APPLE_MUSIC_KEY_ID` and `APPLE_MUSIC_PRIVATE_KEY` (the PEM text) in Parameter Store
   or GitHub secrets, ready for when the connector ships. T-DJ does not read them yet.

---

## Deezer, MusicBrainz, LRCLIB

Keyless and free; nothing to set up. Deezer gives 30-second previews and song details (public API, about 50 requests
per 5 seconds), MusicBrainz gives recording dates, singers and labels (about 1 request a second; T-DJ sends a
descriptive User-Agent as MusicBrainz asks), and LRCLIB gives synced lyrics. If one of them is down, Settings →
Connections still lists them as *Connected*; **Test connection** asks each one, and each feature that uses it says what it could not reach.

---

## Pipedream Connect (optional)

**Optional, and never needed.** Spotify, Dropbox and Google Drive connect from the device itself as described above.
[Pipedream Connect](https://pipedream.com/docs/connect) is a managed-OAuth layer a server's owner may add: a DJ taps
**Connect (one tap)**, signs in at the provider with Pipedream's own OAuth app, and no developer app is created by
anyone. It costs money past ten test users and puts a third party in the path; read the trade-offs first. It is off
unless the server has `PIPEDREAM_PROJECT_ID`, `PIPEDREAM_CLIENT_ID` and `PIPEDREAM_CLIENT_SECRET` in its environment.

### Set it up (the server's owner)

<!-- guide:pipedream -->
**What it gives:** “Connect (one tap)” for Spotify, YouTube, Dropbox and Google Drive through Pipedream's own OAuth apps: no developer app per DJ.

**Who needs it:** Optional. A self-deployer with many DJs who accepts a third party in the path and its price.

**Limits:** Free plan: development only (10 test users). Production: the Startup plan, 100 users included, then a fee per user. Spotify through Pipedream cannot play full tracks in Listen.

1. Create a project; its ID starts with proj_.
   - [Open Pipedream projects](https://pipedream.com/projects)
2. Workspace settings → API → New OAuth client: copy the Client ID and the Client secret.
3. The project's Connect → Configuration: add your app's address under Allowed origins.
   - Allowed origin: `https://your-app.example`
4. Give the three values to the server's environment: `pnpm tdj connectors --only pipedream --target github`, then deploy again.
5. Keep PIPEDREAM_ENVIRONMENT at development until your plan allows production users.
   - [Read the Connect docs](https://pipedream.com/docs/connect)

If it does not work:

- No one-tap button in Settings: the three PIPEDREAM_* values must be in the server's environment (not Parameter Store); check with `pnpm tdj connectors --check`.
- A DJ cannot connect on the free plan: in development each DJ must be signed in to pipedream.com while connecting.
<!-- /guide:pipedream -->

Check: `pnpm tdj connectors --check` says "the app has it on", and `GET <url>/api/connect/accounts` answers
`enabled: true`. A local run: `pnpm tdj connectors --only pipedream --target local` (`apps/web/.env.local`).

### How it works in T-DJ

1. **Token** (`POST /api/connect/token`): the server signs in to Pipedream with the project's OAuth client
   (client-credentials, server side only) and mints a **short-lived Connect token** for one *external user*. That
   id is the anonymous `tdj_uid` cookie id (16 random characters, `lib/server/db.ts`): **never an e-mail, never an
   account**. Once sync lands it can be the sync id instead.
2. **Connect**: the page opens Pipedream's hosted **Connect Link** (a new tab on the web, the system browser in the
   apps). The DJ signs in at the provider itself, with **Pipedream's own verified OAuth app** for that provider.
   The provider's tokens are stored by Pipedream; T-DJ never sees them.
3. **Calls** (`POST /api/connect/proxy`, and `/api/connect/export` for whole playlists and files): the server sends
   the request through Pipedream's REST proxy
   (`/v1/connect/{project}/proxy/{base64url(url)}?external_user_id=…&account_id=…`); Pipedream inserts the DJ's
   credentials and forwards it. The proxy route only reaches **that app's own API** (`api.spotify.com/v1`,
   `www.googleapis.com/youtube/v3`, `api|content.dropboxapi.com/2`, `www.googleapis.com/(upload/)drive/v3`), at most 60
   calls a minute per DJ, and answers with the provider's own status and body.
4. **The apps** use it through a linked TDJ server (`/api/connect/*` is forwarded to it). Without a linked server, or
   with a server without Pipedream, they fall back to the built-in Spotify app (5 users) or the DJ's own credentials
   ([at a glance](#every-connector-at-a-glance)).

Code: `apps/web/src/lib/server/connect.ts`, `apps/web/src/app/api/connect/*`, `apps/web/src/lib/connections/managed.ts`;
tests on a mocked Pipedream in `apps/web/src/lib/server/connectProxy.test.ts`.

### What it costs (Pipedream pricing, checked November 2026)

| Plan | Price | Connect end users | Credits |
|---|---|---|---|
| **Free** | $0 | **development only**: at most 10 external users, each must be signed in to pipedream.com while connecting | development only |
| **Startup** | **$99 a month** billed yearly, $150 monthly | production; **100 external users included, then $2 per user a month** | 10,000 a month, then $0.012 each; a proxy request uses 1 credit per 30 s of compute |
| **Business** | on request | custom | custom |

For a club of 30 DJs that is the Startup plan's $99–150 a month; for 500 DJs, about $900 a month more. Listing
accounts and minting tokens cost no credits. Compare: the bring-your-own paths and the built-in Spotify app are free.

### Which apps, with whose OAuth client

- Pipedream's **official OAuth clients** are the default for OAuth apps in Connect and work for the two things T-DJ
  uses: the hosted connect flow and **proxying API requests**. They do not allow *reading the user's credentials* or
  running workflows with them; those need your own OAuth client in Pipedream
  ([OAuth clients](https://pipedream.com/docs/connect/managed-auth/oauth-clients)).
- **Spotify**: listed with a managed client and the proxy; the scopes are the ones Pipedream's client requests
  (including `playlist-modify-private`, `playlist-modify-public`, `user-read-email`)
  ([Spotify on Pipedream](https://pipedream.com/apps/spotify)).
- **YouTube Data API**, **Google Drive**, **Dropbox**: available in Connect with the proxy (T-DJ already used them through
  `/api/connect/export`). Which scopes Pipedream's Google clients carry, and whether they are verified for the
  sensitive `youtube` scope, is Pipedream's to state; check each app's page before relying on it.

### Trade-offs

- **Shared quotas.** Every call through Pipedream's Spotify app counts against **that app's** Spotify rate limit,
  shared with every Pipedream customer; the same holds for the YouTube project's **10,000 units a day**, which is
  very little when shared. Pipedream does not publish these quotas. A busy night can hit 429s that T-DJ cannot
  raise. For YouTube, the DJ's own API key or the server's `YOUTUBE_API_KEY` remains the reliable search path.
- **Spotify's 5-user rule** binds Pipedream's Spotify app as much as any other: if Pipedream's app is not in extended
  quota mode, a DJ not on its list is refused. Pipedream does not say; test with an unlisted account before
  promising one-tap Spotify to a club.
- **No tokens in the browser.** Because the official client never hands out the user's token, Spotify through
  Pipedream can make playlists and read data, but **cannot play full tracks in Listen** (the Web Playback SDK needs
  the token in the page). Full playback still uses a Spotify login (the server's app, the built-in app or your own
  Client ID). Settings says so.
- **Latency and a third party in the path.** Each call adds a hop through `api.pipedream.com` (a 30 s limit), and the
  DJs' provider tokens are held by Pipedream. Their accounts are tied to an anonymous id, never
  an e-mail, so Pipedream learns no identity from T-DJ.
- **Branding.** The provider's consent screen shows Pipedream's app, not T-DJ.
- **Lock-in is small.** Turning it off (removing the three variables) brings back the direct logins and
  bring-your-own paths unchanged; Pipedream's own client can later be replaced by an OAuth client of yours in
  Pipedream without touching T-DJ.

**Recommendation.** Use it where the owner wants one-tap Dropbox and Drive exports for many DJs and can pay for the
Startup plan; keep the built-in Spotify app plus bring-your-own Client ID for Spotify playback, and an API key for
YouTube search.

Sources: [Connect overview](https://pipedream.com/docs/connect),
[OAuth clients](https://pipedream.com/docs/connect/managed-auth/oauth-clients),
[API proxy](https://pipedream.com/docs/connect/api-proxy),
[Environments](https://pipedream.com/docs/connect/managed-auth/environments),
[Pricing](https://pipedream.com/pricing), [Spotify on Pipedream](https://pipedream.com/apps/spotify),
[Spotify quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes),
[Spotify's February 2026 update](https://developer.spotify.com/blog/2026-02-06-update-on-developer-access-and-platform-security)
(all read 22 November 2026).

---

## For whoever builds the apps

The one-tap buttons need a public Client ID in the build. These are **identifiers, not secrets**: each is visible in
every sign-in link. They are never committed; a build reads them from repository variables
(`.github/workflows/release-apps.yml`, `deploy-aws.yml`) or its environment (`scripts/release/version.mjs`), and
ignores a malformed one. A build without one shows the guided setup of the DJ's own app instead of a button that
cannot work.

<!-- guide:app_builds -->
**What it gives:** One-tap “Log in with Spotify”, “Connect Dropbox” and “Sign in with Google” from the device itself: PKCE, no client secret, no server.

**Who needs it:** Whoever builds the Mac, iPhone and iPad apps (repository variables), and a self-deployer who wants one-tap Dropbox in the browser (build-time environment).

**Limits:** Public identifiers only. Without one, Settings shows the guided setup for the DJ's own app instead of a sign-in button.

1. Spotify: create an app with the apps' redirect URI and bundle ID (iOS), and add each DJ under User Management.
   - [Open the Spotify dashboard](https://developer.spotify.com/dashboard)
   - Redirect URI: `tdj://spotify-callback`
   - iOS bundle ID: `<bundle id>`
2. Dropbox: create a Scoped, App folder app with files.content.write and sharing.write; under OAuth 2 allow public clients (PKCE) and add the web redirect URI. The apps need no redirect: Dropbox shows a code the DJ pastes.
   - [Open the Dropbox App Console](https://www.dropbox.com/developers/apps)
   - Redirect URI (web): `https://your-app.example/connections/callback`
3. Google (apps only): enable the Drive API, add the drive.file scope, then create an OAuth client ID of type iOS with the apps' bundle ID. No secret is issued.
   - [Open Credentials](https://console.cloud.google.com/apis/credentials)
   - Bundle ID: `<bundle id>`
   - Scope: `https://www.googleapis.com/auth/drive.file`
4. Set the three public IDs as repository variables (Settings → Secrets and variables → Actions → Variables), or in the build's environment, then build again.

If it does not work:

- A row still says “Needs setup” after setting a variable: the IDs are read at build time; build (or deploy) again.
- Google sign-in opens but never comes back: the iOS client's bundle ID must be the build's own (TDJ_APP_BUNDLE_ID).
<!-- /guide:app_builds -->

| Repository variable | Becomes in the page | Used by |
|---|---|---|
| `TDJ_SPOTIFY_CLIENT_ID` | `NEXT_PUBLIC_TDJ_SPOTIFY_CLIENT_ID` | the apps |
| `TDJ_DROPBOX_CLIENT_ID` | `NEXT_PUBLIC_TDJ_DROPBOX_CLIENT_ID` | the apps and the web app |
| `TDJ_GOOGLE_CLIENT_ID` | `NEXT_PUBLIC_TDJ_GOOGLE_CLIENT_ID` | the apps |
| `TDJ_APP_BUNDLE_ID` | `NEXT_PUBLIC_TDJ_BUNDLE_ID` | the bundle ID the guides show to copy |

```bash
gh variable set TDJ_DROPBOX_CLIENT_ID --body <app key>
gh variable set TDJ_GOOGLE_CLIENT_ID --body <client id>.apps.googleusercontent.com
```

A DJ's own Client ID (Settings → Connections → the service → More options) always wins over the build's.

---

## For self-hosters: environment variables

A self-hosted server reads every connector credential from the **environment first, then AWS Parameter Store**
(`/tdj/<stage>/<KEY>`, SecureString), so a value set either way works, and the environment wins
(`apps/web/src/lib/server/config.ts`). `sst.config.ts` forwards these names to the server function when they are set;
none of them reaches the browser. The short version for a new deployment, with the redirect addresses for your own domain, is in [SELF_DEPLOY.md](SELF_DEPLOY.md#connectors-for-your-own-deployment).

| Variable | Connector | Secret? | Also settable at `/admin` |
|---|---|---|---|
| `SPOTIFY_CLIENT_ID` | Spotify (server login) | no (public) | yes |
| `SPOTIFY_CLIENT_SECRET` | Spotify | **yes** | yes |
| `GOOGLE_CLIENT_ID` | Google Drive + YouTube playlists | no (public) | yes |
| `GOOGLE_CLIENT_SECRET` | Google | **yes** | yes |
| `DROPBOX_APP_KEY` | Dropbox | no (public) | yes |
| `DROPBOX_APP_SECRET` | Dropbox | **yes** | yes |
| `YOUTUBE_API_KEY` | YouTube search without a login | **yes** (keep it private) | no: use one of the ways below |
| `NEXT_PUBLIC_APP_URL` | the public address used in redirect URIs | no | yes ("Public URL") |
| `TDJ_SPOTIFY_CLIENT_ID` (repository *variable*) | the Client ID built into the Mac / iPad apps | no | no |
| `TDJ_DROPBOX_CLIENT_ID` (repository *variable*) | one-tap Dropbox from the device (apps and web), [above](#for-whoever-builds-the-apps) | no (public) | no: read at build time |
| `TDJ_GOOGLE_CLIENT_ID` (repository *variable*) | one-tap Google Drive in the apps | no (public) | no: read at build time |
| `PIPEDREAM_PROJECT_ID`, `PIPEDREAM_CLIENT_ID` | Pipedream Connect (one tap) | no | no: **environment only** (GitHub secrets, the shell, `apps/web/.env.local`) |
| `PIPEDREAM_CLIENT_SECRET` | Pipedream Connect | **yes** | no: environment only |
| `PIPEDREAM_ENVIRONMENT` (repository *variable*) | `development` (default) or `production` | no | no |

### Where to set them

- **The `tdj` CLI** (any route): `pnpm tdj connectors` walks through each service: what it unlocks, its limits, the
  console to open, the exact redirect URIs and scopes for your app's address, then asks for the keys (the public ID
  visibly, the secret typed hidden). It stores them:
  - `--target aws` (the default for the CLI route): **Parameter Store** `/tdj/<stage>/<KEY>`, through a 0600 file that is
    deleted at once; the app picks them up within a minute, **no redeploy**;
  - `--target github` (the default for the fork route): the fork's **GitHub secrets** through stdin; run *Deploy to AWS*
    again so the function gets them;
  - `--target local`: **`apps/web/.env.local`** for `pnpm dev` (git-ignored, mode 0600; restart `pnpm dev`).

  `--only youtube,dropbox` picks services; values already in the environment (`DROPBOX_APP_KEY=… pnpm tdj connectors
  --yes`) are used without a question. Secrets are never printed or put on a command line.
- **GitHub secrets** by hand: your fork → *Settings → Secrets and variables → Actions → New repository secret*, with
  the names above. `.github/workflows/deploy-aws.yml` forwards them on the next deploy.
- **`/admin`** in your deployed app: Spotify, Google and Dropbox (with the exact redirect URIs to copy and a *Test*
  button). It writes the same Parameter Store entries.
- **Local run**: `apps/web/.env.local` (as `tdj connectors --target local` writes it), or the variables in your
  shell: `GOOGLE_CLIENT_ID=… GOOGLE_CLIENT_SECRET=… pnpm dev`. Open `http://127.0.0.1:3000`, not `localhost`.

### How to verify

- `pnpm tdj connectors --check`: which keys are set at the target (names only, never values) and whether the running
  app reports each service at `/api/admin/public`.
- `curl https://your-app.example/api/admin/public` answers `providers` (`spotify`, `google`, `dropbox`: true when both
  the ID and the secret are set) and `keys.youtube`. No value is ever in it.
- `/admin` → *Test* next to each service proves the saved pair against the provider.
- In the app: **Settings → Connections**: each service reads *Connected* once you are signed in, and **Test connection** proves it against the provider.

---

## For organisations

A company or association account changes what the providers allow. What it helps with, and what to prepare:

### Google: app verification

Verification lifts the 100-test-user cap and the 7-day sign-ins, and removes the "unverified app" screen.

- **Who**: an organisation's Google Workspace or Cloud account is not required, but the **domain must be yours**
  (verified in Search Console) and the support e-mail should be on it.
- **Prepare**: a homepage and a **privacy policy** on your domain that say what T-DJ does with Drive and YouTube data
  (only files it created; playlists it made), terms of service, the app logo and name exactly as shown, the list of
  scopes with one sentence each, and for `youtube` a **demo video** (unlisted YouTube link) of the consent screen and
  the export.
- **Where**: [Verification centre](https://console.cloud.google.com/auth/verification) → *Prepare for verification*.

### Spotify: extended quota

The only way past 5 users per app.

- **Criteria** (Spotify, May 2025): a **legally registered business or organisation** (not an individual), an
  **established, launched service with at least 250,000 monthly active users**, available in Spotify's key markets,
  commercially viable, and compliant with the Developer Terms and the Design Guidelines.
- **Prepare**: company registration, the service's MAU figures, screenshots or a video of every place Spotify content
  and the Spotify logo appear (attribution and "Play on Spotify" links as the guidelines require), the scopes and why
  each is needed, and the privacy policy.
- **Where**: [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) → your app → *Extension
  request*. Until a club reaches that size, keep to **one Spotify app per 5 DJs** with the bring-your-own Client ID.

### YouTube: more quota

- **What**: a higher daily quota than 10,000 units for one Cloud project.
- **Prepare**: an organisation account helps the review (a company name, a website and a privacy policy on your
  domain); T-DJ's use of the API (search and playlist creation on behalf of signed-in users, as above); the expected
  calls per day from the [quota math](#quota-math); and compliance with the YouTube API Services Terms (the player stays
  visible, nothing downloaded).
- **Where**: the **[YouTube API Services audit and quota extension form](https://support.google.com/youtube/contact/yt_api_form)**.
  Google audits the app first; plan for several weeks. Meanwhile, each DJ's own API key has its own 10,000 units.

### Apple

An organisation enrolled in the Apple Developer Program (D-U-N-S number) publishes the apps and owns the MusicKit key
under its own name, not a person's. See [Apple Music](#apple-music-musickit) and [APPLE_SETUP.md](APPLE_SETUP.md).

### Dropbox

At 50 linked users, apply for **production** in the App Console (app name, description, how files are used). A
company name and website make it routine.
