/**
 * Store creative v2: every App Store image and video T-DJ uploads, from one command (`pnpm store:creative`).
 * What is made, at which exact pixel sizes, with which words. Design notes: docs/store/ART_DIRECTION.md (history: docs/design/store-assets.md).
 *
 *   capture devices  the bundled app UI at a device's own CSS size (capture.ts)
 *   screenshot sets  8 panels per display, one continuous panorama per set (compose.ts)
 *   header assets    the product page's Header and Search Results images (compose.ts → headers)
 *   app previews     15–30 s H.264 videos with a poster frame (preview.ts, Remotion: apps/video/src/StorePreview.tsx)
 */
import type { Step } from "../scenes";

export type Locale = "en-US" | "tr";
export const LOCALES: Locale[] = ["en-US", "tr"];

/* ------------------------------------------------------------------ capture devices */

export type CaptureId = "phone" | "tablet" | "mac" | "duoOuter" | "duoInner";

export interface CaptureDevice {
  /** CSS viewport and device pixel ratio */
  width: number;
  height: number;
  scale: number;
  /** what the Tauri mock reports (one iOS binary says "ipados") */
  native: "macos" | "ipados";
  touch: boolean;
  /** user agent family (phone/tablet), none on the Mac */
  ua?: "phone" | "tablet";
  /** safe-area insets in CSS px, emulated in the capture (Emulation.setSafeAreaInsetsOverride) */
  safe: { top: number; bottom: number; left: number; right: number };
}

/**
 * iPhone Duo (2026-10, iOS 27.1): Apple's screenshot sizes are 1398 × 2034 (outer display) and 2007 × 2853 (inner
 * display, or 2853 × 2007 open like a book). Apple publishes no point sizes; both are taken at 3x (466 × 678 pt
 * folded, 951 × 669 pt open), which multiplies to the exact upload sizes. Open, the fold runs down the middle of the
 * inner display, so the inner set is landscape (the book pose; the inner display ignores supported orientations). Built with the 27.1 SDK the app runs edge to edge: the outer display keeps a camera region
 * at the top, the inner display moves the status bar into a vertical bar on the trailing edge (insets "on opposite
 * sides are not equal"). The insets here are estimates until Device Hub's iPhone Duo simulator confirms them
 * (docs/RELEASING.md → iPhone Duo).
 */
export const CAPTURE: Record<CaptureId, CaptureDevice> = {
  phone: {
    width: 440,
    height: 956,
    scale: 3,
    native: "ipados",
    touch: true,
    ua: "phone",
    safe: { top: 62, bottom: 34, left: 0, right: 0 },
  },
  tablet: {
    width: 1032,
    height: 1376,
    scale: 2,
    native: "ipados",
    touch: true,
    ua: "tablet",
    safe: { top: 24, bottom: 20, left: 0, right: 0 },
  },
  mac: {
    width: 1440,
    height: 900,
    scale: 2,
    native: "macos",
    touch: false,
    safe: { top: 0, bottom: 0, left: 0, right: 0 },
  },
  duoOuter: {
    width: 466,
    height: 678,
    scale: 3,
    native: "ipados",
    touch: true,
    ua: "phone",
    safe: { top: 44, bottom: 20, left: 0, right: 0 },
  },
  duoInner: {
    width: 951,
    height: 669,
    scale: 3,
    native: "ipados",
    touch: true,
    ua: "tablet",
    safe: { top: 0, bottom: 20, left: 0, right: 28 },
  },
};

/* ------------------------------------------------------------------ screenshot sets */

export type SetId =
  | "iphone69"
  | "iphone65"
  | "ipad13"
  | "ipad129"
  | "mac"
  | "mac2560"
  | "duoOuter"
  | "duoInner";

export type Frame = "phone" | "tablet" | "laptop" | "duoOuter" | "duoInner";

export interface ShotSet {
  label: string;
  /** exact App Store Connect size */
  out: { width: number; height: number };
  capture: CaptureId;
  frame: Frame;
  /** where fastlane deliver reads it (relative to apps/desktop/fastlane); null: uploaded by hand (docs/RELEASING.md) */
  dir: string;
  /** deliver can upload this set (it knows the display type from the size) */
  deliver: boolean;
}

