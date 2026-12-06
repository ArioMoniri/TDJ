# Notch, Dynamic Island, Now Playing and notifications

2026-12. The owner asked: "support notch implemented notification if is supported n needed". This page says what
T-DJ does today, what was added, and what is only a plan because it cannot be built or tested without a Mac and
an iPhone.

## What works today (shipped, tested)

**System Now Playing.** While a song sounds, the system shows it wherever it shows media:

| Device | Where |
|---|---|
| iPhone 14 Pro and later | the Dynamic Island's now-playing pill, the lock screen, Control Center |
| other iPhones, iPad | the lock screen, Control Center |
| Mac | Control Center and the menu bar's Now Playing, which on a notch MacBook sits beside the notch |
| Browsers | the media hub (Chrome, Edge), the keyboard's media keys, a headset's buttons |

It reads three lines, built in one place (`apps/web/src/lib/nowPlayingMeta.ts`, vitest
`nowPlayingMeta.test.ts`):

- title: the song
- artist: the orchestra, and the singer when the side is sung
- album: where the night is, "Tanda 3 of 25 · Vals · song 2 of 4"; a cortina says "Cortina · tanda 4 of 25"

with the app's artwork, the position and length of the song, and Play, Pause, Previous, Next and the scrubber.
A system Stop is a pause: nothing outside the app can end a night.

Play paths:

