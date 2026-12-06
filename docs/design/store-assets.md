# Store screenshots, header images, previews and banners

What the App Store images, videos and banners look like, why, and where they come from. Everything is generated from
code, so a UI change is one command away from new images: **`pnpm store:creative`** (store creative v5,
`apps/desktop/store/creative/*`, below) makes the screenshots, the product page header images and the app previews;
`pnpm store:banner` cuts the README and social banners from the header image. The first set (v1,
`pnpm store:shots`, `store/scenes.ts`) is described after v2.

## Store creative v5 (2026-12-06): "Edición", a two-colour print job

The owner's verdict on v4 was that it looked generated: a black stage, a 3D device in the middle, the same layout
eight times. v5 replaces the stills with an art-directed print campaign; the one-page brief is
[../store/ART_DIRECTION.md](../store/ART_DIRECTION.md). In short:

- **Look.** Warm paper, ink and the brand rose; Abril Fatface headlines, Archivo labels, Chivo Mono notes (all OFL,
  bundled in `store/creative/fonts/`); halftone dots for shadows; a seeded paper grain. No gradients, glass, glow or
  3D renders in the stills, and no generated imagery.
- **Layout.** `store/creative/print.ts` holds three families (`portrait`, `page`, `wide`), eight different
  compositions each. A shellac record crosses panels 1 and 2, a rose disc 5 and 6, a typed set list sits on panel 4,
  a stamp on panel 8. Devices are flat drawings in true proportions with the real capture exactly on the screen.
- **Words.** A kicker, a headline with one accent run, one sentence of deck (`spec.ts → PANELS`); the headline is
  fitted in the page.
- **Robust to UI changes.** Call-outs are placed from element positions measured at capture time
  (`Shot.anchors` → `<shot>.json` beside the capture) and are left out when an anchor is gone. While drawing, the
  page measures every headline and deck; clipped, covered or too-small text fails the run (`panelProblems`), and
  the measurements are committed as `fastlane/store-creative.json` for the tests.
- **Header.** The same sleeve: the lockup (now reading T-DJ, with the hyphen) and one line inside Apple's safe
  area, the record, a rose sun and the three devices outside it. Apple's sizes and safe areas were read again on
  2026-12-06 and are unchanged (below, and [../store/PUBLISH_CHECKLIST.md](../store/PUBLISH_CHECKLIST.md)).
- **Unchanged.** Sizes, file names, folders, the capture, the app previews (still v4's Remotion films) and the
  upload path.

## Store creative v4 (2026-12-05): the 1.1 listing, one lit word, the night's arc through the set

For the 1.1 listing the set shows the screens added since 1.0 and takes its method from the
**app-store-screenshots** skill (github.com/ParthJadhav/app-store-screenshots, MIT), used as a design reference
only: nothing of it is installed or run, and its bundled device bezels are not used (the devices stay our own 3D
models). What changed from v3 (the stage, the devices, the sizes and the header layout stay):

- **Method.** A screenshot is an advert for one idea. The deck is an arc: the hero (a whole milonga in one tap),
  what sets the app apart (the Booth, transitions you can hear), one feature a panel, a closer. Headlines are two
  lines of two to four words, one word lit, a period at the end; they must read at the store's thumbnail size.
- **Style.** The skill's "Midnight Glow Pro" (a dark room, one accent hue, a soft light behind the device, film
  grain), with its hue swapped for the brand's rose (`#E0557A`) on the brand's ink (`#0B0A10`). Chosen because it
  is the black stage v3 already had, warmed with the one colour the app itself uses; none of the skill's novelty
  styles (clay, neon, paper) fits a tool used in a dim room (`showcase.ts → STYLE, roomHtml, grainHtml`).
- **One line through the set.** A thin rose energy arc (the app's own picture of a night: warm up, peak, rest,
  peak, La Cumparsita) runs behind the devices from the first panel to the last (`showcase.ts → arcSvg`). It is
  the set's one cross-panel element; no text and no device crosses a seam.
- **Screens.** Import a night with its review (a pasted set list, matched on the device) and Settings with its
  categories and search are in; Rooms and the Library left the screenshots (Rooms needs a server the DJ links, so
  a first-time visitor cannot reach that screen; it stays in the description and the app previews). Room names in
  the previews are plain ("Saturday milonga"), and the transition editor's note about estimates is hidden.