// Apple "Screenshot specifications" (checked 2026-11-16). One App Store Connect slot takes up to ten images, so the
// fallback sizes of a slot (6.5", 12.9", Mac 2560) live in their own folders and go up only on request.
export const SETS: Record<SetId, ShotSet> = {
  iphone69: {
    label: 'iPhone 6.9"',
    out: { width: 1320, height: 2868 },
    capture: "phone",
    frame: "phone",
    dir: "screenshots",
    deliver: true,
  },
  iphone65: {
    label: 'iPhone 6.5"',
    out: { width: 1284, height: 2778 },
    capture: "phone",
    frame: "phone",
    dir: "screenshots",
    deliver: true,
  },
  ipad13: {
    label: 'iPad 13"',
    out: { width: 2064, height: 2752 },
    capture: "tablet",
    frame: "tablet",
    dir: "screenshots",
    deliver: true,
  },
  ipad129: {
    label: 'iPad 12.9"',
    out: { width: 2048, height: 2732 },
    capture: "tablet",
    frame: "tablet",
    dir: "screenshots_ipad129",
    deliver: true,
  },
  mac: {
    label: "Mac 2880",
    out: { width: 2880, height: 1800 },
    capture: "mac",
    frame: "laptop",
    dir: "screenshots_mac",
    deliver: true,
  },
  mac2560: {
    label: "Mac 2560",
    out: { width: 2560, height: 1600 },
    capture: "mac",
    frame: "laptop",
    dir: "screenshots_mac2560",
    deliver: true,
  },
  duoOuter: {
    label: "iPhone Duo, outer",
    out: { width: 1398, height: 2034 },
    capture: "duoOuter",
    frame: "duoOuter",
    dir: "screenshots_duo",
    deliver: false,
  },
  duoInner: {
    label: "iPhone Duo, inner",
    out: { width: 2853, height: 2007 },
    capture: "duoInner",
    frame: "duoInner",
    dir: "screenshots_duo",
    deliver: false,
  },
};
export const SET_IDS = Object.keys(SETS) as SetId[];

/* ------------------------------------------------------------------ shots (raw captures) */

export interface Shot {
  id: string;
  path: string;
  steps?: Step[];
  stepsFor?: Partial<Record<CaptureId, Step[]>>;
  dark?: boolean;
  /** a full-page capture too (the previews pan down it) */
  full?: boolean;
  /** two DJs in one room: the capture runs a linked TDJ server in memory (rooms.ts) */
  room?: "host" | "guest";
  /** details a panel's call-outs point at: name → selector; the capture writes each one's rectangle (CSS px) into
   * <shot>.json beside the picture, so a call-out follows its detail when the UI moves and goes when it is gone */
  anchors?: Record<string, string>;
}

const T = (id: string) => `[data-testid="${id}"]`;
const featured: Step[] = [{ waitFor: "#result" }, { wait: 1500 }];
const booth: Step[] = [
  ...featured,
  { click: T("play-the-night") },
  { waitFor: T("booth-now-title") },
  { waitFor: `${T("booth-ttc")}:not([data-resolving="1"])`, optional: true },
  { wait: 1000 },
];
const foldSidebar: Step = { click: T("sidebar-hide"), optional: true };
const playing: Step[] = [
  ...booth,
  foldSidebar,
  { click: T("booth-start") },
  { waitFor: T("booth-pause"), optional: true },
  { wait: 2500 },
];

const phoneSetList: Step[] = [
  { click: T("booth-more") },
  { waitFor: T("booth-menu") },
  { wait: 900 },
  { tap: `${T("booth-menu")} ${T("booth-set-open")}` },
  { wait: 900 },
];
const transitionSheet: Step[] = [
  { wait: 800 },
  { scroll: `${T("booth-gap")} >> nth=3`, block: "center" },
  { click: `${T("booth-gap")} >> nth=3` },
  { waitFor: T("booth-transition-sheet") },
  { click: `${T("booth-transition-sheet")} ${T("booth-tr-preset-fade")}` },
  { wait: 1500 },
];

