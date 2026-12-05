# Roadmap

Phases are sized for one worktree each (see `docs/WORKTREES.md`). ✅ shipped · ◐ partly · 🔧 in progress · ⏳ planned · ✖ not planned.

Audited against the code and the tests on 2026-12-05: every line below names the file or the test that shows it.
What is still open is listed once more, with a one-line plan, under "Still open" at the end.

## Phase 0 — Foundation ✅
Catalogue index in-repo (21,932 recordings, orchestra heatmap), composer engine (tandas, arc, cortinas, Cumparsita), benchmark scorer, exports, liquid-glass web app (desktop + mobile), BYOK panel, CI, SST/OIDC deploy, Remotion launch video, agent reviews.

## Phase 1 — Trust the ears 🔧
- ✅ Musician + DJ review corrections applied (44 profiles, 338 track energies, index v2 with approximate years, medley/solo-piano flags).
- ✅ Reference corpus (31 sets, 218 canonical tandas, 1,078 famous recordings, blacklist) and corpus rules in the engine.
- ✅ Context factors (season, weather, room, time, event, crowd, region, holiday, mood) with evidence grades.
- ✅ Per-user overrides database, feedback loop, locks, track swap, export with/without cortinas, multi-provider AI.
- ✅ Spotify enrichment of golden-age tandas (`pnpm index:enrich`), cache committed (`data/cache/spotify/`); the quality audit checks the ids of the golden set against Spotify and Deezer (`pnpm quality`, `docs/quality/latest.md`).
- ◐ BPM/key per recording: T-DJ's own analyser (`packages/core/src/audio/`, `data/cache/audio/features.json`) and Deezer's BPM, shown per song in Compose and the Booth. Coverage is partial: sides without a preview or a local file have no measurement, so rubric C9 stays "not scored" for them.
- ⏳ Transfer-tier tagging per album/label (TangoTunes, CTA, El Bandoneón, Euro Records…). Not started (see "Still open").

## Phase 2 — The DJ booth 🔧
- ✅ Locks that survive recompose, per-track swap, feedback chips and free-text refine, night rules (Cumparsitas, birthday vals, show break, opener/última), era presets with pinned controls, agent memory, Apple-native UI and motion system.
- ✅ Lock/unlock tandas (persisted), drag reorder, swap a single track (`apps/web/e2e/round21.spec.ts`, `booth-swap.spec.ts`).
- ✅ "Avoid this orchestra tonight" (2026-12): "No more {orchestra} tonight" on a tanda's menu in Compose and the Booth replaces every tanda of it that may still change, keeps it out of every later re-plan, and lists it under "Not tonight" with one tap to bring it back (`packages/core/src/avoid.ts`, `test/avoid.test.ts`, `apps/web/e2e/avoid-orchestra.spec.ts`).
- ◐ Clock view: the Booth shows the wall clock per tanda, "we are here" and a changeable end of the night (`packages/core/src/nightEnd.ts`, `apps/web/e2e/booth-nights.spec.ts`); Compose has no start-time field yet, so its cards show lengths, not clock times.
- 🔧 Print/PDF set list: the text set list with clock times exports today; the print layout is in progress in another worktree.
- ✅ Request queue with insert-at-energy (2026-12): "Request" in Compose and "A dancer's request…" on a Booth tanda: type the orchestra (and a rhythm), see up to three places it can play tonight ranked by the energy the arc wants there, tap to place it, Undo takes it back; played, locked and pinned tandas and the última never change (`packages/core/src/request.ts`, `test/request.test.ts`, `apps/web/e2e/request.spec.ts`).
- ✅ Floor feedback: the floor's reactions and the feedback chips re-plan the tandas still ahead (`packages/core/src/adapt.ts`, `floor.ts`, `apps/web/e2e/floor-adapt.spec.ts`).
- ✅ Regional presets: the Region context factor (Buenos Aires, Europe, Istanbul, Asia, US) in Compose's "Tonight" (`packages/core/src/context.ts`).