| # | en-US | tr | Screen |
|---|---|---|---|
| 1 | A whole **milonga**, / in one tap. | Tek dokunuşla / bir **milonga**. | Compose, the featured night with its cover and arc |
| 2 | Play the night / from the **Booth**. | Geceyi / **Kabin**'den çalın. | the Booth playing |
| 3 | **Transitions** / you can hear. | Duyabildiğiniz / **geçişler**. | the transition editor, Fade picked |
| 4 | Import a night, / get a **review**. | Geceyi aktarın, / **öneriler** alın. | a pasted set list in Compose with the review's suggestions |
| 5 | Each song's **DNA**, / year by year. | Her şarkının **DNA**'sı, / yıl yıl. | Song DNA (Malena) |
| 6 | Build by hand, / rule by **rule**. | Elle kurun, / **liste** yanınızda. | Build by hand with its checklist |
| 7 | A **Floor** screen / for dancers. | Dansçılar için / **Pist** ekranı. | the Floor screen |
| 8 | Every **setting**, / one search. | Her **ayar**, / tek aramada. | Settings: categories and search |

Apple's specifications, read again on 2026-12-05 (App Store Connect Help → Reference → Creative assets
specifications, Screenshot specifications, App preview specifications): product page header 21:9, 3840×1646 PNG,
art safe area 1646×661 at (1097, 493); search results 3:2, 1920×1280 to 3840×2560, safe area at most 2168×1030 at
(836, 765); universal asset 16:9, 5244×2950 PNG, safe area 1402×962 at (1921, 660), usable for the header and the
search results; no transparency. Creative assets are optional, and Apple's help page lists them for iOS and
iPadOS apps (shown on iOS 27 and iPadOS 27 or later); the Mac run of `asset-library.mjs` places only what the
catalog offers for the Mac version and says so when that is nothing. Sizes of the screenshot sets are unchanged.

## Store creative v3 (2026-11-16): Apple's black stage on every display

The owner's decisions on the v2 drafts: every set in the style of Apple's product pages. What changed from v2 (the
panels, the words and the sizes below stay):

- **The stage.** Pure black, a soft vignette, the small "T-DJ" line and one white headline in the system's display
  face (SF Pro on a Mac, Inter 600 embedded elsewhere) above one device (`showcase.ts → stageGrid`); no brand
  gradient, no second device crossing panels, no serif.
- **Mac (2880×1800, 2560×1600, the 1920×1080 preview).** The whole laptop, like Apple's page: the lid, the deck and
  the front edge, centred, with room round it. Seen almost level (lid at 95°) through a long lens (12°), so the deck
  is a thin wedge and the screen keeps 58.4 % of the panel's width (`video/src/three/showcase.ts → PLACE.storeMac`,
  checked with `laptop.ts → laptopBounds`).
- **iPhone, iPad, iPhone Duo** (every size, and the iPhone and iPad previews). Our own 3D models in the laptop's space
  black and studio light (`video/src/three/handheld.ts`, `Handheld3D.tsx`, composition `HandheldStill`): a phone
  with a titanium-like band, island and keys, a thin-bezel tablet, the foldable folded (its hinge's spine on the
  left) and open (the fold's gap in the band). Square on, the screen a transparent hole: each capture is laid under
  it in 2D at `fitHandheld`'s rectangle, pixel-sharp, with the device's status bar, a faint sheen across the glass
  and the screen's light glowing on the stage round the device.
- **Headers.** The laptop left of Apple's safe area, the iPad and the iPhone (in front, lower) right of it, the
  lockup (white) and the words inside it.
- **What a capture shows.** Lyrics stay blurred and the Floor screen shows two lines at most; tips, tooltips and
  toasts are hidden (`capture.ts → HIDE_CSS`, the Rehearsal opening note among them); every album cover is the
  app's own generated art (the orchestra's hue and initials): images from the catalogue's hosts are refused in the
  capture (`isCoverRequest`). Panel 7 is the Floor screen itself (Now playing → Floor screen).

## Store creative v2 (2026-11)

The owner: "for macOS, iPadOS and iOS no images are added in App Store Connect; design and create the best designs",
with three references: Agenda's set, playful colourful sets, and Apple's new product page Header and Search Results.

### What we looked at, and what we took

