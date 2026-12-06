# DJ walkthrough, 2026-12-05

Branch claude/admiring-curie-npzd0m at e72a968, production build (next build, next start), driven with Playwright Chromium as a DJ who never read the docs. Profiles: iPhone 15 Pro (390 px), iPad Pro 11 portrait and landscape, desktop 1000x800 and 1440x900, light and dark, English and Turkish, deviceScaleFactor 2.

How to read this: every item was reproduced. Items are ranked by how much they would hurt during a live night. Screenshots are in the session scratchpad (not in the repo, and the folder is temporary); each path is given in full.

Limits of this run:
- The Booth was played in Rehearsal (30 s clips) with the preview audio mocked. No real Spotify, YouTube, Dropbox or Google account was used, so every Connections flow was followed up to the point where a real login starts.
- The sandbox blocks Deezer and MusicBrainz, so their "Offline" state (item 31) may be caused by the sandbox.
- Not exercised: the Booth Night menu actions Load a night, Import and Reset the night (only the menu itself and the Close-the-night prompt while playing were opened), the headphones cue with a second device, joining a room from a second browser, the second tap of Play now.

## Findings

### Could interrupt or damage the music in the room

1. **major** · desktop 1440, dark, English · Booth
   - Steps: open the example night, Play in the Booth, Start, wait for a song to play, click the Pause button once.
   - Expected: the same protection as Next and Previous (arm, then second tap or hold), because Settings → Booth says "Confirm actions that change the song" and Space on the keyboard does ask.
   - Happened: the room goes silent on one click (state changes to paused at once). Space on the same screen shows "Tap again or hold to confirm". The Settings text does not list Pause as an exception.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/14-pause-click-d1440-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/12-space-d1440-dark.png

2. **major** · desktop 1440, dark, English · Booth, Swap while a song plays
   - Steps: Booth playing a Di Sarli / Rufino tanda, open Swap on the current song.
   - Expected: songs that fit this tanda first (same orchestra, singer, years).
   - Happened: the list starts with songs of other orchestras; the first row is D'Arienzo "Dime, mi Amor". One hurried tap puts a rule-breaking song into the tanda that is on the floor. There is no "fits this tanda" group.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/13-swap-playing-d1440-dark.png

3. **major** · desktop 1440, dark, English · Compose, AI edit
   - Steps: open the example night, lock tanda 2, type "Swap the last song of tanda 2" in the AI edit field, send.
   - Expected: a refusal or a question, because the tanda is locked.
   - Happened: the locked tanda was changed (Tabaco replaced by Marión) with no warning. A lock that does not hold cannot be trusted before a night.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/06-locked-d1440-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/06-ai-result-d1440-dark.png

4. **major** · desktop 1440, light, English · Build by hand → Use this night
   - Steps: Build by hand, leave "Opening: La Cumparsita" and "Closing: La Cumparsita" switched on, add two tandas, press Use this night.
   - Expected: the same night in Compose, with opening, closing and cortinas.
   - Happened: Build says "24 of 240 min"; Compose shows "20 min, plays 20:50", no OPENING or CLOSING row and no cortina rows. Tanda 2 is 10:36 in Build and 10:34 in Compose.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/29-build-2tandas-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/28-build-used-d1440-light.png

5. **major** · desktop 1440, light, English · Compose a new night while the example is open
   - Steps: open the example night, open the setup, choose 2 h, Single peak, Matched cortinas, Golden Age extended, compose.
   - Expected: a new night from my settings.
   - Happened: the new night reuses the example's hand-picked tandas ("8 locked tandas stay on recompose") and its Turkish cortinas. I asked for matched cortinas and got someone else's night cut to 2 h.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/18-composed-2h-d1440-light.png

