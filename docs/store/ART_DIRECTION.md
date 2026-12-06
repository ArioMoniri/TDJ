# Store creative v5: "Edición"

One page. The art direction of every App Store picture T-DJ uploads: the eight-panel screenshot sets, the product
page header and the banners cut from it. Code: `apps/desktop/store/creative/print.ts` (the look), `spec.ts` (words,
shots, sizes), `compose.ts` (drawing and checks). Run: `pnpm store:creative`. History of v1 to v4:
[../design/store-assets.md](../design/store-assets.md).

## Concept

A milonga DJ's night as a **two-colour print job**: a record sleeve, a typed set list, a dance-hall handbill. Tango
has a real print culture (78 rpm labels, Buenos Aires *fileteado* signage, programme cards) and none of it glows.
So: flat inks on warm paper, heavy Didone headlines, condensed labels, a typewriter face for the DJ's own notes,
halftone dots where a shadow or a tint is needed, and the app itself shown as it is. No dancers, no roses, no
bandoneons, no gradients, no glass, no 3D renders, no generated imagery in anything the store shows: the screenshots,
the header images and the app previews are the app and type alone. The videos carry the same look
([docs/VIDEO.md](../VIDEO.md)); only the launch film has three short generated shots (Higgsfield), screened into
halftone and printed in ink, between recordings of the app and never in place of one.

## Colour

Two inks and one paper, as a printer would count them.

| | Value | Use |
|---|---|---|
| Paper | `#E9DECA` (cream `#F6F1E8` on ink) | the warm ground; three of eight panels |
| Ink | `#0B0A10` (text `#15121A`) | the dark ground, headlines on paper, the record |
| Rose | `#C9426A` on paper, `#E0557A` on ink, `#D24E73` as a ground | the brand colour: one accent run per headline, the record label, one full panel (the last) |

## Type (all SIL OFL 1.1, bundled as woff2 in `store/creative/fonts/` with their licence files)

| Role | Face | Why |
|---|---|---|
| Headlines | **Abril Fatface** (TypeTogether; Veronika Burian, José Scaglione) | a fat Didone in the manner of 19th-century posters, the letter of tango sheet music and record labels; co-designed by an Argentine |
| Kickers, folios, decks | **Archivo** variable, width 62 to 125 % (Omnibus-Type, Buenos Aires) | a grotesque drawn for print in Buenos Aires; condensed and wide-tracked for labels, normal for the sentence under a headline |
| Call-outs, the set-list slip | **Chivo Mono** (Omnibus-Type) | the DJ's typed list and pencilled notes |

Inter appears only inside the devices' own status bars. Nothing is fetched at run time.

## Grid

Every panel is a page: a 4.5 to 6 % margin, a folio line with a double rule at the top (`T-DJ / KICKER … Nº n / 8`),
a headline block that is fitted in the page to its box (never below a readable minimum; the run fails instead),
one sentence of deck under it. Three layout families share the system: `portrait` (tall iPhones), `page` (iPad,
iPhone Duo closed) and `wide` (Mac, iPhone Duo open). Each family has eight **different** compositions: device
low and tilted, device hanging from the top, a split ground, a typed slip beside the screen, type only at the
bottom. Tilt never exceeds a few degrees.

## How the panels connect

The set is one sheet cut into eight. Grounds alternate paper, ink, split, paper, ink, paper, ink, rose. Two
pieces of art cross a cut so the swipe pulls: a shellac record sits across panels 1 and 2 (compose the night, then
play it), a rose disc rises across 5 and 6. Panel 4 carries a typed set list with one tanda ringed in rose, the
exact list the app is shown importing. Panel 8 ends on a full rose ground with a round stamp: iPhone, iPad, Mac.

## Devices and captures

Real captures of the bundled app, never mock UI. Devices are drawn flat, front on, in their true proportions:
iPhone 6.9" 440 × 956 pt with a 62 pt display radius and the Dynamic Island; iPad 13" 1032 × 1376 pt, 18 pt; a
laptop with the menu strip and camera housing; the Duo closed and open. Each capture sits exactly on its screen.
Small typed call-outs point at real elements, positioned from coordinates measured at capture time, so a UI change
moves them or drops them, never mislabels.

## Copy

Short, specific, said the way a DJ says it; the Turkish is written, not translated. The first three panels sell
the app alone: *Tonight's milonga, drafted in one tap* · *Then play it from the Booth* · *Hear every transition
before the floor does*. Header: *A milonga, built the way a DJ builds it.* No hype words, no dashes, one accent run
per headline (tested).

## What we studied

Public App Store pages (Flighty, Halide, Things 3, djay, (Not Boring) Weather, Tiimo): devices cropped and tilted
instead of centred, art that spans panels, a strict palette, a display face with character, a different
composition on every panel. What reads as "AI made" is the opposite: centred device, glow, gradient, the same
layout eight times.