| Path | Now Playing |
|---|---|
| The Booth's night (songs, cortinas, the opening and closing) | yes, `lib/booth/store.ts` → `syncNowPlaying`; cleared when the night ends |
| A tap on a row, a tanda preview, a pre-listen before the night (the mini player's own audio) | yes since 2026-12, `components/player/usePlayerSession.ts`; cleared when the player closes |
| A pre-listen in the headphones while a night runs | no, on purpose: the room's song stays the one the system names |
| Spotify on a Spotify device | Spotify names its own track |

In the Mac and iOS apps the page's Media Session is mirrored to `MPNowPlayingInfoCenter` by the bridge shim
(`apps/desktop/ui/bridge-shim.js` → `now_playing`, `src-tauri/src/apple.rs`), and `Info.ios.plist` has
`UIBackgroundModes: audio`, so the night keeps playing, and stays in the Dynamic Island, with the screen locked.
The native mirror carries the three lines and the playing state. The song's length, its position and the artwork
are set on the page's Media Session only: whether the lock screen draws a progress bar from that in the apps has
to be looked at on a device. If it does not, the follow-up is small and native: pass the duration and position
through `now_playing` (`MPMediaItemPropertyPlaybackDuration`, `MPNowPlayingInfoPropertyElapsedPlaybackTime`) and
add `changePlaybackPositionCommand` next to the five remote commands in `apple.rs`. It was left out here because
it cannot be compiled or tried on Linux.

Checked in Chromium by `apps/web/e2e/now-playing-session.spec.ts` (metadata, artwork, position, handlers, and
that it is cleared); the lock screen and the Dynamic Island themselves need a device.

**Notifications** (web): one switch, Settings → Booth → "Notify me when the music stops", off by default. With it
on, and only while T-DJ is not the window in front:

- the music was held by something the DJ did not do (a call, a plug-out, the system taking the output),
- ten minutes of the night are left.

Nothing else is notified. Song and tanda changes are already in Now Playing, and a banner per song would be about
eighty a night. The permission is asked when the switch is turned on, never on load. Logic:
`lib/booth/alerts.ts` (vitest `alerts.test.ts`), shown by `lib/notify.ts` through the web Notification API.

The switch is offered only where the device has that API. WKWebView has none, so **the Mac and iOS apps do not
show it yet**: see the plan below.

## Plan 1: a Live Activity for the tanda (not built)

A Live Activity is the one thing that would put the tanda itself (song 2 of 4, time left in the tanda, what comes
next) in the Dynamic Island and on the lock screen. It is feasible with Tauri 2, and it was not built here
because every part of it is native code that this Linux environment cannot compile, sign or run. Shipping it
untested would risk the iOS build of a release.

What it takes:

| Piece | Where | Notes |
|---|---|---|
| Widget extension target (`TDJLiveActivity`, SwiftUI + WidgetKit + ActivityKit) | a committed XcodeGen template, set as `bundle.iOS.template` in `tauri.conf.json`, so `tauri ios init` generates the app target and the extension together | Today `gen/apple` is generated and patched by `scripts/release/mac-build.sh` (device family, entitlements, icons). An extension added in Xcode's UI would be lost on the next init |
| `ActivityAttributes` shared by app and extension | `apps/desktop/src-tauri/ios/TandaActivity.swift`, compiled into both targets | static: night name; state: tanda n of N, rhythm, orchestra, song k of n, title, tanda end time, what comes next |
| Swift plugin: `start`, `update`, `end` | a Tauri mobile plugin (`register_ios_plugin`, a Swift package under `src-tauri/ios/`), commands `live_activity_*` in `build.rs`, `lib.rs` and `capabilities/default.json` | called from `syncNowPlaying` (one update per song, about 80 a night) and from the night's end. The countdown is `Text(timerInterval:)`, drawn by the system, so no per-second updates |
| `NSSupportsLiveActivities` = true | `Info.ios.plist` | |
| App ID for the extension | `com.ariomoniri.tdj.LiveActivity`, registered by `scripts/release/apple-setup.mjs` (`ensureBundleId`) | no capability needed on it |
| Second provisioning profile | `apple-setup.mjs` `PROFILES`: an iOS App Store profile for the extension's App ID, stored and exported like `IOS_APPSTORE_PROFILE` | |
| Signing two targets | `mac-build.sh` iOS step | Tauri's `IOS_MOBILE_PROVISION` carries one profile. Two targets need manual signing per target in the template (`PROVISIONING_PROFILE_SPECIFIER`) and an `exportOptions.plist` naming both, most likely through the `xcodebuild archive` + `-exportArchive` fallback the script already mentions |
| App Group | not needed | everything the activity shows travels in its content state (under 4 KB) |

Limits to design for: iOS 16.1 or later (the app's minimum is 16.0, so the calls are availability-checked); an
activity can only be started while the app is in front (the Start button is, so that fits); the system ends an
activity after 8 hours and removes it from the lock screen 4 hours later (a milonga is 4 to 5); updates from the
background work because the audio background mode keeps the app running; the Dynamic Island is iPhone 14 Pro and
later, other iPhones and iPadOS 17 show the lock-screen banner only.

Effort: about 3 to 5 days with a Mac, Xcode and an iPhone 14 Pro or later. Risks, in order: signing the extension
in the release pipeline (a failed export blocks the whole iOS release); the template drifting from Tauri's own
when the CLI is updated; App Review asking why two media surfaces show the same night (Now Playing and the
activity), which the design answers by showing the tanda, not the song transport.

Owner steps when it is built: none by hand if `apple-setup.mjs` registers the App ID and the profile (it uses the
App Store Connect API key the releases already have); otherwise create the App ID and an App Store profile for it
in the developer portal.

## Plan 2: notifications in the Mac and iOS apps (not built)

The alert logic and the switch are done; only the way to show a notification is missing in the apps.

- Add `tauri-plugin-notification` (v2) to `Cargo.toml`, `.plugin(tauri_plugin_notification::init())` in `lib.rs`,
  and `"notification:default"` to `capabilities/default.json`. No new entitlement: local notifications need none
  on macOS (sandboxed or not) or iOS, and no App ID capability or profile change.
- `lib/notify.ts` gets a second transport behind the same three functions (`notifySupported`, `askNotify`,
  `sendAlert`): `plugin:notification|is_permission_granted`, `|request_permission`, `|notify`. The settings index
  entry loses `only: "web"`.
- iOS: the plugin's Swift half is compiled into the Xcode project, and the first use shows the system's
  permission prompt. App Review reads that prompt, so the switch's wording is the purpose string.
- macOS: the plugin posts through the older `NSUserNotification` path; check that a notification shows from the
  sandboxed Mac App Store build and from the notarised DMG, with the app's icon.

Why it is a plan: a new plugin changes all three native builds, and whether a notification really appears from a
sandboxed build, with the screen locked, during a held night, can only be seen on the devices. About 1 day with
a Mac and an iPhone.

## Sources

- Apple, ActivityKit: Displaying live data with Live Activities
  (https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities)
- Tauri 2: `bundle > iOS > template` (custom XcodeGen project template), mobile plugin development
  (https://v2.tauri.app/develop/plugins/develop-mobile/), the notification plugin
  (https://v2.tauri.app/plugin/notification/)
- W3C Media Session (https://www.w3.org/TR/mediasession/); WebKit has supported it since Safari 15