6. **major** · desktop 1440, light, English · Import, pasted list
   - Steps: Import, paste 17 lines "Orchestra – Title" with two cortina lines ("Edith Piaf – La vie en rose", "Mina – Tintarella di luna") and no blank lines, import.
   - Expected: the two cortinas recognised as cortinas, the three Tanturi valses kept as one tanda, a clear warning for the song that was not found.
   - Happened: both cortinas became one-song "tango" tandas; the Tanturi vals tanda was split in three and "Recuerdo" matched a 1942 tango; the unknown song stays as "Tanda 9 · Unknown" with no warning; ten "important" suggestions ask to add cortinas. Text errors in the same result: "1941–1941", "Tanda 2 has 1 songs", "1 suggestions", "0 h 44 min".
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/21-import-result-text-d1440-light.png

7. **major** · iPhone, light, English · Import, file
   - Steps: Import the M3U file with a tango, a vals and a milonga tanda; open "A better order".
   - Expected: a tango tanda first.
   - Happened: the suggested order opens the night with the vals tanda.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/21-order-file-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/21-import-result-file-phone-light.png

8. **major** · desktop 1000, light, English · Booth set list
   - Steps: play the example night in the Booth at 1000 px wide.
   - Expected: readable titles, or sliding labels.
   - Happened: titles are cut to "La Cu…", "Agua …", "Ahora …", "Adiós, …" and do not slide; the orchestra line is gone; the toast covers "Floor emptied". I cannot tell the songs apart in the list I play from.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-booth-playing-d1000-light.png

9. **major** · desktop 1440, light, English · Build by hand
   - Steps: Build by hand, add two tandas, look at the "Your night" column.
   - Expected: readable titles.
   - Happened: the column collapses; titles show as "M…", "J…", "T…" and the header wraps one word per line.
   - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/29-build-2tandas-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/28-build-fill-d1440-light.png

10. **major** · desktop 1440, light, English · Settings → Connections, Spotify with your own app
    - Steps: type "not-a-client-id" in the Client ID field, then press "Log in with Spotify".
    - Expected: the wrong ID refused, or the login button disabled.
    - Happened: a warning appears but the value is saved, and the login goes to accounts.spotify.com/authorize?client_id=not-a-client-id, where Spotify shows its own error page with no way back.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/25-spotify-bad-id-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/25-spotify-login-d1440-light.png

### Lost state and wrong numbers

11. **major** · desktop 1440, dark, English · Compose, undo after reload
    - Steps: swap a song, reorder, reload the page, press Undo.
    - Expected: the edits can still be undone.
    - Happened: "Nothing to undo". The night is kept, the undo history is not.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/07-undone-d1440-dark.png

12. **major** · desktop 1440, light, English · Import suggestions after reload
    - Steps: import a list, leave some suggestions open, reload.
    - Expected: the remaining suggestions are still there.
    - Happened: the whole suggestions panel is gone. History still says "44 min" while the night is now 53 min, and calls a pasted list "Opened from a file".
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/21-import-result-text-d1440-light.png

13. **minor** · desktop 1440, dark, English · Booth and Compose totals
    - Steps: compose a 4 h night, read the total in Compose, open the Booth, read the totals.
    - Expected: one number for the night and one end time.
    - Happened: Compose "plays 4:01:06"; Booth "Night 4:01:05 music + 4:22 gaps" and "Every song in full: 4:02:23, ends 02:08". Three different lengths, one second apart or more, and it is not said which one the end time uses.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/08-booth-before-start-d1440-dark.png

14. **minor** · iPad portrait, dark, English · Booth
    - Steps: Start the night, look at the status a few seconds later.
    - Expected: on plan.
    - Happened: "3:38 ahead of plan" seconds after the start; the tooltip "Play (space)" stays on screen after the tap; the chips row shows under the control strip; the next-tanda title and the cortina line are cut ("Carlos Di Sarli / Roberto Rufino · 1939–1940" and "then the cortina Cem Karaca – Tamirci Çırağı, which plays 0:26 to 1:07" are wider than their box and do not slide).
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-booth-playing-ipadP-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-booth-empty-ipadP-light.png