## Phase 3 — Everywhere 🔧
- ⏳ Serato `.crate` binary writer, VirtualDJ `.vdjfolder`, Engine DJ import. Not started; the DJ-app CSV, M3U8, Rekordbox and Traktor exports cover these apps' own importers today (`packages/core/src/export/`).
- ✅ Local-file matching for DJ apps: choose the music folder, fuzzy match, real paths in the exports (`apps/web/src/lib/booth/sources/local.ts`, `lib/exportPaths.ts`, `lib/fileVerify.test.ts`).
- ◐ Resolvers: Deezer and YouTube shipped beside Spotify (`apps/web/e2e/booth-youtube.spec.ts`); Apple Music and TIDAL not started.
- ◐ Offline: the macOS and iPadOS apps carry the index and run the engine on the device (`apps/desktop`, `apps/web/src/lib/app/routes.ts`); the web has a manifest but no service worker.
- ✅ Share link: the night packed into the URL fragment, a `.tdjnight` file, a QR code, `tdj://` (`packages/core/src/nightCodec.ts`, `apps/web/e2e/rooms-share.spec.ts`, `import-night.spec.ts`).

## Phase 4 — Community ◐
- ✖ Public set gallery with benchmark scores: not planned now (the owner's decision, 2026-12). Nights are shared by link, file and room instead.
- ⏳ Import tandas from El Recodo / tango.info links. Not started.
- ✅ Replaced: "multi-user accounts on AWS (Cognito) with encrypted BYOK storage" is not wanted (no accounts, no password resets, no email service). What it was for (the same library, nights and settings on every device) is done by the account-less sync: a sync code or a sync file, keys never leave the device (`docs/SYNC.md`, `apps/web/src/lib/sync/`, `apps/web/e2e/sync.spec.ts`).
- ⏳ Remotion "set trailer" per playlist. Not started.

---

# Round 22 onward (the DJ's requests of 2026-11-14)

Status legend: ☐ to do · ◐ in progress · ☑ done (with the commit that did it)

Every item has an on/off switch in Settings where it is an indicator, a rule or an automatic behaviour ("all indicators and features can be turned on or off in the UI").

## 0. In flight
- ☑ Round 21b — the DJ's featured night (25 tandas, pinned tandas, Tango Bardo, Bandonegro), skip tonight, last 4 tandas tango only, Jump to La Cumparsita, closing-harmony setting (OFF by default; the DJ matches manually this time), learned preferences; making the full core suite and `pnpm quality` green again. (shipped; the featured night's tanda choices stay one-night exceptions, never rules)

## 1. Player (Booth) — information architecture and DJ features
- ☑ Re-organise the player like DJ apps and Spotify: transport and now-playing always in one place, queue/set list beside it, tools (mix, fades, cortina, skip, Cumparsita) grouped where a DJ expects them (research: Mobbin, Spotify, djay, rekordbox, Serato, Traktor, Mixxx, Engine DJ). (round 22 booth branch, `1b6eb3e`)
- ☑ Headphone pre-listen (cue on a second output, `setSinkId`) of the next song or any song, without disturbing the room; unmistakable "room vs headphones" UI. (round 22 booth branch, `1b6eb3e`)
- ☑ Tap any song to play/test; play any version of a song from the database. (round 22 booth branch, `1b6eb3e`)
- ☑ Spotify "Mix" style settings in the player (crossfade, gap, automix-like transitions), with every setting and its info visible. (round 22 booth branch, `1b6eb3e`)
- ☑ Skip tonight per tanda (milongas/valses), last-4-tango mode, Jump to Cumparsita — polished UX (engine from round 21). (round 22 booth branch, `1b6eb3e`)
- ☑ Energy chart (vertical, like the night's arc), BPM and key indicators per song. (round 22 booth branch, `1b6eb3e`)
- ☑ Per-song trim and waveform with drag-to-set cue/stop. (round 22 booth branch, `1b6eb3e`)
- ☑ Premium: full Spotify tracks by default when connected. (round 22 booth branch, `1b6eb3e`)

## 2. Compose page
- ☑ Song search side panel (title, orchestra, singer, year, rhythm tango/milonga/vals), filterable, showing which tanda/part a song is in (round 22: Compose and the Booth; swap in, add, preview).
- ☑ Energy chart, BPM and key per song; tanda-level tone (round 22: song-by-song chart, tone chip per tanda).
- ☑ Swap sheet (round 21) polish: search, suggestions, AI pick (round 22: ranked by fit, artwork, era).

## 3. Database tab
- ☑ Every song's versions/years shown together, each playable (round 22).
- ☑ Scraped data (Spotify/Deezer ids, BPM, gain, key, release dates, vocal style) stored and refreshed when sources change; per-user editable; the DJ's edit wins (round 22: `overrides.scraped`, core `songData`).
- ☑ Era indicator data (the user's All_orchestras heatmap grades, `data/index/coverage.json`) editable per user; shipped as defaults for every self-deployed instance (round 22: Orchestras › Edit era grades).

## 4. Era indicator (toggle)
- ☑ Colour badge on every song in the player, compose and database (round 22: the booth branch for the player; the compose/database branch for compose, database and search): where the side sits in its orchestra's best years (grade from the user's heatmap: best / good / weak / outside), with a legend.

## 5. Learning per instance (toggle)
- ☑ Every deployed instance learns from its DJ's swaps, pins and edits (like an autocorrect), applies it to future generations, and shows the learned preferences and rules as a list the DJ can edit, weight or delete. (`653e2f5`: likes teach, the featured night's edits shown in Settings; `bbf1c55`: DJ praise; `6f81be1`: dancer favourites from floor reactions and room hearts)

