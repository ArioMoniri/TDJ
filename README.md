<p align="center"><img src="media/store-banner.webp" width="840" alt="T-DJ on a Mac, an iPad and an iPhone: a composed night, the transition editor and the Booth playing"/></p>
<h1 align="center">T-DJ</h1>
<p align="center">Build a milonga the way a tango DJ does: tandas, cortinas and the shape of the night.</p>

<p align="center"><a href="media/readme/hero.mp4"><img src="media/readme/hero.gif" width="840" alt="T-DJ on a laptop, on a printed page that reads A milonga, built the way a DJ builds it: one tap composes a four-hour night, the Booth opens and a transition between two songs is set to Fade"/></a></p>

I play milongas in Istanbul. For years I built every night by hand, checking that no orchestra came back too
soon and that each cortina fit the tanda after it. T-DJ is the tool I wanted for that job. It drafts a whole night
from an index of about 19,000 recordings, then lets me change what I don't like before I play it, and plays it.

## Get T-DJ

<p align="center">
  <a href="https://apps.apple.com/app/id6834924534"><picture><source media="(prefers-color-scheme: dark)" srcset="media/badges/download-on-the-app-store-white-en-us.svg"><img src="media/badges/download-on-the-app-store-black-en-us.svg" alt="Download on the App Store, for iPhone and iPad" height="40"></picture></a>&nbsp;&nbsp;
  <a href="https://apps.apple.com/app/id6834924534?platform=mac"><picture><source media="(prefers-color-scheme: dark)" srcset="media/badges/download-on-the-mac-app-store-white-en-us.svg"><img src="media/badges/download-on-the-mac-app-store-black-en-us.svg" alt="Download on the Mac App Store" height="40"></picture></a>&nbsp;&nbsp;
  <a href="docs/SELF_DEPLOY.md"><picture><source media="(prefers-color-scheme: dark)" srcset="media/badges/deploy-your-own-web-app-white.svg"><img src="media/badges/deploy-your-own-web-app-black.svg" alt="Deploy your own web app" height="40"></picture></a>&nbsp;&nbsp;
  <a href="https://github.com/ArioMoniri/TDJ/releases/latest/download/T-DJ-macOS.dmg"><picture><source media="(prefers-color-scheme: dark)" srcset="media/badges/download-the-mac-dmg-white.svg"><img src="media/badges/download-the-mac-dmg-black.svg" alt="Download the Mac app (DMG)" height="40"></picture></a>
</p>

