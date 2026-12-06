#!/usr/bin/env bash
# One command for every picture of the listing and the README, from the current UI (`pnpm listing:media`):
#   1. the bundled UI is rebuilt and the store creative is captured and composed (screenshot sets, header images)
#      → apps/desktop/fastlane/{screenshots*,product_page}; the banners are cut from the header → media/
#   2. the web app is built and served, and the README stills are captured → media/readme/*.webp
#   3. build output and the server are removed again
# Flags: --clips also films the README clips, and from the same recordings makes the clips and their GIFs, the README
#        hero (media/readme/hero.*) and the launch film (media/video/launch*.mp4): slow (about an hour on four
#        cores), needs about 8 GB free memory; docs/VIDEO.md describes the pipeline;
#        --store-only / --readme-only run one half. App previews are made by the Store assets workflow
#        (or pnpm --filter @tdj/desktop store:creative --previews=iphone,ipad,mac).
# Nothing is uploaded anywhere. Chromium: $CHROMIUM or /opt/pw-browsers/chromium.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT_MEDIA:-3947}"
store=1; readme=1; clips=0
for a in "$@"; do
  case "$a" in
    --clips) clips=1 ;;
    --store-only) readme=0 ;;
    --readme-only) store=0 ;;
    *) echo "unknown option $a" >&2; exit 2 ;;
  esac
done

server=""
cleanup() {
  # the server runs in its own process group (pnpm → next → next-server): the whole group goes
  if [ -n "$server" ]; then kill -- "-$server" 2>/dev/null || kill "$server" 2>/dev/null || true; fi
  rm -rf apps/desktop/store/out apps/desktop/ui/dist apps/.tdj-app-ui apps/web/.next apps/video/public/raw
  rm -f apps/desktop/fastlane/store-creative.html
}
trap cleanup EXIT

if [ "$store" = 1 ]; then
  log="$(mktemp)"
  pnpm --filter @tdj/desktop store:creative --no-previews 2>&1 | tee "$log"
  # a step that timed out means a screen did not load (an error page would be photographed): stop before composing more
  if grep -q "skipped (" "$log"; then
    echo "listing media: a capture step was skipped (see above); the images are not to be committed" >&2
    exit 1
  fi
  pnpm --filter @tdj/desktop store:banner
  pnpm --filter @tdj/desktop exec vitest run test/creative.test.ts test/metadata.test.ts
fi

if [ "$readme" = 1 ]; then
  pnpm --filter @tdj/web build
  setsid pnpm --filter @tdj/web exec next start -p "$PORT" >/dev/null 2>&1 &
  server=$!
  for _ in $(seq 1 60); do
    if curl -sf -o /dev/null "http://localhost:$PORT/"; then break; fi
    sleep 1
  done
  if [ "$clips" = 1 ]; then
    TDJ_URL="http://localhost:$PORT" pnpm --filter @tdj/web media
    TDJ_URL="http://localhost:$PORT" pnpm --filter @tdj/web media:hero
    pnpm video
  else
    TDJ_URL="http://localhost:$PORT" pnpm --filter @tdj/web media --skip=clips,render
  fi
  node scripts/check-readme.mjs
fi
echo "listing media done: review apps/desktop/fastlane/screenshots*/, media/readme/ and media/video/, then commit"