15. **minor** · desktop 1440, dark, English · Booth, Find songs
    - Steps: start the rehearsal from the first tango (the opening La Cumparsita is skipped), open Find songs.
    - Expected: the opening La Cumparsita not marked as played.
    - Happened: it is labelled "played". The "Play now" buttons are in different columns from row to row.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/13-fail-play-now-find-d1440-dark.png

16. **minor** · desktop 1440, dark, English · Rule sheet, "Do it as I said"
    - Steps: ask the AI edit for a change that breaks a rule, choose "Do it as I said".
    - Expected: the change, nothing else.
    - Happened: the tanda is also locked ("Your tanda · kept as is") without saying so. The sheet has a disabled "Use suggestion" button with "No suggestion keeps this rule" and three stacked ways to cancel.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/07-rule-sheet-d1440-dark.png

17. **minor** · desktop 1440, light, English · Compose setup summary
    - Steps: choose Golden Age, extended, read the summary bar and the Era select.
    - Expected: the same years in both.
    - Happened: summary "Golden Age, extended 1935–1945", select "(1932–60)". Also "2 h 3 min" in one place and "2 h 03 min" in another; a tooltip covers the La Cumparsita row; a pin icon with a slash has no label.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/17-fail-setup-edit-d1440-light.png

18. **minor** · all viewports, English · Compose, Adjust chips
    - Steps: with a finished night open, tap one Adjust chip ("More energetic", "More vals" and so on).
    - Expected: a preview or a question; this replaces the night.
    - Happened: the night is recomposed at once on one tap (it happened to me by accident). The chips are 32 px high.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/02-featured-top-d1440-light.png

### Text that is cut and does not slide

19. **minor** · iPhone, light and dark, English and Turkish · Compose tanda rows
    - Steps: open the example night, scroll the tandas.
    - Expected: full titles, or sliding labels.
    - Happened: titles cut to "No Me …", "Alma d…", "Al Verla…", "Luna de…", "Me Due…"; the key chip ("Dm · 7A") is drawn over the end of the title; the singers line is cut ("Juan Carlos Casas · A…", 560 px of text in 169 px); "Mixed keys · lively · 124 …"; "Orquesta Típica Ví…". The floating round button covers the "Listen" row.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-featured-tandas-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/02-featured-scroll3-phone-dark.png

20. **minor** · iPhone, light, English and Turkish · Booth Start button
    - Steps: open the Booth with a night loaded, before starting.
    - Expected: the whole label of the main button.
    - Happened: "Start · …" (Turkish "Başlat …"). The headphones chip is cut at the screen edge ("2n…", "2. ci…").
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-booth-empty-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-booth-empty-phone-light-tr.png

21. **minor** · iPhone, light, English and Turkish · page titles
    - Steps: open Build by hand; in Turkish open Build by hand and Import.
    - Happened: "Build by h…", "Kendin oluştur" and "Çalma listesi içe aktar" are cut next to the header buttons.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-build-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-build-phone-light-tr.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-import-phone-light-tr.png

22. **minor** · every viewport · Compose form, Length
    - Steps: first launch, read the Length row.
    - Happened: "4 h · ≈21 tandas" shows as "4 h · ≈…" (131 px of text in 72 px). On the phone the floating "Compose the night" / "Composing…" pill lies over it, and the subtitles of the first-run rows are cut.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/01-first-launch-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/03-composing-phone-light.png

23. **minor** · iPhone, iPad, desktop 1000 · History and Library, example night card
    - Happened: "4 h 37 min · mostly Golden Age 1935–1945 · double peak, Turkish cortin…" is cut (454 px in 292 px) and does not slide.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-history-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-library-ipadP-light.png

24. **minor** · iPhone, light, English · Booth, Find songs sheet
    - Happened: "Ahora No Me …", "T1 · 2 · Ángel D'A…"; the actions are icons without labels.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-find-phone-light.png

25. **minor** · iPad landscape light, desktop 1440 dark · Booth
    - Happened: "Ángel D'Agostino / …", "Carlos Di Sarli / Roberto …". On the phone the toast covers the Booth status row.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-booth-playing-ipadL-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/08-booth-before-start-d1440-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-booth-playing-phone-light.png