/**
 * The night the "review" shot imports: a DJ's set list as plain text, with what a review should catch (a milonga
 * inside a tango tanda, a missing cortina, two tandas with no tango between them).
 */
export const IMPORT_LIST = [
  "Bahía Blanca – Carlos Di Sarli",
  "Organito de la tarde – Carlos Di Sarli",
  "El ingeniero – Carlos Di Sarli",
  "Champagne tango – Carlos Di Sarli",
  "Cortina",
  "El flete – Juan D'Arienzo",
  "La puñalada – Juan D'Arienzo",
  "Pensalo bien – Juan D'Arienzo",
  "Paciencia – Juan D'Arienzo",
  "",
  "Lágrimas y sonrisas – Rodolfo Biagi",
  "Viejo portón – Rodolfo Biagi",
  "Paloma – Rodolfo Biagi",
  "Cortina",
  "Milonga sentimental – Francisco Canaro",
  "Milonga criolla – Francisco Canaro",
  "Silueta porteña – Francisco Canaro",
  "Cortina",
  "Toda mi vida – Aníbal Troilo",
  "Te aconsejo que me olvides – Aníbal Troilo",
  "Pa' que bailen los muchachos – Aníbal Troilo",
  "En esta tarde gris – Aníbal Troilo",
  "Cortina",
  "La yumba – Osvaldo Pugliese",
  "Recuerdo – Osvaldo Pugliese",
  "Gallo ciego – Osvaldo Pugliese",
  "Cortina",
  "La cumparsita – Juan D'Arienzo",
].join("\n");

export const SHOTS: Shot[] = [
  {
    id: "compose",
    path: "/?featured=golden-double-peak",
    steps: [...featured, { scroll: "#result", block: "start" }, { scrollBy: -40 }, { wait: 3000 }],
    full: true,
    anchors: { score: T("score-value"), arc: T("energy-path") },
  },
  {
    id: "booth",
    path: "/?featured=golden-double-peak",
    dark: true,
    steps: playing,
    anchors: { ttc: T("booth-ttc") },
  },
  {
    id: "transition",
    path: "/?featured=golden-double-peak",
    dark: true,
    steps: [...booth, foldSidebar, { click: T("booth-set-open"), optional: true }, ...transitionSheet],
    // a phone's bar keeps the transport: the set list is in its ••• menu
    stepsFor: {
      phone: [...booth, ...phoneSetList, ...transitionSheet],
      duoOuter: [...booth, ...phoneSetList, ...transitionSheet],
    },
    anchors: { audition: `${T("booth-transition-sheet")} ${T("booth-tr-audition")}` },
  },
  {
    id: "build",
    path: "/build",
    steps: [
      { waitFor: T("build-guide") },
      { wait: 1500 },
      { click: T("build-fix") },
      { wait: 2500 },
      { click: `${T("rule-sheet")} ${T("rule-as-said")}`, optional: true },
      { scrollTop: true },
      { wait: 1500 },
    ],
  },
  {
    id: "dna",
    path: "/library",
    steps: [
      { wait: 1500 },
      { fill: "#library-search", text: "malena demare" },
      { wait: 1800 },
      { blur: true },
      { click: `${T("library-row")} ${T("song-info")}` },
      { waitFor: T("song-details-sheet") },
      { click: T("song-dna-link") },
      { waitFor: T("dna-title") },
      { wait: 1500 },
      { scrollTop: true },
      { wait: 1000 },
    ],
  },
  {
    id: "song",
    path: "/library",
    steps: [
      { wait: 1500 },
      { fill: "#library-search", text: "malena demare" },
      { wait: 1800 },
      { blur: true },
      { click: `${T("library-row")} ${T("song-info")}` },
      { waitFor: T("song-details-sheet") },
      { wait: 2500 },
    ],
  },
  {
    id: "nowplaying",
    path: "/?featured=golden-double-peak",
    dark: true,
    steps: [...playing, { click: T("booth-now-full") }, { waitFor: T("now-view") }, { wait: 2500 }],
  },
  { id: "rooms", path: "/rooms", room: "host" },
  { id: "rooms-guest", path: "/rooms", room: "guest" },
  {
    // the dancers' Floor screen (components/floor/FloorScreen.tsx), as Now playing's Floor mode shows it: the
    // orchestra, Song k of n, the strip, at most two lines of lyrics
    id: "floor",
    path: "/?featured=golden-double-peak",
    dark: true,
    steps: [
      ...playing,
      { click: T("booth-now-full") },
      { waitFor: T("now-view") },
      { click: `${T("now-view")} button${T("now-floor")}` },
      { waitFor: `${T("now-floor-mode")} ${T("floor-screen")}` },
      { waitFor: T("floor-song-of"), optional: true },
      { wait: 2500 },
    ],
  },
  {
    id: "library",
    path: "/library",
    steps: [{ wait: 2500 }],
  },
  { id: "import", path: "/import", steps: [{ wait: 2500 }] },
  {
    // Import a night (components/importNight): a pasted list is matched on the device, opens in Compose and the
    // engine's review of it shows (ReviewPanel). No account and no network: the list below is the whole input.
    id: "review",
    path: "/",
    steps: [
      { wait: 1500 },
      { click: T("first-run-import") },
      { waitFor: T("import-night-text") },
      { wait: 600 },
      { tap: T("import-night-text") },
      { fill: T("import-night-text-field"), text: IMPORT_LIST },
      { blur: true },
      { tap: "#import-night-text-go" },
      { waitFor: T("review-panel") },
      { wait: 2500 },
      { scroll: T("review-panel"), block: "start" },
      { scrollBy: -150 },
      { wait: 1200 },
    ],
  },
  {
    // Settings in categories with one search (components/settings/SettingsShell.tsx)
    id: "settings",
    path: "/settings",
    steps: [{ waitFor: T("settings") }, { wait: 2000 }],
  },
];

