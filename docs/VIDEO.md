# Video

Every moving picture of T-DJ is made in this repository, in the print look of the store creative
([docs/store/ART_DIRECTION.md](store/ART_DIRECTION.md): paper, ink and rose, halftone dots, Abril Fatface, Archivo
and Chivo Mono, flat devices). There are three kinds, and one rule for all of them: **the app on screen is a real
recording of the app**. Nothing stands in for a screen.

| | Files | Size and length | Made by |
|---|---|---|---|
| Launch film | `media/video/launch.mp4`, `launch-vertical.mp4`, `launch.jpg` | 1920 × 1080 and 1080 × 1920, 30 fps, about 43 s | `pnpm video` |
| README hero | `media/readme/hero.{gif,mp4,webm}` | 1920 × 1200 master, 30 fps, loops | `pnpm media:hero` |
| README clips | `media/readme/<clip>.{gif,mp4}` (compose, booth, build, search, ai-edit, rooms, share) | 1600 × 1000, 60 fps, 9 to 20 s | `pnpm media` |
| App Store previews | `apps/desktop/fastlane/app_previews*/<locale>/*.mp4` and posters | iPhone 886 × 1920, iPad 1200 × 1600, Mac 1920 × 1080; 30 fps, 15 to 30 s; en-US and tr | `pnpm --filter @tdj/desktop store:creative` |

## One command

```bash
pnpm listing:media --clips      # builds and serves the web app, films everything, renders the README clips and
                                # GIFs, the hero and both cuts of the launch film, then removes what it built
pnpm --filter @tdj/desktop ui && pnpm --filter @tdj/desktop exec tsx store/creative/preview.ts
                                # the app previews alone: films the takes, renders, encodes and checks all six
                                # (--previews=iphone --locales=en-US for one; the Store assets workflow and
                                # `pnpm --filter @tdj/desktop store:creative` make them with the screenshots)
```

A second run makes the same films again from the current UI. The only inputs that are not made again are the three
atmospheric shots in `apps/video/public/atmos/` (see below), which are committed.

The steps one at a time, with the web app served (`pnpm --filter @tdj/web build && pnpm --filter @tdj/web exec next
start -p 3947`):

```bash
TDJ_URL=http://localhost:3947 pnpm media --skip=stills   # film the seven clips, render them and their GIFs
TDJ_URL=http://localhost:3947 pnpm media:hero            # film and render the hero, point the README at it
pnpm video                                               # the launch film, from the recordings just made
pnpm video --only=vertical                               # one cut
```

Do not run a capture and a render at the same time on a small machine: the recorder's browser is closed when
memory runs short. Chromium is `$CHROMIUM` or `/opt/pw-browsers/chromium`; never `playwright install` in a cloud
session.

## How a recording becomes a film (Recordly-style, made here)

The polish is the kind Screen Studio and the open-source Recordly add to a screen recording: automatic zooms on
what the hand is doing, a drawn cursor on a smoothed path, click ripples, motion blur while the camera moves, and
the recording inset on a padded background with rounded corners and a soft shadow. None of their code is used;
the pipeline is ours:

1. **Capture** (`apps/web/scripts/media/recorder.ts`; for the previews `apps/desktop/store/creative/record.ts`).
   Playwright drives the real app. Frames come from the CDP screencast at 2× pixels while the page's clocks run
   four times slow, so the film is 60 fps of real motion. Every move is an eased glide to the control. Beside
   `raw/<name>.mp4` the recorder writes `raw/<name>.json`, the **event track**: the cursor's path, and every
   `click`, `tap`, `scroll` and `key` with its time and place, plus the waits to play back fast (`cuts`).
2. **Plan** (`apps/video/src/edicion/track.ts → autoFocus`). Events within 1.7 s of each other are one stretch of
   activity: the camera eases in on it (1.6 to 2×) a moment before the first event, follows the latest one, holds a
   beat after the last and eases out. A scroll is read wide.
3. **Draw** (`apps/video/src/edicion/Recording.tsx`). The camera is a critically damped spring simulated from the
   first frame, so any frame is the same in every render. The picture is blurred in proportion to the camera's
   speed. The cursor (or the touch dot) and its ripples are drawn over the footage; waits are compressed.
4. **Print** (`apps/video/src/edicion/`). `Page.tsx` lays out the folio line, a fitted headline, the deck and the
   device (`Device.tsx`: phone, tablet, laptop, or a plain rounded window with a soft shadow); `Print.tsx` has the
   halftone, the record and the grain; `ink.ts`, `geometry.ts` and `layout.ts` hold the same numbers as the store
   creative (`apps/desktop/test/creative.test.ts` keeps the two together).

Compositions (`apps/video/src/Root.tsx`): `Clip`, `Hero`, `Launch`, `LaunchVertical`, `StorePreview`.
`pnpm --filter @tdj/video dev` opens Remotion Studio on them (the recordings must be in `apps/video/public/raw`).

## The launch film

Ten pages, about 43 s: an opening page, Compose, the Booth, a transition, Build by hand, Library search, Rooms on
two screens, and the lockup. Seven of them are recordings of the app on a flat device. Three short pages between
them carry **generated atmosphere**: a record under a needle, hands on a mixer, a dance floor seen from the knees
down (made once with Higgsfield, 5 s each, 105 credits in all; no person who can be recognised, no words, no
marks). They are never shown as footage: `edicion/Graded.tsx` screens every frame into halftone dots and prints it
in ink on the paper, so they sit in the same print job as the type. They frame the recordings and never replace a
screen. The trimmed clips are committed (`apps/video/public/atmos/*.mp4`, about 2 MB together) and nothing in the
pipeline calls Higgsfield.

The sound is the store previews' synthesised bed (`apps/desktop/store/creative/audio.ts`); no recorded music.

## README media

GitHub shows a GIF inline and nothing else that moves, so each clip is an MP4 (60 fps, 1 to 3 MB) and a GIF beside
it (840 px, 720 for the longest two, under 8 MB; `pnpm readme:check` enforces it), and the README links the GIF to the MP4. Clips and the
hero are real captures; the launch film is linked, not embedded.

## App Store previews

Apple's rule is the app itself in use, so a preview has **no generated footage and no art behind the device**:
only paper or ink, the folio line, one headline a chapter, and the recording on the device it was taken for. Five
chapters (Compose, the Booth, a transition, Build by hand, Song DNA) between the lockup on paper and the lockup on
rose, filmed from the bundled app UI with the native side mocked, in English and in Turkish. A chapter lasts as long
as its take, between 3 s and the most `spec.ts → PREVIEW_CHAPTERS` gives it, which keeps every preview inside
15 to 30 s. The delivery encode (H.264 High 4.0, 30 fps, AAC stereo) and the check against Apple's rules are in
`apps/desktop/store/creative/preview.ts`.

## Where it renders

On the machine that runs the command: a four-core cloud session renders everything in about an hour (Remotion at
concurrency 2). For a machine that cannot, the **Media videos** workflow (`.github/workflows/media-videos.yml`,
run by hand) does the same on a GitHub runner and uploads the films as an artifact to review and commit; the app
previews already render on a runner in **Store assets**. Remotion Lambda is not set up and is not needed at these
lengths.