- **iPhone and iPad**: iOS and iPadOS 16 or later. The Booth keeps playing with the screen locked.
- **Mac**: macOS 13 Ventura or later, Apple silicon and Intel. From the Mac App Store, or one DMG for Apple silicon and Intel,
  signed, which updates itself (it asks first). Each [release](https://github.com/ArioMoniri/TDJ/releases) has a `SHA256SUMS` file.
- **Homebrew**: `brew tap ariomoniri/tdj https://github.com/ArioMoniri/TDJ`, then
  `brew install --cask ariomoniri/tdj/t-dj`.
- **Older Macs**: keep macOS at 13.3 or later. macOS 12 and earlier cannot run the app; use the web app in a
  current Chrome or Firefox there.
- **Web**: self-host only; there is no public instance. Run your own ([docs/SELF_DEPLOY.md](docs/SELF_DEPLOY.md)).
- English and Turkish.

New in 1.1.7: Spotify sign-in works again, and when a connection fails a sheet says why and keeps a Connection
log you can copy. The Floor screen shows lyrics line by line with a song clock. Tonight has a ••• menu in the
sidebar, the Booth opens on a night card with the clock and a countdown to the end, and Cue and Stop say which
song plays (Plays X of Y), with a stepper for the time the night ends.

In 1.1.6 I redesigned the app. Light mode is white, the bars and sheets are Liquid Glass, and the pages
look like the rest of your Mac or iPhone. There are two Now Playing screens, a simple one and one for the Booth.
Rooms work over your own Wi-Fi, sync can go through iCloud or any folder, and a night can be shared as a link or
a file.

## Compose

Choose the length and the era and press Compose. You get tandas in a TTVTTM cycle, a cortina picked for the
tanda after it, an energy arc with a breather between two peaks, and a score that says what was checked. Then
change whatever you don't like: swap a song, pin a tanda, or type "make tanda 7 calmer" and read the change as a
diff. If an edit would break a tanda rule, T-DJ says so, offers alternatives, and lets you do it your way for
that night.

<p align="center"><a href="media/readme/compose.mp4"><img src="media/readme/compose.gif" width="840" alt="Composing a four-hour night in T-DJ: one tap, then the energy arc and the tandas"/></a></p>

You can also import a night you already have (a pasted list, a DJ app's playlist file, a Spotify or YouTube
playlist) and have it reviewed against your rules, or build one by hand with a checklist and suggested tandas
beside it.

<p align="center"><a href="media/readme/build.mp4"><img src="media/readme/build.gif" width="840" alt="Build by hand: adding the suggested tango tanda, then the next one"/></a></p>

## Play

The Booth plays the night from your own files or from Spotify, with real gaps, level matching and cortinas that
start at their chorus and fade out. It is built so a stray tap cannot cut a song: once the night has started, a
tapped song goes to your headphones first, and Previous, Next and Fade are press-and-hold. Everything can be
undone.

<p align="center"><a href="media/readme/booth.mp4"><img src="media/readme/booth.gif" width="840" alt="The Booth on an iPad: starting the night, Floor full on a song, finding Troilo in tonight's tandas and setting a transition to Fade"/></a></p>

- Swap a song or find another while the room dances.
- Set the transition between two songs: Auto, Fade, Rise, Blend or Gap.
- Pre-listen in headphones on a second output; it never reaches the room.
- On iPhone and iPad, Spotify plays through the Spotify app (Connect, Premium needed).
- If the connection drops, the night goes on and T-DJ says what happened in plain words.

<p align="center">
<img src="media/readme/transitions.webp" height="330" alt="The transition editor between two songs, with Fade picked"/>
<img src="media/readme/booth-phone.webp" height="330" alt="The Booth on an iPhone, playing"/>
</p>

There are two Now Playing screens. The simple one opens from the mini player: the artwork, the song, play and
pause, the lyrics. The Booth's one shows the night as well: a card for the dancers (song 2 of 4, the time left in
the tanda, the next tanda) and the rhythm lane. Floor screen puts that card on a projector or a TV.

<p align="center">
<img src="media/readme/now-playing-phone.webp" height="330" alt="The simple Now Playing on an iPhone: the artwork, the song and the play controls"/>
<img src="media/readme/booth-now.webp" height="330" alt="The Booth on a Mac, playing the second song of the first tanda"/>
</p>

<p align="center"><img src="media/readme/now-playing.webp" width="840" alt="Now playing: the artwork, the dancers' card with song 2 of 4 and the next tanda, and the rhythm lane"/></p>

## Library

One search for the Library and the Database. It ignores accents and typos ("ventaron" finds Ventarrón) and takes
words in any order: "di sarli 1941 instrumental". Every recording, orchestra, cortina and rule can be edited.
Right-click or long-press a song for its details and Song DNA, which charts every recording of the work.

<p align="center"><img src="media/readme/library-search.webp" width="840" alt="Library search on a Mac: a misspelt Di Sarli 1941 still finds the orchestra"/></p>

<p align="center"><a href="media/readme/search.mp4"><img src="media/readme/search.gif" width="840" alt="Library search: a misspelt title, then Di Sarli 1941 instrumentals, one of them playing"/></a></p>

T-DJ learns from the floor. Mark a song Floor full, OK or Floor emptied; dancers can heart the playing song from
the room's link, with no names kept. Settings lists what it learned, and you can weigh, delete or switch off any
of it. A favourite never overrides a tanda rule.