/* ------------------------------------------------------------------ panels */

/** Words in both languages. A headline's accent words are starred (`*second opinion.*`); `\n` forces a line. */
export type Headline = Record<Locale, string>;

export interface Panel {
  id: string;
  shot: string;
  /** the screen's own name, on the folio line */
  kicker: Headline;
  /** the claim, in the display face: short, specific, the way a DJ would say it */
  headline: Headline;
  /** one sentence of fact under it, in the label face */
  deck: Headline;
}

// The deck (docs/store/ART_DIRECTION.md → Copy): the first three panels sell the app on their own, because they are
// what search results show: the night drafted in one tap, played from the Booth, every transition heard first. Then
// one feature a panel, and a closer that says what the app does not do. The Turkish is written, not translated: it
// uses the app's own Turkish names (Kabin, Pist, Gece oluştur) and addresses the DJ as "siz", as the app does.
// Every screen is one the app shows on its own device with no account and no server.
export const PANELS: Panel[] = [
  {
    id: "01_compose",
    shot: "compose",
    kicker: { "en-US": "Compose", tr: "Gece oluştur" },
    headline: {
      "en-US": "Tonight's *milonga,* drafted in one tap.",
      tr: "Bu gecenin *milongası* tek dokunuşla hazır.",
    },
    deck: {
      "en-US": "Tandas, cortinas and an energy arc, from 19,000 recordings inside the app.",
      tr: "Tandalar, kortinalar ve enerji eğrisi; uygulamanın içindeki 19.000 kayıttan.",
    },
  },
  {
    id: "02_booth",
    shot: "booth",
    kicker: { "en-US": "The Booth", tr: "Kabin" },
    headline: { "en-US": "Then play it from *the Booth.*", tr: "Sonra *Kabin'den* çalın." },
    deck: {
      "en-US": "The gap between two songs follows the real silence at the end of the recording.",
      tr: "İki şarkı arasındaki boşluk, kaydın sonundaki gerçek sessizliğe göre ölçülür.",
    },
  },
  {
    id: "03_transition",
    shot: "transition",
    kicker: { "en-US": "Transitions", tr: "Geçişler" },
    headline: {
      "en-US": "Hear every transition *before the floor does.*",
      tr: "Her geçişi *pistten önce* siz duyun.",
    },
    deck: {
      "en-US": "A fade, a blend or a clean gap, set by hand and auditioned on the spot.",
      tr: "Fade, blend ya da temiz bir boşluk: elle ayarlayın, yerinde dinleyin.",
    },
  },
  {
    id: "04_import",
    shot: "review",
    kicker: { "en-US": "Import a night", tr: "Bir gece içe aktar" },
    headline: {
      "en-US": "Paste a set list. Get a *second opinion.*",
      tr: "Set listenizi yapıştırın, *ikinci bir göz* baksın.",
    },
    deck: {
      "en-US": "A milonga inside a tango tanda, a missing cortina: found, each with a fix.",
      tr: "Tango tandasına karışmış bir milonga, unutulmuş bir kortina: bulur, düzeltmesini önerir.",
    },
  },
  {
    id: "05_dna",
    shot: "dna",
    kicker: { "en-US": "Song DNA", tr: "Şarkı DNA'sı" },
    headline: { "en-US": "Which Malena? *All of them.*", tr: "Hangi Malena? *Hepsi.*" },
    deck: {
      "en-US": "Every recording of a song, orchestra by orchestra, year by year.",
      tr: "Bir şarkının bütün kayıtları; orkestra orkestra, yıl yıl.",
    },
  },
  {
    id: "06_build",
    shot: "build",
    kicker: { "en-US": "Build by hand", tr: "Kendin oluştur" },
    headline: {
      "en-US": "Build it by hand. *The checklist* keeps count.",
      tr: "Geceyi elle kurun. Hesabı *liste* tutar.",
    },
    deck: {
      "en-US": "Length, the big four, the arc, the TTVTTM cycle and the cortinas.",
      tr: "Süre, dört büyük orkestra, enerji eğrisi, TTVTTM döngüsü ve kortinalar.",
    },
  },
  {
    id: "07_floor",
    shot: "floor",
    kicker: { "en-US": "Floor screen", tr: "Pist ekranı" },
    headline: { "en-US": "Tell the floor *what's playing.*", tr: "Pist *ne çaldığını* bilsin." },
    deck: {
      "en-US": "A screen for the dancers: the orchestra, the song's place in the tanda, what comes next.",
      tr: "Dansçılar için bir ekran: orkestra, şarkının tandadaki sırası, sırada ne olduğu.",
    },
  },
  {
    id: "08_settings",
    shot: "settings",
    kicker: { "en-US": "Private by design", tr: "Gizlilik" },
    headline: {
      "en-US": "No account. No tracking. *Just your night.*",
      tr: "Hesap yok, takip yok. *Gece sizin.*",
    },
    deck: {
      "en-US": "Everything runs on your device, on iPhone, iPad and Mac.",
      tr: "Her şey cihazınızda çalışır: iPhone, iPad ve Mac.",
    },
  },
];