26. **polish** · desktop 1440, light · Compose inspector
    - Happened: "2:45 · 1941 · Energy …" and "Leads into … well: lyrical after rh…" are cut. The gap before the year changes with the title length ("Tabaco    1944"). Placeholder tiles say "C" on some rows and "MC" on others.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/02-featured-top-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/06-swap-applied-d1440-dark.png

### Connections: where a DJ gets stuck

27. **major** · desktop 1440, light, English · Settings → Connections, overall
    - Steps: try to connect each service using only the screen.
    - Happened, in the order I got stuck:
      - Spotify appears twice, once with "Log in" and once with "Ready".
      - Dropbox says "Not turned on for this site" in the first list, yet can be connected with my own app key in the second list; nothing points from one to the other.
      - "0 of 5 seats" for Spotify, with no way to ask for a seat and no name or address of the person to ask.
      - The same person is called "the owner", "the organiser", "site owner" and "the person who runs this T-DJ site".
      - "How to turn it on" and "Full guide" open developer files on GitHub (DEPLOY.md, CONNECTORS.md).
      - Google Drive "set up your own" mentions the "bundle ID below" and "Copy the Client ID here", and there is no such field.
      - Two different step lists for your own Spotify app.
      - Musixmatch and Genius have a key field and no link to the page where a key is made.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/23-connections-full-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/24-conn-16-d1440-light.png

28. **minor** · desktop 1440, light, English · Connections wording
    - Happened: words a DJ does not know, with no explanation: KEYLESS, ISRC, PKCE, "sealed cookie", "units", "Webhook", "Listen", "side". "TDJ server" on a product called T-DJ.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/23-connections-full-d1440-light.png

29. **minor** · desktop 1440, light, English · Sync codes
    - Steps: Settings, start a sync code; read the instructions.
    - Happened: the text says "Settings → Sync → Join with a code" but it is under Library & Data. The text shows a file name, "(docs/SELF_DEPLOY.md)".
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/27-sync-started-d1440-light.png

30. **minor** · desktop 1440, light, English · Settings search
    - Steps: search "gap between songs", "pause", "crossfade", "sync", "backup", "keybord", "tap twice".
    - Expected: the setting I mean, typos forgiven as in the Library search.
    - Happened: "gap between songs" and "pause" give only "Gaps" (silence trimming); "crossfade" gives templates; "sync" does not put Sync first; "backup", "keybord" and "tap twice" give nothing. General stays highlighted while the results come from another category.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/22-search-gap-between-songs-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/22-search-keybord-d1440-light.png

31. **minor** · desktop 1440, light, English · Deezer and MusicBrainz
    - Happened: "Built in" in the list, "Offline / Check again" in the sheet, "Ready" lower on the same page. The sandbox blocks both services, so only the three different words on one page are reported.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/24-conn-16-d1440-light.png

### Turkish

32. **minor** · iPhone, light, Turkish · Settings → Gece kuralları
    - Steps: first launch in Turkish, Settings, Gece kuralları, scroll to "Yalnızca bu gece için istisnalar" and "Sizin övdükleriniz".
    - Happened: the reasons are English: "the songs share context and the dancers are happy", "the most coherent D'Arienzo tanda available", "the DJ keeps these titles although they don't match". "turkish kortinalar (24 seçildi)" is half English and lower case. Under "Sizin övdükleriniz" (what YOU praised) a new user finds an English quote they never wrote: "The 14th Troilo tanda was amazing… Have that also in the learned things." The same quote is there on a first launch in English.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/32-tr-exceptions-phone-light-tr.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/32-tr-praise-phone-light-tr.png

33. **polish** · iPhone, dark, Turkish · upper-case headers
    - Happened: Spanish names get the Turkish dotted İ: "ÁNGEL D'AGOSTİNO", "CARLOS Dİ SARLİ / ROBERTO RUFİ…". "Başlangıç noktası…" is cut in Controls.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-find-phone-dark-tr.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/15-controls-phone-dark-tr.png