## Share and sync

- **Rooms**: two DJs edit one night together from a code or a QR code, over the local Wi-Fi, with no server in
  between. Only devices that joined can edit, and only the owner can close the room.
- **Share**: send a night as a link or a `.tdjnight` file.
- **Sync**: no account. A code like `tango-k7m2-…` links your devices, end-to-end encrypted. The apps can also sync
  through iCloud Drive or any folder you pick (Dropbox, Syncthing, a shared drive). [docs/SYNC.md](docs/SYNC.md)

<p align="center">
<img src="media/readme/rooms-invite.webp" height="330" alt="Inviting a DJ to a room: the room code and its QR code"/>
<img src="media/readme/sync-folder.webp" height="330" alt="Settings, Library and Data: sync on, with this device listed"/>
</p>

<p align="center"><a href="media/readme/rooms.mp4"><img src="media/readme/rooms.gif" width="840" alt="Two DJs in one room: a laptop and a phone showing the same night, edits arriving on both"/></a></p>

<p align="center">
<img src="media/readme/ipad.webp" height="330" alt="T-DJ on an iPad in landscape"/>
<img src="media/readme/phone.webp" height="330" alt="T-DJ on an iPhone in dark mode"/>
</p>

Every feature, at length: [docs/FEATURES.md](docs/FEATURES.md).

## Connectors

Deezer, MusicBrainz and LRCLIB need nothing. Spotify, YouTube, Dropbox, Google Drive and the AI features are set
up in Settings → Connections with a guided setup and a test button. Each person brings their own Spotify, Google,
Dropbox and YouTube keys; I don't ship any, and they stay on your device.
Step by step: [docs/CONNECTORS.md](docs/CONNECTORS.md).

## Run your own

```bash
curl -fsSL https://raw.githubusercontent.com/ArioMoniri/TDJ/claude/admiring-curie-npzd0m/scripts/install.sh | bash
```

It prints its plan and asks first. It deploys to your own AWS account (about $0–1 a month when idle) or runs on
your computer. A copy starts empty: no key or account comes with the code. Other ways, costs and removal:
[docs/SELF_DEPLOY.md](docs/SELF_DEPLOY.md).

## Develop

```bash
pnpm dev                       # http://localhost:3000
pnpm --filter @tdj/core test   # engine rules
cd apps/web && pnpm e2e        # Playwright
pnpm index:build               # after touching data/sources
```

Musical rules change test first ([docs/TDD.md](docs/TDD.md)). The screens above are captures of the real app
(`pnpm media`); `pnpm video` renders the launch film ([16:9](media/video/launch.mp4),
[9:16](media/video/launch-vertical.mp4)). Design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Releases:
[docs/RELEASING.md](docs/RELEASING.md).

## Credits

The index starts from *Listado Total de canciones* (2008) and the *All orchestras* heatmap, both in
`data/sources`. Previews come from Deezer and Spotify, recording dates from MusicBrainz, cortina choruses from
LRCLIB. The published sets I benchmark against are in [docs/reviews](docs/reviews). Built with Claude Code.
The tab bar and toolbar glass uses [Glisse](https://github.com/0kzh/glisse) by Kelvin Zhang (MIT, copyright (c) 2026
Kelvin Zhang; licence text in `node_modules/glisse/LICENSE`).
Developed by Ariorad Moniri.

Bug reports and corrections to the musical data are welcome: [CONTRIBUTING.md](CONTRIBUTING.md),
[SUPPORT.md](SUPPORT.md), [SECURITY.md](SECURITY.md), [Code of Conduct](CODE_OF_CONDUCT.md).

## License

[PolyForm Noncommercial 1.0.0](LICENSE): free for personal, educational and non-profit use. Commercial use needs
written permission from the author. Copyright (c) 2026 Ariorad Moniri.