## 6. Settings, connections and accounts
- ☑ One clear Settings layout; every indicator/rule/automation toggleable with a one-line explanation (`apps/web/e2e/settings-categories.spec.ts`).
- ☑ Easier connections (Spotify, Deezer, YouTube, Dropbox, Drive): one "Connections" screen with status and one-tap reconnect (`apps/web/e2e/connectors.spec.ts`, `docs/CONNECTORS.md`; further work on it is in another worktree).
- ☑ Models: API keys (BYOK) and ACP (Agent Client Protocol) connections to local/remote agents (`apps/web/e2e/round22-ai.spec.ts`).
- ☑ Accounts: none, by the owner's decision. The account-less sync replaces them (`docs/SYNC.md`).

## 7. Language
- ☑ Turkish across every screen (and the language switch in Settings). (`337a3cc`)

## 8. Design and motion
- ☑ Native macOS feel (sidebar, toolbar, sheets, keyboard, hover, focus rings, springs), iPadOS feel on tablets (`apps/web/e2e/booth-ipad.spec.ts`, `sidebar-resize.spec.ts`, `docs/design/`).
- ☑ Motion spec applied to navigation, sheets, player transport, tanda changes, swaps (`apps/web/e2e/motion.spec.ts`).

## 9. Apps and release
- ☑ macOS app and iPadOS app with every web feature, DJ player included (`apps/desktop`; the engine's routes run on the device, parity in `apps/web/src/lib/app/routes.test.ts`).
- ☑ CI on macOS runners: build, sign, notarise (macOS), upload to App Store Connect (both), TestFlight (`.github/workflows/release-apps.yml`, `upload-ipa.yml`, `native-check.yml`).
- ◐ App Store assets generated automatically (`.github/workflows/store-assets.yml`, `submit-review.yml`); the App Store listing is not live yet.
- ☑ GitHub Release with the macOS download; "Download for macOS" button in the README.
- ☑ Needs from the owner: Apple Developer team, App Store Connect API key (Issuer ID, Key ID, .p8), signing certificates — stored as GitHub Actions secrets (names in docs/APPLE_SETUP.md).

## 10. Data rounds carried over
- ☐ Spotify ids for 99.5 % of the golden-set sides (re-measure the ratchets first). Needs the owner's Spotify credentials for `pnpm index:enrich`; not re-measured in the 2026-12 audit.
- ☑ A gentler final vals option (2026-12): Compose → Night rules → "A gentler last vals" (`rules.finalVals: "gentle"`): the last vals tanda aims 8 points under the arc and is re-chosen among well-known sides when a softer one fits, never under a score of 85 and never breaking a hard rule (`packages/core/test/finalVals.test.ts`).

## 11. Quality loop
- ☑ Test-user agents (DJ, organiser, newcomer, iPad DJ) on web and apps → issues → engineers/designers fix → re-test (`docs/reviews/r22-test-users.md`; the twelve majors of issue #2 are each held by a test: `apps/web/e2e/wave2-booth.spec.ts`, `wave2-compose.spec.ts`, `wave2-layout.spec.ts`, core `wave2*.test.ts`).
- ◐ CI green, README images and videos regenerated (`pnpm media`, `pnpm video`), deploy. (README media re-captured after the Booth on iPad, Build by hand, search, favourites and Rooms work; deploy pending)

## 12. The DJ's requests of 2026-11-14 (second batch)
- ☑ Compose UI: tanda cards one shape whatever the count (3 valses vs 4 tangos), correct bar spacing, the song data menu never cropped (portal/flip), no overlaps anywhere, header on scroll uses a material that never mixes with content (the large-title → inline-title transition). (`apps/web/e2e/wave2-compose.spec.ts`, `wave2-layout.spec.ts`, `qafix-compose.spec.ts`)
- ☑ Artwork on every song (player, compose, database; round 22) from Spotify/Deezer album art, cached; a placeholder per orchestra when none.
- ☑ Hover/long-press explanations on every feature (tooltips with the one-line "what it does"), no engineer-facing text in the UI (e.g. "Set TDJ_DB_TABLE on the server…", workspace-ID notes) — those settings are handled by the deploy and the app itself. (`apps/web/e2e/plain-words.spec.ts`, `lib/plainWords.test.ts`, `lib/engineText.test.ts`)
- ◐ Missing data (BPM, key, gain, artwork, dates; round 22: Deezer, MusicBrainz, Cover Art Archive, Discogs with a token, Spotify login, Settings › Data sources): fill from every source the DJ connects (Spotify, Deezer, MusicBrainz/Discogs and others found by the council), with an "add a source" flow in Settings → Connections.
- ☑ Rooms: create a room (named, renamable), share a code, several DJs edit the same night live; a log tab of who did what; a list of previous rooms with their logs. Apps: username + room code. Web self-deploys: the same. (the web keeps rooms in the deployment's DynamoDB table since `999810a`; the apps through a linked server, `69f27fc`)
- ☑ Prompt the model in Compose to edit and swap songs ("make tanda 7 calmer", "swap the 2nd song for a Fiorentino"), fast and accurate, besides the manual controls; ACP agents usable exactly like API keys for every generation.
- ☑ Manual playlist creation: pick songs yourself with live suggestions/guidance for what comes next that update after each added song (switchable).
- ☑ Database → Orchestras tab redesigned (clear grouping, eras, singers, best years; round 22).
- ☑ Guide page refreshed with Lottie, illustrations and motion (`apps/web/e2e/guide.spec.ts`, `apps/web/public/lottie/`).
- ☑ One-click self-deploy that sets everything up (database, storage, connectors), no manual env steps (`packages/cli`: the `tdj` CLI; `docs/SELF_DEPLOY.md`).
- ☑ Features from other tango and DJ apps (competitor survey: `docs/reviews/r22-competitors.md`; its Booth and Compose items shipped in sections 1, 2, 14 and 15).

## 13. Share a night between accounts, instances and apps (the DJ's request of 2026-11-14)
- ☑ Export a composed night as a `.tdjnight` file (versioned JSON: tandas, sides with every stream id, cortinas, Cumparsitas, skip/bypass flags, the night's settings and score; no keys, tokens or personal data) and import it anywhere: web, self-deployed instance, macOS and iPad apps (Files, AirDrop, drag-and-drop, "Open in T-DJ").
- ☑ Share link: "Copy link" packs the night into the URL fragment (compressed, so it never reaches a server log), or a short link stored by the instance when it has a database; opening it on any instance shows a preview, then "Import this night".
- ☑ Universal link / `tdj://night?...` opens the link straight in the installed Mac or iPad app (the apps already route `tdj://open`); QR code in the share sheet for phone → iPad.
- ☑ On import: sides resolved against the local catalogue by stable id, then title/orchestra/year; anything missing listed, never silently dropped; the imported night lands in History ("On this device") and can be edited, played and exported to Spotify like a composed one.
- ☑ Tests: export → import round-trip is identical (core vitest); a link made on one deploy opens on another (e2e); a file from the web opens in the app. (`packages/core/test/night.test.ts`, `apps/web/e2e/rooms-share.spec.ts`, `import-night.spec.ts`, `lib/qr.test.ts`)

## 14. Shipped in the November rounds (the Booth on iPad and after)
- ☑ iOS 26 phone chrome (one tab capsule, actions in the navigation bar) and the Booth laid out for an iPad in landscape (`4d4e8fa`, `42deacd`).
- ☑ One tap plays any song or cortina; reorder songs inside a tanda; tanda type badges and lengths (`03d63e3`).
- ☑ Build by hand as a guided builder (`b40a5e7`).
- ☑ One search for the Library and the Database, accent-blind and typo-tolerant (`93d8627`); Booth search across tonight's night with one-tap Swap (`37f6f73`).
- ☑ Booth: start from any row, Previous / Next, seek and start point, the Controls panel (`ae22f4e`, `de94a0e`); light confirmation mid-night (`42deacd`).
- ☑ Per-transition editor laid out like a Mix editor (`c9d737e`); cortinas start at their chorus (`0216d61`).
- ☑ Dancer favourites (`6f81be1`), database popularity (`89a5877`), DJ praise as feedback (`65357a8`); the rule check before an edit (`6c29836`).
- ☑ Spotify Connect: a 404 never stops the night, plain banners (`aa1df94`).
- ☑ Artwork everywhere (`c238adf`); a cover per night (`8651fe8`); era labels in titles and covers (`20b4ef6`).
- ☑ Contemporary-orchestra importer, first Sexteto Cristal (`742cf89`, `pnpm orchestra:import`).

## 15. The DJ's requests of 2026-11-16 (shipped unless marked)

Audit of 2026-12-05: every item below has a spec, except the last line of "Repository and release". Booth:
`player-dock`, `booth-outputs`, `prelisten-toast`, `booth-nights`, `transition-audition`, `transition-editor`,
`now-floor-v3`, `lyrics-floor`. Songs: `song-dna`, `song-menu`. Compose and Rooms: `build-undo-fill`,
`delete-nights`, `rooms-empty`, `rooms-editor`. Everywhere: `redo-shake`, `battery-saver`, `sidebar-perf` (all under
`apps/web/e2e/`). Repository: CONTRIBUTING, issue forms, LICENSE. Still open: the App Store submission (the listing is
not live).

Release rule: when a new change is asked for, the README, store images, launch video, app builds and the release
wait until it is done, so the media always show the current UI.

**QA fixes (DJ, design and function reviews of 71956fe)** — Booth, Compose/Rooms/Import/data, Turkish and targets;
CI green and sharded (e2e under ~40 min).

**Booth**
- Phone: compact nav bar (large title collapses, scrollable chip row) and a floating transport like Apple Music
  (cover + marquee, round Play/Pause, Stop with confirm, "…" for set list, Controls, Mix).
- One player in the sidebar (desktop/iPad), merging the sidebar now-playing card and the floating mini player;
  gramophone mode (round cover, ring for time left) when narrow; draggable/resizable on phone.
- Pre-listen on a second output or device while the tanda plays to the room (jack vs speaker/headphones/phone),
  always showing where each sound goes; nothing reaches the room without confirmation.
- Enter confirms Play now in the pop-up; toasts with a close button, Esc, swipe, hover-pause.
- Energy card: Scrub as a compact pill, one-line title, labels clear of the dots.
- BoothMini's "tap again to jump" bubble anchored to the marker.
- Load a night… (Compose, History, featured, Import from Spotify/YouTube/files/text) and Clear the Booth.
- Transition editor: Audition plays the real transition per source; custom transition templates with defaults per
  boundary and rhythm; an informed Spotify shape and real waveforms from a matching local file.
- Now playing redesign (artwork backdrop, progress, transport, tabs Lyrics · Video · Rhythm · About), an
  always-working beat animation (estimated grid from BPM, tap to lock), Find a video, Song info over Now playing.
- Floor screen for dancers (song N of 4, a join-the-floor strip, cortina countdown, next tanda, lyrics or video),
  mirrored to a second display, a Mac external monitor, or any device via the room's dancer link.

**Songs, lyrics and Song DNA**
- Song details and Song DNA from every song (right-click / long-press menu, ⓘ, "i"), including the Booth's
  Song info; Back between DNA pages; a redesigned recordings-over-the-years chart; covers on every version;
  correct "This recording"; reissue years marked.
- Lyrics follow the playing song in real time; tap a line to play from there (Booth rules apply); lyrics found
  automatically (query ladder, by work) with optional Musixmatch/Genius (own key) and paste.
- "Measure from your file" works or says why; covers for solo-singer-with-guitars sides.

**Compose, Build by hand, Rooms, History**
- Edit guide as an opaque card that never covers the inspector or the player.
- Build by hand: Undo/Redo/Reset in the header, Fill menu (next tanda / one TTVTTM cycle / to length / all),
  two-line suggestion rows, equal chip heights.
- Delete nights from Recent nights and History (with Undo; never the playing night).
- Rooms: start empty; full night editor.

**Everywhere**
- Redo also on ⌘Y / Ctrl+Y (editable); shake to undo on phones and tablets (asks first).
- Battery saver (Off / Auto / On) for web and apps, never touching playback timing.
- Sidebar open/close and drag at 60 fps.

**Repository and release**
- No public web instance: "Deploy your own" (one-line install, `tdj` CLI with guide, one-click AWS via a fork).
- CONTRIBUTING, issue forms, PR template, Code of Conduct, Security, Support.
- License: PolyForm Noncommercial 1.0.0 (Ariorad Moniri); "Developed by Ariorad Moniri" in About, Guide,
  sidebar, CLI, store text and the app's About panel.
- README: one 840 px media column, App Store-style buttons, laptop lid-open hero animation, better phone frames,
  real music in waveform captures, no tooltips in captures.
- Then: README and store screenshots (iPhone, iPad, Mac; en + tr), banner, launch video, v1.0.0 release from one
  commit (web + DMG + Mac App Store + iOS), DMG auto-update checked, TestFlight, App Store submission.

## 16. Shipped in December (the roadmap audit of 2026-12-05)
- ☑ "No more {orchestra} tonight" in Compose and the Booth (Phase 2).
- ☑ A dancer's request: where an orchestra can play tonight, placed with one tap (Phase 2).
- ☑ A gentler last vals (section 10).
- ☑ The orchestra lists that were written out in the engine and the builder (the vocal closers of the última, the
  repaired última's pool, never-open, the colour tanda, the night's absentees, the builder's "New tanda" orchestras,
  the big four's full names) moved to `data/knowledge/night_shape.json`. A pure move: the twelve 4 h golden nights
  are the same byte for byte (`packages/core/test/nightShapeMove.test.ts`).

## Still open

Small or medium, not started or partly done:
- Compose clock: a start-time field in Compose and clock times on the tanda cards (the Booth's clock and
  `nightEnd.ts` already do the arithmetic). Medium.
- Print/PDF set list: in progress in another worktree.
- Rule tables still in code, not in `data/knowledge/`: `rules.ts` (CORPUS_CAPS, OPENERS and the per-orchestra
  weight tables, CUMPARSITA_CLOSING_YEARS, the canon singer families), `strict.ts` (the canon chairs with their
  singers), `energy.ts` (four late-recording energy exceptions), and the single-orchestra conditions for D'Arienzo
  and Pugliese inside `compose.ts`, `tanda.ts`, `repair.ts`, `score.ts` and `vmRepeat.ts`. The first three are tables
  and can move the same way (same order, digest test); the conditions are rules written around one orchestra and
  need a design (a named role per orchestra in the profiles) before they can be data.
- Spotify ids for 99.5 % of the golden set: needs the owner's Spotify credentials to re-measure.
- App Store listing live: waits for Apple's review.

Large, each with its one-line plan:
- Serato `.crate`, VirtualDJ `.vdjfolder`, Engine DJ: one binary/XML writer per app under
  `packages/core/src/export/`, each with a round-trip test against a file written by the app itself.
- Apple Music and TIDAL resolvers: a MusicKit and a TIDAL API client behind the `Resolved` interface, BYOK
  developer tokens, the same match-and-verify ladder as Deezer.
- Transfer-tier tagging: a label/album pattern table in `data/knowledge/` → `transferTier` per side in the index,
  then the rule "never tier 4 in a peak" with its invariant.
- Web offline (PWA): a service worker for the shell and the index in IndexedDB; the apps already run offline.
- El Recodo / tango.info import: parse a pasted link into sides and resolve them like an imported playlist.
- Two-axis energy (drive and weight): new fields in the profiles and the arc targets; touches every musical rule,
  so it needs its own round with the benchmark re-baselined.
- Set trailer (Remotion): a composition in `apps/video` fed by a `.tdjnight` file.
- Room sensor logging and floor-exit rate: needs hardware and field nights.

Not planned: a public set gallery; accounts, password resets or an email service (the account-less sync replaces them).