### Small targets (under 44 px)

34. **minor** · all viewports
    - Every switch in Settings, Build by hand and Rooms: 55x31.
    - Booth: Scrub toggle 32x32, Mix steppers 47x32.
    - Compose: Regenerate and Export 40 high, Adjust chips 32 high, cohesion badge 88x28, swap-track button 36x36.
    - Sidebar recent nights: action and delete buttons 28x28.
    - Library and Database chips 34 high; Database tabs 28 high.
    - Build by hand: search field 36 high, "More for…" 40x44, drag handle 32x44.
    - Import: "Imported nights are in History" link 182x16. Settings → Audio: "How" link 28x16.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-settings-night-ipadP-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-database-d1000-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/19-sidebar-recent-hover-d1440-light.png

### Wording, data, consistency

35. **minor** · desktop 1440, dark, English · Booth controls
    - Happened: the ending-the-night row and the tanda reactions are icons without labels while playing. The Controls panel has large empty CUE and MIXER cards. The headphones button is called "HEADPHONES Choose", "2nd device" or "Choose" depending on the width. "−13.3 dB" and "– LUFS" are shown with no explanation. The hint for Space says "Tap again or hold" for a key press, and lies over the toast and the Next-tanda card.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/12-controls-d1440-dark.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/12-space-d1440-dark.png

36. **minor** · desktop 1440, dark, English · Swap sheet in Compose
    - Happened: "NOW IN THIS CHAIR"; the header says "this side 165 BPM · −18.3 dB" while the chip on the same song says "83 BPM"; "No other side keeps this tanda valid — Search below" while the search field is above. The sheet opens in 1.2 to 2.3 s.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/07-swap-search-d1440-dark.png

37. **minor** · desktop 1440, English · explanations in Compose
    - Happened: "The early chair (tanda 4) plays 1937–1937 and the summit (tanda 17)…", "Headline marathon DJ", "Enthusiastic amateur", "duration 44 min for a 4 h request". The same cortina is used three times in a 22-tanda night. Composing a 4 h night took 16 s.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/02-featured-top-d1440-light.png

38. **polish** · all · names
    - Happened: "Angel Vargas" without the accent next to "Ángel D'Agostino"; "Jorge Ortíz" (should be Ortiz); "La Ví Llegar" (should be La Vi Llegar); "Adios Buenos Aires" without the accent.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-booth-empty-phone-light.png

39. **polish** · all · product words
    - Happened: "TDJ" in Build by hand ("TDJ suggests what comes next", "Or let TDJ compose…") and "T-DJ" elsewhere. "1 set kept · last 50" in History while everything else says night. "1 RESULTS" in Database. The undo toast "Undid: Your night by hand changed". The entry is "Import a playlist" and the sheet is "Import a night into Compose". History time "composed 09:55 PM" while the Booth clock is 24-hour. The example night is not listed in History. On Rooms at 1000 px the "Import a playlist" card sits directly under the footnote of New room with no gap and no reason to be on that page.
    - Screenshot: /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-build-phone-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/16-history-d1440-light.png, /tmp/claude-0/-home-user-TDJ/73d2c9cf-6bc0-5f5f-b08c-fd038ddd8f72/scratchpad/shots/31-rooms-d1000-dark.png

## What worked well

- Library and Database search: typos ("pugliesse", "di sarly"), missing accents, years, "otv vals"; the query survives a reload.
- Next and Previous in the Booth: arm, then second tap or hold; the mid-tanda warnings are clear.
- Stop and Close the night ask first and offer Undo.
- Dragging the seek bar.
- Rename and delete of nights in the sidebar and in History, with Undo; the "replace the night in the Booth?" question when playing from History.
- The rule sheet explains in plain words which rule breaks and why.
- Sync codes: code and QR, and a wrong code gives "That is not a sync code".
- Rooms: creating a room. YouTube key check.
- The night comes back after a reload.
- No horizontal scroll on any page or viewport; no console errors apart from one 401.
