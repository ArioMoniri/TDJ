# Publishing T-DJ 1.1.0 (iPhone, iPad, Mac): what is left

Checked 2026-12-06 against the read-only **Store status** workflow and Apple's App Store Connect API reference.
Where the listing stands: iOS 1.0.0 and macOS 1.0.0 are both **Pending Developer Release** (approved, manual
release, build 462004). The decision: 1.0.0 is not released; the first public version is **1.1.0** with the new
screenshots and header. Nothing in this document has been run: no workflow was dispatched and nothing was written
to App Store Connect while preparing it.

## The path, in order

1. **Store status** (Actions → Store status → Run workflow). Read-only. Confirms the states below still hold.
2. **Submit for App Review**, dry run: Actions → Submit for App Review → `build` = any number (for example the
   old `462004`), `version` = `1.1.0`, `mac` on, `replace_approved` on, `assets` off, `dry_run` **on**. It prints,
   per platform, the review submission it would cancel, the rename 1.0.0 → 1.1.0, and the age-rating answers it
   would send. It changes nothing.
3. **Release apps** (Actions → Release apps → `targets` = `mas,ios` (add `dmg` for the direct download),
   `channel` = `testflight`). Builds 1.1.0 and uploads both builds to TestFlight under one build number; note it.
4. **Submit for App Review**, for real: `build` = the number from step 3, `version` = `1.1.0`, `mac` on,
   `replace_approved` on, `assets` on, `dry_run` off. One run does all of section A.
5. The browser steps of section B (before step 4 where marked).
6. When Apple approves: release by hand (B6), then `node scripts/release/readme-store-badge.mjs`.

## A. Automated by the workflows

`API` = the App Store Connect API can set it. Everything here uses the repository's existing secrets
(`APP_STORE_CONNECT_*`, `TDJ_REVIEW_*`) and nothing else.

| Field | API | Where it is set | State on 2026-12-06 |
|---|---|---|---|
| Take 1.0.0 back from review (both platforms) | yes: `PATCH /v1/reviewSubmissions/{id}` `canceled: true`; the version becomes Developer Rejected | `scripts/release/replace-approved.mjs` (Submit → `replace_approved`) | to do (step 4). Apple's help lists Pending Developer Release among the states that can be removed from review; whether the API accepts it for an already approved submission is not confirmed until the first real run. If Apple refuses, the run stops and names B1 |
| Version number 1.0.0 → 1.1.0 (same version record) | yes: `PATCH /v1/appStoreVersions/{id}` `versionString` | `replace-approved.mjs` | to do (step 4) |
| Build attached to the version | yes: `PATCH /v1/appStoreVersions/{id}/relationships/build` | `replace-approved.mjs`, then `fastlane ios submit` / `mac submit` | to do (step 4) |
| Export compliance per build | yes: `builds.usesNonExemptEncryption` | `ITSAppUsesNonExemptEncryption = false` in both Info.plists; `review-readiness.mjs` answers it if a build ever arrives unanswered | done by the build |
| Age rating: the classic questions | yes: `ageRatingDeclarations` | `fastlane/metadata/app_rating_config.json` (deliver) | set, 4+ |
| Age rating: `socialMediaAgeRestricted`, `datingAndRelationships`, `sharedLocation` → No | yes | `scripts/release/review-readiness.mjs` (`AGE_RATING_NO`), only while unanswered | two still unanswered; step 4 answers them |
| Age rating: `kidsAgeBand`, `gracRatingClassificationNumber`, `developerAgeRatingInfoUrl` | yes, optional | left empty on purpose (not a Kids app, not a game in Korea, no extra URL) | empty, correct |
| Name, subtitle, description, keywords, promotional text, what's new (en-US, tr) | yes | `fastlane/metadata/<locale>/*.txt` → Store assets (deliver) | set; 1.1.0 texts go up in step 4 |
| Support, marketing and privacy policy URLs | yes | `metadata/<locale>/*_url.txt` | set, both locales |
| Copyright | yes: `appStoreVersions.copyright` | `metadata/copyright.txt` | set |
| Categories (Music, Entertainment) | yes: `appInfos` relationships | `metadata/primary_category.txt`, `secondary_category.txt` | set |
| Content rights | yes: `apps.contentRightsDeclaration` | `SUBMISSION_INFO` in the Fastfile | answered |
| Review notes, "no sign-in required" | yes: `appStoreReviewDetails` | `metadata/review_information/` | set |
| Review contact (name, email, phone) | yes | optional secrets `TDJ_REVIEW_FIRST_NAME`, `_LAST_NAME`, `_EMAIL`, `_PHONE`; never in the repository | already set on both platforms; carried over because the version record is reused |
| Screenshots: iPhone 6.9" (`IPHONE_67` slot) and 6.5", iPad 13" (`IPAD_PRO_3GEN_129` slot), Mac | yes | `fastlane/screenshots*/` → Store assets (deliver, `overwrite_screenshots`) | old set on Apple; new set goes up in step 4 |
| Screenshots: iPhone Duo outer and inner | yes: App Asset Library | `apps/desktop/scripts/asset-library.mjs` | step 4 |
| App previews: iPhone, iPad, Mac | yes | Store assets renders them on the runner and deliver uploads | iOS has three sets; the Mac has none yet; step 4 adds it |
| Product page header and search results image (iOS, iPadOS) | yes: App Asset Library placements `PRODUCT_PAGE_HEADER_ASSET`, `APP_STORE_SEARCH_RESULTS_ASSET` | `asset-library.mjs` after deliver | step 4 |
| Release type: manual, phased | yes: `releaseType`, phased release | `fastlane ios submit` / `mac submit` | step 4 |
| Submit for review | yes: `reviewSubmissions` | `fastlane ios submit` / `mac submit` | step 4 |
| Pricing and availability | yes: `appPriceSchedules`, `appAvailabilities` (v2) | not written by any workflow on purpose: a price and a list of countries are the owner's business decision. Store status prints what is set | set (1.0.0 could not have been approved otherwise); confirm in B4 |