| Reference | What they do | What T-DJ takes |
|---|---|---|
| Agenda (App Store, iPhone and iPad sets) | one bold two-tone ground that runs through every panel; phones tilted a few degrees, some crossing into the next panel; two-line headlines with one heavy word; an award/quote panel | the panorama: one ground for the whole set (`art.ts → ground`), devices at ±3–4°, a second device on four edges (Booth → Now playing, Build → song sheet, Rooms → the other DJ, Library → Import), two-line headlines with one bold word. No award panel: T-DJ has no award or press quote to show, and an invented one is out |
| Playful colourful sets (big rounded type, one feature per panel) | one idea per panel, very large type, saturated colour | one feature per panel (eight), headline at 9–10 % of the panel width on iPhone (legible at the store's thumbnail size), the brand gradient at full saturation |
| Apple, Header and Search Results (App Store Connect Help → Creative assets specifications) | 21:9 header 3840×1646 (art safe area 1646×661 at 1097,493), 16:9 universal PNG 5244×2950 (safe 1402×962 at 1921,660), no alpha | the lockup and the words inside the safe area, centred; the laptop, iPad and iPhone outside it on both sides, so every crop shows the name and the line (`compose.ts → headerHtml`, tested in `creative.test.ts`) |
| appstore-screenshots skill (Expo/Maestro) | sizes per slot, short benefit-first captions, one screen per idea | its size table and caption rules; not its capture method (our app is captured from the bundled UI with the native side mocked) |
| Mobbin, iOS now-playing screens with synced lyrics (Apple Music, Spotify, Shazam, Deezer, Suno; searched 2026-11-16) | the real UI is the picture; lyrics fill the screen, the current line bright | real captures fill each device (no mock-ups, no placeholder data, tooltips hidden in the capture); Now playing with its lyrics is the device crossing from the Booth panel |

### The set

Eight panels, the same order on every display (`store/creative/spec.ts → PANELS`); headlines ≤ 30 characters, two
lines, one bold word (`*word*`), plain DJ words (the hype list in `spec.ts → HYPE` is tested):

| # | en-US | tr | Screen |
|---|---|---|---|
| 1 | Compose a **milonga** / in one tap | Tek dokunuşla / bir **milonga** | Compose, the featured night with its cover and arc |
| 2 | Play the night / from the **Booth** | Geceyi / **Kabin**'den çalın | the Booth playing; Now playing (lyrics) crossing into 3 |
| 3 | **Transitions** / you can hear | Duyabildiğiniz / **geçişler** | the transition editor with the clip's waveform, Fade picked |
| 4 | Build by hand / with a **checklist** | Elle kurun, / **liste** yanınızda | Build by hand after "Fill the rest"; the song sheet crossing into 5 |
| 5 | Each song's **DNA** / and its lyrics | Her şarkının / **DNA**'sı ve sözleri | Song DNA (Malena, Demare) |
| 6 | Two DJs, / one **room** | İki DJ, / tek **oda** | a room with two DJs; the other DJ's log crossing into 7 |
| 7 | A **Floor** screen / for the dancers | Dansçılar için / **Pist** ekranı | the Floor screen (until it ships: the Booth's full-screen Now playing) |
| 8 | Your **library**, / Spotify, files | **Kütüphane**, / Spotify ve dosyalar | the Library; Import (Spotify, files) at its side |

Colours: teal `#4FD1C5` → pink `#EE7C9E` → coral `#F4906A` (the brand's teal and rose, warmed at the end), ink
`#0B0A10` for the floor and the words (≥ 5:1 on every stop). Art, all in line and at 7–9 % opacity so the words
and screens stay first: records turning on the panel edges, a bandoneon (panels 2 and 7), a herringbone parquet in
the ink floor with a rose edge. Type: Fraunces 400 with the bold word at 800 (the brand's serif display), Inter for
small type. Frames are drawn in CSS (`art.ts → device`), no Apple product artwork: a phone with an island and side
buttons, a thin-bezel tablet, a laptop with a lid and base, the iPhone Duo folded (camera hole) and open (the fold
line down the middle, the 27.1 status bar on the trailing edge).

Sizes: iPhone 6.9" 1320×2868 and 6.5" 1284×2778, iPad 13" 2064×2752 and 12.9" 2048×2732, Mac 2880×1800 and
2560×1600, iPhone Duo outer 1398×2034 and inner 2853×2007; header 3840×1646 and universal 5244×2950; previews
iPhone 886×1920, iPad 1200×1600, Mac 1920×1080 (23.2 s, 30 fps, H.264 High 4.0 ~11 Mbps, AAC stereo 48 kHz, poster
at 5 s). The previews show the captures full screen with a few words on a brand-coloured pill per chapter (Compose,
Booth, Transition, Build, Song DNA, Rooms), between the lockup at the start and "For tango DJs" at the end; the sound
is an original synthesised marcato in A minor (`audio.ts`), no recording.

Examples at the upload size (v4, rendered 2026-12-05; `pnpm store:creative` makes the
full set): [iPhone 6.9"](store-creative/01_compose_iphone69.jpg), [iPad 13" (tr)](store-creative/03_transition_ipad13.jpg),
[Mac](store-creative/04_import_mac.jpg), [iPhone Duo, inner](store-creative/08_settings_duoInner.jpg),
[Header 21:9](store-creative/header-21x9_en-US.jpg) (JPEG copy; the upload is a PNG), the
[iPhone preview's poster frame](store-creative/preview-poster_IPHONE_67.jpg).

## v1 (2026-11-15): the first set

## What we looked at, and what we took

Checked in November 2026: the App Store pages of djay (Algoriddim), Serato DJ, Spotify, Apple Music and Tidal, the
screen-design archive at screensdesign.com, and Mobbin's iOS screens of music apps (Spotify's transition editor,
mixing and playback screens). Notes, not copies:

| Reference | What they do | What T-DJ takes |
|---|---|---|
| djay, Serato DJ | the real deck UI, large, one short line on top; no feature lists on the image | the capture fills most of the image; one headline per screen |
| Spotify, Apple Music, Tidal | one background for the whole set, short headlines in the brand face, a plain device body or none | one ink ground on every image (brand ink, rose glow, faint record grooves), Fraunces for the headline, a plain dark device body |
| Spotify's transition editor (Mobbin, iOS) | the transition itself is the picture: two waveforms, the curve, presets under it | the transition editor gets its own screenshot, opened on a real pair of songs with Fade picked |
| All of them | readable at thumbnail size: two-line headline at most, high contrast, the app's own colours carry the image | headline ≤ 38 characters, one supporting line ≤ 72, cream on ink, the rose used only for the small rule |

What we left out: marketing collages, badges and awards on the image, people photos, and long captions. The app's
screens are dense, so the images say one thing each and let the UI show the rest.

## The set

Seven scenes, the same order on every device (`apps/desktop/store/scenes.ts`):

1. Compose with the featured night: "A whole milonga, tanda by tanda"
2. The Booth playing: "Play the night from the Booth"
3. The transition editor: "Every gap, the way you want it"
4. Build by hand after "Fill the rest": "Or build it by hand"
5. Library search with a typo: "Type it wrong, still find it"
6. Database, orchestras heatmap: "Your own tango database"
7. Settings, what it learned: "It learns what fills your floor"

Turkish captions are written for Turkish DJs, not translated word by word, and use the app's own Turkish terms
(Kabin, Kendin oluştur, Pist dolu).

## Copy rules

Plain and specific, in a DJ's voice: name the thing on the screen (tandas, cortinas, La Cumparsita, Spotify Connect,
the silence between songs). Short sentences. No exclamation marks, no em-dash chains, no lists of three adjectives,
none of "seamless", "elevate", "unleash", "powerful", "effortless", and no "AI-powered" headline. The metadata test
(`apps/desktop/test/metadata.test.ts`) checks the store texts for these; the pipeline test checks caption lengths.

## Devices and frames

| Device | Capture (CSS px × scale) | Output | Frame |
|---|---|---|---|
| iPhone 6.9" | 440×956 × 3 | 1320×2868 | phone body, status bar, Dynamic Island, home indicator |
| iPhone 6.5" | 428×926 × 3 | 1284×2778 | same |
| iPad 13" / 12.9" | 1032×1376 / 1024×1366 × 2 | 2064×2752 / 2048×2732 | tablet body, status bar, home indicator |
| Mac | 1440×900 × 2 | 2880×1800 | window, no title bar (the app draws under it) |

The capture runs the bundled app with its native side mocked and the device's **safe areas emulated** (Chromium's
`Emulation.setSafeAreaInsetsOverride`), so the page lays out under the status bar and above the home indicator as it
does on the phone. The status bar is then drawn back in the frame: dark glyphs on light screens, light on dark,
as `UIStatusBarStyleDefault` does.

## Banners

`apps/desktop/store/banner.ts` (`pnpm store:banner`, after `pnpm store:creative`) cuts `media/social-preview.png`
(1280×640) and `media/store-banner.webp` (2560×1280) from the store's universal header image (en-US): its middle
2:1 band, so the README, the social preview and the App Store page show one picture. The README opens with the
banner; GitHub's social preview is set by hand once (Settings → Social preview).

Read every image before committing: `apps/desktop/store/out/contact-sheet.html` shows them all with the metadata
and its limits.
