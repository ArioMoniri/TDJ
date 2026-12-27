# Sync: one library on every device

A DJ's nights, History (names, versions, the nights as played, imports), dancer favourites, settings and what
T-DJ learned are the same on their iPhone, iPad, Mac and in the web app. There are **no accounts, no passwords and
no email**: a **sync code** is the only key, and everything is **end-to-end encrypted** with it. Sync works with
iCloud off and in any browser.

Four layers, each enough on its own:

| Layer | Where | Needs |
|---|---|---|
| 1. Sync code | everywhere (web, Mac, iPhone, iPad) | a T-DJ sync server: this web app's own, the build's default, or your own |
| 2. iCloud | the App Store apps (Mac, iPhone, iPad) when iCloud Drive is on | nothing more: Apple devices sync with no server reachable |
| 3. Sync folder | the Mac apps (the DMG included) | a folder you pick that iCloud Drive, Dropbox, Google Drive for desktop or Syncthing copies between your Macs; no server |
| 4. Library file | everywhere | moving one file (encrypted with the code, or plain JSON) |

Settings → **Sync**: turn sync on, **Link another device** (a QR code, a link, or the code to type), join with a
link or a code after a look at the library, the status with what is waiting to be sent, the devices (rename this
one, remove another), the sync server, iCloud (in the apps), Leave sync, Change sync code, and the library file.

In two sentences: your devices share one library, encrypted on the devices with a code only they know. To add a
device, point its camera at the QR code on a device that already has the library, and say yes.

## How it works

### The code

`tango-k7m2-9qxr-…`: 26 random characters of Crockford base32 (130 bits) and 2 check characters, in groups of four
(`apps/web/src/lib/sync/code.ts`). Typing forgives case, spaces, dashes and look-alikes (`i`/`l` → `1`, `o` → `0`),
and the check characters catch a typo or a swap. It is language-neutral (no English words on a Turkish screen). While
it is typed the field puts it in groups, says how many characters are
missing, and names what is wrong (a character no code has, too many characters, one character off); a pasted link
becomes its code (`codeProblem`, `formatTyping`).

### Linking a device (`components/sync/SyncSheets.tsx`)

Settings → Sync → **Link another device** shows one QR code. It holds a link with the code in its **fragment**:

| The other device uses | The QR code and the link | What opens |
|---|---|---|
| the app | `tdj://sync#<code>` | T-DJ, on Settings → Sync (`src-tauri/src/links.rs`) |
| a browser | `https://<this T-DJ site>/settings#sync=<code>` | the web app, on Settings → Sync |

A browser never sends a fragment to a server, the page takes it out of the address as soon as it has read it, and no
request carries the code (`e2e/sync-link.spec.ts` records every request of both devices and checks). The link can be
shared (the system share sheet: AirDrop to your own Mac) or copied; the code to type is behind "Type the code
instead". The link is as secret as the code: send it only to your own devices.

**Joining always asks first.** Whether the code came from a QR code, a link or the keyboard, the device looks at the
library before it joins (`lib/sync/peek.ts`: it only reads) and shows: the library's nights and devices by name,
this device's nights, and how many are already in the library. Then:

- **Join and keep both** (the one primary action): this device's nights are added, the library's come here;
- **Use only the library's nights** (second, asked twice): this device's own nights are not added and leave this
  device; nothing is deleted anywhere else;
- a code that opens nothing ("No library found for this code": the other device has not synced yet, or the two use
  different sync servers) says so, instead of silently starting an empty library as it used to;
- a sync server that does not answer, or a code that was replaced, says so and changes nothing.

A link somebody else sends therefore cannot make a device upload its library: nothing is sent until the DJ has seen
whose library it is.

### Keys (`lib/sync/crypto.ts`, WebCrypto)

HKDF-SHA-256 over the code (salt `tdj-sync-v1`) derives three independent values:

- the **space id** (256 bits): the device sends it to the sync server as its capability; the server stores the
  space under SHA-256 of it, so its own database never holds the id;
- an **AES-256-GCM key**: every record is sealed with a fresh 96-bit IV, the record id as additional data (a server
  that swaps two blobs gets blobs that no longer open) and gzip first for anything over 512 bytes;
- an **HMAC-SHA-256 key**: record names (`night:<id>`, `settings`…) become opaque 128-bit record ids.