## B. Only you, in the browser

Kept to what Apple offers no API for, what needs your own data, and decisions that are yours.

1. **Only if step 4 says Apple refused the cancel.** App Store Connect → Apps → T-DJ → *App Review* (sidebar,
   under General) → the submission under *Submissions* → **Cancel Submission** → Confirm. Do it for the iOS and the
   macOS submission (platform switch at the top of the sidebar). Or: the version's page → the link in the banner at
   the top that removes the version from review. The version then shows *Developer Rejected*. Run step 4 again; it
   continues from there.
2. **App Privacy (no API).** Apps → T-DJ → *App Privacy* (sidebar, under Trust & Safety). It is already
   published as **Data Not Collected**; open it once and confirm nothing asks to be re-answered for 1.1.0. If it
   does: *Get Started* → "Do you or your third-party partners collect data from this app?" → **No** → Publish.
   Why that stays true with Sync: `apps/desktop/fastlane/app_privacy.md`.
3. **Age rating, the newer questionnaire.** Apps → T-DJ → *App Information* → Age Rating → Edit. The API sets
   what is listed in A. Open it once and check the remaining answers read: user-generated content No, messaging No,
   advertising No, parental controls No, age assurance No, health or wellness No, loot boxes No; AI-generated
   content **Yes** (the optional AI DJ writes text with your own key). Expected rating 4+.
4. **Pricing and Availability.** Apps → T-DJ → *Pricing and Availability* (sidebar, under Monetization). Confirm
   the price is the one you intend (the app has no in-app purchases) and that App Availability lists the countries
   or regions you want, new ones included. The Store status run prints what Apple holds for both.
5. **Review phone number, only if it changed.** The version → *App Review Information* → Contact Information. It
   is set. To have the workflow send it instead, save it as the repository secret `TDJ_REVIEW_PHONE`
   (GitHub → Settings → Secrets and variables → Actions); it is never committed.
6. **Release, after approval.** The version → **Release This Version**, once for iOS and once for macOS. Manual
   release is deliberate, so both platforms and the web deploy go out together. The 7-day phased rollout starts
   then (iOS and Mac auto-updates only; new downloads get 1.1.0 at once).
7. **Optional: Accessibility Nutrition Labels.** Apps → T-DJ → *Accessibility* (sidebar). The API can publish
   them (`accessibilityDeclarations`), but each claim (VoiceOver, Voice Control, Larger Text, Dark Interface,
   Differentiate Without Color, Sufficient Contrast, Reduced Motion) must be true on a real device for every common
   task, so nothing is declared from code. Not required for review.
8. **Look at the result before step 4's review reaches a person**, or right after: the version → *Previews and
   Screenshots* (iPhone 6.9", iPad 13", iPhone Duo, Mac; both languages) and *Product Page Information → Header
   and Search Results → Preview*.

## Export compliance: the answer and why

`ITSAppUsesNonExemptEncryption` = **false** (in `src-tauri/Info.plist` and `Info.ios.plist`), so App Store
Connect asks nothing per build. T-DJ uses only encryption that is exempt from US export documentation: HTTPS
(the operating system's TLS) and, for the optional end-to-end encrypted Sync, the operating system's own WebCrypto
(AES-256-GCM, HKDF, HMAC) to protect the user's own data. It implements no proprietary or non-standard
algorithm and ships no cryptographic library of its own. If the app ever bundled its own crypto code, or used
encryption for something other than authentication and protecting the user's data, the answer would change and a
year-end self-classification report would be due.

## Product page header: what Apple asks (re-read 2026-12-06)

- Header 21:9, **3840 × 1646** PNG, art safe area 1646 × 661 at (1097, 493). Universal 16:9, **5244 × 2950** PNG,
  safe area 1402 × 962 at (1921, 660), usable for the header and for search results. Search results on its own:
  3:2, 1920 × 1280 to 3840 × 2560, JPG or PNG, safe area up to 2168 × 1030 at (836, 765). No transparency. Video
  variants 5 to 30 s.
- For iOS and iPadOS apps, shown on iOS 27 and iPadOS 27 or later. Apple's pages do not list macOS; the workflow
  still offers the image to the Mac version; when Apple's catalogue has no Mac slot it places nothing and says so.
- Uploaded in App Store Connect → Apps → T-DJ → *Asset Library* → + → Upload Creative Assets, or on the version
  page → *Product Page Information* → *Header and Search Results*; or through the API's App Asset Library, which is
  what `asset-library.mjs` does. fastlane deliver cannot place it. A header can also be submitted on its own for a
  released version from the web UI.
- Sources: App Store Connect Help → Reference → App information → *Creative assets specifications*; Manage app
  information → *Manage your App Store assets*; App Store Connect API → *App Asset Library*.

## Not verified until the first real run

- The API cancel of an already approved submission (A, first row).
- Renaming a version whose attached build is 1.0.0: the script renames, then attaches the 1.1.0 build. If Apple
  wants the old build detached first, the run stops with Apple's message and changes nothing further.
- "What's New" on a version that has never been public: Apple does not show it for a first release; deliver has
  uploaded the same files for 1.0.0 without complaint.