/** the headline without its marks, line by line */
export const plain = (h: string) => h.replace(/\*/g, "");
export const lines = (h: string) => h.split("\n");

/** Words the store copy never uses (docs/store/ART_DIRECTION.md (history: docs/design/store-assets.md) → Copy rules). */
export const HYPE =
  /\b(seamless(ly)?|elevate|unleash|powerful|effortless(ly)?|revolutionary|ultimate|magic(al)?|AI-powered|best)\b|!/i;

/* ------------------------------------------------------------------ header assets (product page) */

export interface HeaderSpec {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Apple's art safe area: key elements (logo, words) stay inside it */
  safe: { x: number; y: number; width: number; height: number };
  format: "png" | "jpg";
}

// App Store Connect Help → Creative assets specifications → Product page header and search results (2026-11-16).
export const HEADERS: HeaderSpec[] = [
  {
    id: "header-21x9",
    label: "Product page header 21:9",
    width: 3840,
    height: 1646,
    safe: { x: 1097, y: 493, width: 1646, height: 661 },
    format: "png",
  },
  {
    id: "universal-16x9",
    label: "Universal (header and search results) 16:9",
    width: 5244,
    height: 2950,
    safe: { x: 1921, y: 660, width: 1402, height: 962 },
    format: "png",
  },
];