The code never leaves the device: not to the server, not to iCloud, not into a log. A wrong code derives another
space and another key, and cannot open anything.

### Records and the merge (`lib/sync/merge.ts`, `engine.ts`, `library.ts`)

The library is a set of records: one per night (`night:<id>`), plus `memory` (learned preferences, dancer
favourites, notes, set log), `settings`, `overrides` (the DJ's database edits) and one per device (`device:<id>`:
its name, platform, last seen). Each top-level key of a record is a field stamped with a **hybrid logical clock**
(wall time, a counter, the device id; a stamp read from another device moves the clock forward, so a write made
after reading another device's write always sorts after it).

- **Merge** keeps, field by field, the write with the greater stamp: commutative, associative and idempotent, so
  every device converges whatever it exchanges, in any order, any number of times. Two devices that change
  different things (a rename here, a played night there) both keep their change.
- **Deletes are tombstones** that keep the night's fields. A record is shown while a field was written after its
  latest delete, so *delete vs rename* resolves the same way everywhere: the later wins, and a night renamed after
  its delete comes back renamed. A night is never dropped from the log.
- A night that only fell off the end of a full History (50 nights) is not a delete.
- **Joining** a space reads it first: the space's settings and memory win over the new device's untouched
  defaults; the new device's own nights are all added.
- **Leaving** takes the device off the other devices' list (when it can reach them); its data stays on it.
- **Never synced**: model keys and agent connections (BYOK, they stay in each device's Keychain or browser), a DJ
  app's music folder, connector URLs, the Discogs token.

A round (after each change, every 30 s while the page is visible, on focus and when the network returns): capture
this device's edits, then for each transport pull and merge what changed there and push every record whose merged
copy the transport does not hold yet, then apply the result to the stores (`lib/sync/local.ts`, through the
History, memory, settings and database stores' own actions). A push that lost a race is harmless: the next round
merges and pushes the union.

### Devices, removing one, changing the code (`lib/sync/handover.ts`)

Settings → Sync → Devices lists every device of the library (its name, app or browser, last synced). This device can
be renamed there. Another device can be **removed**.

One code opens a library, so the only way to shut a device out is a new code. Removing a device (and **Change sync
code**) therefore makes a new code, moves the library to a new space and deletes the old one. The devices that stay
do not have to be linked again:

1. Every device makes an ECDH P-256 key pair once. The private key is a **non-extractable** WebCrypto key kept in
   the device's own IndexedDB; the public key is a field of its device record, which is encrypted like every record.
2. The device that changes the code seals the new code for each device that stays: with the old space's key (so
   only a member of the old space can have written it; the server cannot forge one), then to that device's public
   key with a fresh ephemeral key (ECDH, HKDF-SHA-256, AES-256-GCM), bound to the old space and the device's id.
   The removed device gets none and cannot open another device's.
3. The envelopes go to the sync server with the delete of the old space. A device still on the old code is answered
   `410`, with its own envelope if there is one; it opens it, moves its library (with its unsent changes) to the new
   code and carries on. Settings says so once.
4. The removed device is answered `410` with nothing: "The sync code was changed on another device, and this one
   was not carried over." Its nights stay on it; with the new code it can be linked again.

Limits, said in the app too: a removed device keeps what it already downloaded. Envelopes are kept 60 days (a
device away for longer is linked again by hand). A device on a version without a key, or one that only syncs
through iCloud, is linked again by hand; the app says how many. The code can only be changed while the old space can
be reached, so no device is left on a code nobody retires. Any device that has the code can change it: every device
of a library is trusted, as before.

### The sync server (`apps/web/src/app/api/sync/route.ts`, `lib/server/sync.ts`)

A tiny route on the existing deployment, no cookies, no accounts, any origin (the apps call it from their own):

- `GET /api/sync?since=<version>` → `{ version, more, records: [{ rid, blob }], devices }`
- `PUT /api/sync` `{ records: [{ rid, blob }] }` → `{ version }`
- `DELETE /api/sync` `[{ handover: { <device tag>: <envelope> } }]` → the space is gone (Change sync code, Remove a
  device); devices still on the old code get `410`, each with the envelope left for its own tag, if any. A space
  retired once keeps its envelopes: a later delete cannot swap them. At most 32 envelopes of 600 characters.

The space id travels in `x-tdj-sync-id` (never in the URL, so not in access logs), the device's random tag in
`x-tdj-device`. Storage is the deployment's DynamoDB table (`TDJ_DB_TABLE`, the same table as rooms; items
`sync#<hash>` and `sync#<hash>#r#<rid>`), or the process's memory for `pnpm dev`, `pnpm start` and a container
without a table. Writes claim versions in one conditional update of the space's manifest, then write records only
over older versions; a reader never skips a record still landing.

Limits (`SYNC_LIMITS`): 350 000 characters per record, 25 records and 4 MB per write, 2 500 records and 40 MB per
space, 60 records or 4 MB per read, 120 requests a minute per address and 60 writes a minute per space; anything
that is not a sealed blob is refused. Spaces nobody writes to expire after 400 days.

### iCloud (the App Store apps)

The same sealed records, one file each, in the app's iCloud Documents container
(`<container>/Documents/sync/<hash of the space id>/<rid>.tdjsync`), through the native commands `icloud_status`,
`icloud_list`, `icloud_read`, `icloud_write` and `icloud_remove` (`apps/desktop/src-tauri/src/icloud.rs`). Writes
are atomic (a temporary file renamed); a file still in the cloud is asked for and read on a later round. Apple
devices on one iCloud account sync with no server at all, but still need the code once (iCloud holds only
ciphertext; the key is never put there). With iCloud Drive off, Settings says so and sync codes carry on.

| Build | iCloud |
|---|---|
| Mac App Store | yes (`entitlements/mac-appstore.plist`) |
| iOS: iPhone and iPad | yes (`entitlements/ios.plist`, merged into the Xcode project by `mac-build.sh`) |
| Developer ID DMG | no: a Developer ID app reaches a container only through an embedded profile listing it, which the DMG and its updater do not carry; `icloud_status` answers `unsupported` and the DMG syncs with a code |

### Sync folder (the Mac apps, `src-tauri/src/syncfolder.rs`)

Settings → Sync → **Sync folder → Choose…** opens the folder picker. T-DJ writes the same sealed records as for
iCloud, one file each, to `<your folder>/T-DJ Sync/<space>/<record id>.tdjsync` (`<space>` a hash of the space id,
never the code); choose the same folder on your other Macs and enter the code once. The choice (and a
security-scoped bookmark, so a sandboxed build can open it again) is kept in the app's data folder; **Stop** forgets
it and leaves the files. The folder holds ciphertext only, and nothing goes to T-DJ's author. This is how the
Developer ID DMG, which has no iCloud container, syncs without a server. iPhone and iPad use iCloud.

### The library file (`lib/sync/file.ts`)

Settings → Sync → Library file: **Export encrypted** (AES-GCM with the sync code: safe in a cloud folder or an
email, opens only with the code), **Export as JSON** (readable), **Import** (adds the file's nights, keeping the
newer copy of a night already here; favourites, settings and what T-DJ learned come from the file). Keys and
folders are never in either.

## Privacy

- The server stores **ciphertext only**, under a hash of an id it cannot link to anyone. It never receives the code
  or any key. The developer, the host or anyone who reads the database cannot read a night, a name, a setting or a
  favourite.
- What a server can see: that a space exists, how many records it has and their sizes, when they change, and a
  random tag per device with its last request time (plus the IP address of each request, as any web server).
- Anyone with the code (or a link that holds it) can read and change the library. Share it only with your own
  devices; **Remove this device** and **Change sync code** make a new one, delete the old encrypted copy from the
  server and iCloud, and carry your other devices over.
- The envelopes that carry a new code are ciphertext a server cannot open, each readable by one device only.
- Leaving sync keeps everything on the device and stops syncing there; the other devices go on.
- App Store App Privacy answers: `apps/desktop/fastlane/app_privacy.md`.

## Self-hosting

Every T-DJ deployment is a sync server: deploy it (`docs/SELF_DEPLOY.md`) and its web app syncs with itself.

- **Your apps**: Settings → Sync → Sync server → **Your own** → your deployment's address (`https://…`).
- **Your builds' default**: set `TDJ_SYNC_URL` (an https origin) when building the apps. The release workflow
  reads the repository variable `TDJ_SYNC_URL`; locally, `TDJ_SYNC_URL=https://tdj.example.org pnpm --filter
  @tdj/desktop ui`. It becomes `NEXT_PUBLIC_TDJ_SYNC_URL` (`scripts/release/version.mjs` → `releaseEnv`). Empty
  (the default in the repository): the apps have no default server, and use a linked TDJ server (Settings →
  Connections), a server the DJ enters, iCloud or the file. The owner's URL is never committed
  (`pnpm security:check`).
- Nothing else to configure: the route uses the deployment's DynamoDB table (`sst.config.ts`) already.

## Owner steps (the author's builds)

1. GitHub → repository → Settings → Secrets and variables → Actions → **Variables** → `TDJ_SYNC_URL` = the
   production deployment's https address. The next "Release apps" run builds it in.
2. Apple: run `node scripts/release/apple-setup.mjs` (or the "Apple setup" workflow). It enables the App ID's
   **iCloud** capability through the App Store Connect API and regenerates the Mac App Store and iOS profiles when
   they do not grant `iCloud.<bundle ID>`. The API cannot create or assign an iCloud container: if the run prints
   the iCloud step, open developer.apple.com → Identifiers → the App ID → iCloud → Configure, tick
   `iCloud.com.ariomoniri.tdj`, Save, and run it again. (Done for `com.ariomoniri.tdj`: CloudKit support on, one
   container assigned.)
3. App Store Connect → App Privacy: review the answers in `apps/desktop/fastlane/app_privacy.md` (sync section).

## What was considered for linking (2026-12)

| Approach | Used by | Fits no accounts, no email | Status here |
|---|---|---|---|
| QR code or link with the secret in the fragment, the device asks before joining | Signal and WhatsApp "Link a device", 1Password setup code | yes | **built** |
| A look at the library before joining, merge or replace | Obsidian Sync, Things Cloud (they ask on first sync) | yes | **built** |
| Devices list, remove one, the rest follow a new key | Signal, WhatsApp, Bitwarden device approval | yes | **built** (per-device keys, sealed handover) |
| A short one-time code (8 characters) with a PAKE (SPAKE2 or CPace) | Magic Wormhole | yes | recommended next: needs one audited curve library (`@noble/curves`) and a small rendezvous route with expiry and one guess per code |
| The code kept in iCloud Keychain, so Apple devices link themselves | iCloud Keychain sync | yes (the Apple Account is the DJ's own, not a T-DJ account) | recommended for the App Store apps: needs a Keychain Sharing entitlement and a small native command |
| Passkey with the WebAuthn PRF extension as the key | Bitwarden, 1Password | partly: it is a credential per site, and Safari's cross-device flow returns no PRF output | not recommended as the only way |
| Sign in with Apple, CloudKit accounts | many apps | no: it is an account | not done, by decision |

## Tests

- `apps/web/src/lib/sync/crypto.test.ts`: codes, deterministic derivation, a wrong code cannot decrypt, blobs bound
  to their record ids, nothing readable in the ciphertext.
- `apps/web/src/lib/sync/merge.test.ts`: the clock, concurrent edits, delete vs rename, idempotency, ordering and
  associativity, whole devices converging, keys never synced, History's limit.
- `apps/web/src/lib/server/sync.test.ts`: the route stores ciphertext only under a hash of the id, refuses
  plaintext and oversize writes, rate limits, reset; paging and a write still landing.
- `apps/web/src/lib/sync/file.test.ts`: the library file.
- `apps/web/src/lib/sync/pairing.test.ts`: links keep the code in the fragment; typing and its errors; the look
  before joining (counts, a wrong code opens nothing, a record moved under another id is not believed); the
  handover (only the device it was sealed for opens it, not the removed device, not a server, not a changed or cut
  envelope; the private key cannot be exported); devices leaving and being removed; what is waiting offline.
- `apps/web/src/lib/server/sync.test.ts` (handover): each device is given only its own envelope, the store holds no
  code, a retired space keeps its envelopes, anything that is not an envelope is refused.
- `apps/web/e2e/sync.spec.ts`: two browser contexts with one code sync a renamed night and a delete.
- `apps/web/e2e/sync-link.spec.ts`: a phone opens the link, sees the library and joins (no request carries the
  code); only the library's nights; a code that opens nothing; a code typed wrong; removing a device (the others
  follow, the removed one is told and keeps its nights); offline.
- `apps/desktop/test/icloud.test.ts`: two Apple devices through the mocked iCloud folder
  (`apps/desktop/store/icloud-mock.ts`, used by `store/tauri-mock.ts`); `src-tauri/src/icloud.rs` and `links.rs`
  unit tests (`cargo test`).