export const HEADER_COPY: Record<Locale, string> = {
  "en-US": "A *milonga,* built\nthe way a DJ builds it.",
  tr: "Bir DJ'in kurduğu\ngibi bir *milonga.*",
};

/* ------------------------------------------------------------------ app previews */

export interface PreviewSpec {
  id: "iphone" | "ipad" | "mac";
  width: number;
  height: number;
  capture: CaptureId;
  /** fastlane deliver's device name in the file name (app_previews/<locale>/…) */
  deliverType: string;
  label: string;
}

// App preview specifications: 15–30 s, ≤ 30 fps, H.264 10–12 Mbps High ≤ 4.0, stereo AAC 256 kbps 44.1/48 kHz.
// iPhone 6.9" and 6.5" both take 886 × 1920 (each slot falls back to the other); iPhone Duo uses the same file.
export const PREVIEWS: PreviewSpec[] = [
  { id: "iphone", width: 886, height: 1920, capture: "phone", deliverType: "IPHONE_67", label: "iPhone" },
  {
    id: "ipad",
    width: 1200,
    height: 1600,
    capture: "tablet",
    deliverType: "IPAD_PRO_3GEN_129",
    label: "iPad",
  },
  { id: "mac", width: 1920, height: 1080, capture: "mac", deliverType: "DESKTOP", label: "Mac" },
];
export const PREVIEW_FPS = 30;
export const PREVIEW_SECONDS = { min: 15, max: 30 } as const;
/** the poster frame (fastlane: preview_frame_time_code, hh:mm:ss:cc) */
export const POSTER_SECONDS = 5;

/** the opening card (the lockup on paper) and the closing one (the lockup and one line on rose), frames */
export const PREVIEW_INTRO_FRAMES = 30;
export const PREVIEW_OUTRO_FRAMES = 54;
/** a chapter is never shorter than this, seconds */
export const PREVIEW_CHAPTER_MIN = 3;

/**
 * The preview's chapters. Each is a take the recorder films of the app in use (record.ts → TAKES, under the id of
 * the screenshot it matches; the folio line takes that panel's kicker): the words (≤ 32 characters) and the longest
 * it stays on, seconds (a take that ends sooner ends its chapter).
 */
export const PREVIEW_CHAPTERS: Array<{ shot: string; words: Headline; seconds: number }> = [
  { shot: "compose", words: { "en-US": "Compose a *milonga*", tr: "Bir *milonga* kurun" }, seconds: 5.5 },
  { shot: "booth", words: { "en-US": "Play it from the *Booth*", tr: "*Kabin*'den çalın" }, seconds: 4.5 },
  { shot: "transition", words: { "en-US": "Shape every *transition*", tr: "Her *geçiş* sizin" }, seconds: 5 },
  { shot: "build", words: { "en-US": "Or build it *by hand*", tr: "Ya da *elle* kurun" }, seconds: 4.5 },
  { shot: "dna", words: { "en-US": "Every song's *DNA*", tr: "Her şarkının *DNA*'sı" }, seconds: 5.5 },
];

/* ------------------------------------------------------------------ output paths */

export const shotFile = (set: SetId, locale: Locale, panel: string) =>
  `${SETS[set].dir}/${locale}/${panel}_${set}.jpg`;
export const headerFile = (h: HeaderSpec, locale: Locale) => `product_page/${locale}/${h.id}.${h.format}`;
/** fastlane deliver infers the preview's device from the file name (Spaceship AppPreviewSet.preview_type_from_filename:
 * the first type name the upper-cased name contains); the Mac lane reads its own folder */
export const previewDir = (p: PreviewSpec) => (p.id === "mac" ? "app_previews_mac" : "app_previews");
export const previewFile = (p: PreviewSpec, locale: Locale) =>
  `${previewDir(p)}/${locale}/${p.deliverType}_tdj.mp4`;
export const posterFile = (p: PreviewSpec, locale: Locale) =>
  `app_previews_posters/${locale}/${p.deliverType}_tdj.jpg`;
