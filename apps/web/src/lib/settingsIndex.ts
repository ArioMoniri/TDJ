/**
 * 2026-11 (owner: "Settings is too overwhelming") — Settings in categories, the macOS System Settings / iOS Settings
 * way, and one search over every setting. This module is the map: the categories (their order, title and one-line
 * explanation), every setting in them (its label, its help text, the words a DJ might type for it in English and
 * Turkish, and where it sits on the page), and the search over that map. No React here: the vitest reads it as is.
 *
 * 2026-12: every row a DJ can act on has its own entry, with the label the page shows (e2e/settings-search-all.spec.ts
 * renders every category and searches each row's label: a row without an entry fails there). A label typed in full,
 * in English or Turkish, finds its own setting first ("Key" is the Key indicator, not the AI key).
 *
 * A setting's `target` lists CSS selectors, the first that is on the page wins: a row's own id or `data-setting`,
 * else its group's test id (a component that renders its own group). Deep links (`/settings#ai-key`,
 * `/settings?section=ai`) and the search results land through the same map (components/settings/SettingsShell.tsx).
 */

import type { MsgKey } from "@/lib/i18n/en";
import { en } from "@/lib/i18n/en";
import { tr } from "@/lib/i18n/tr";
import { ACTIONS } from "@/lib/keymap";

/*
 * 2026-12 (owner: "make sure settings categorization and ux is better and less overwhelming") — nine categories, each
 * the answer to one question a DJ has, instead of twelve: Appearance and Battery are part of General (how T-DJ looks
 * and behaves on this device), Rooms is part of Connections (who and what T-DJ talks to). No setting went away: the
 * three old categories are parts of their new pane, and every old address still lands on them (LEGACY_SECTIONS).
 */
export const SECTIONS = [
  "general",
  "booth",
  "audio",
  "keyboard",
  "night",
  "library",
  "connections",
  "ai",
  "about",
] as const;
export type SectionId = (typeof SECTIONS)[number];

export const isSection = (s: string | null | undefined): s is SectionId =>
  !!s && (SECTIONS as readonly string[]).includes(s);

/**
 * The categories that became part of another one: where each lives now, and the id of that part of the pane. An old
 * link (`/settings?section=battery`, `/settings#rooms`) opens the pane, scrolls to the part and lights it up.
 */
export const LEGACY_SECTIONS = {
  appearance: { section: "general", anchor: "settings-appearance" },
  battery: { section: "general", anchor: "settings-battery" },
  rooms: { section: "connections", anchor: "settings-rooms" },
} as const satisfies Record<string, { section: SectionId; anchor: string }>;
export type LegacySectionId = keyof typeof LEGACY_SECTIONS;
export const isLegacySection = (s: string | null | undefined): s is LegacySectionId =>
  !!s && Object.hasOwn(LEGACY_SECTIONS, s);

export interface SectionMeta {
  title: MsgKey;
  blurb: MsgKey;
  /** the tile's colour (the icon is the page's: lucide-react stays out of this module) */
  color: string;
  /** words for the whole category (both languages) */
  syn: string;
}

export const SECTION_META: Record<SectionId, SectionMeta> = {
  general: {
    title: "settings.cat.general",
    blurb: "settings.cat.general_blurb",
    color: "#8e8e93",
    syn: "general appearance look display battery power genel görünüm ekran pil batarya güç",
  },
  booth: {
    title: "settings.cat.booth",
    blurb: "settings.cat.booth_blurb",
    color: "#ff2d55",
    syn: "booth playback play kabin çalma",
  },
  audio: {
    title: "settings.cat.audio",
    blurb: "settings.cat.audio_blurb",
    color: "#ff9500",
    syn: "audio sound outputs speakers ses çıkış hoparlör",
  },
  keyboard: {
    title: "settings.cat.keyboard",
    blurb: "settings.cat.keyboard_blurb",
    color: "#636366",
    syn: "keyboard gestures shortcuts klavye hareket kısayol",
  },
  night: {
    title: "settings.cat.night",
    blurb: "settings.cat.night_blurb",
    color: "#af52de",
    syn: "night rules compose composer gece kural oluştur",
  },
  library: {
    title: "settings.cat.library",
    blurb: "settings.cat.library_blurb",
    color: "#a2845e",
    syn: "library data files storage sync devices icloud code export import kütüphane veri dosya depolama eşitleme cihaz kod dışa içe aktar",
  },
  connections: {
    title: "settings.cat.connections",
    blurb: "settings.cat.connections_blurb",
    color: "#34c759",
    syn: "connections accounts services rooms room share bağlantı hesap servis oda odalar paylaş",
  },
  ai: {
    title: "settings.cat.ai",
    blurb: "settings.cat.ai_blurb",
    color: "#5856d6",
    syn: "ai artificial intelligence assistant yapay zeka zekâ asistan",
  },
  about: {
    title: "settings.cat.about",
    blurb: "settings.cat.about_blurb",
    color: "#8e8e93",
    syn: "about version hakkında sürüm",
  },
};

/** the grouped list on phones (iOS Settings): related categories share a group */
export const SECTION_GROUPS: SectionId[][] = [
  ["general"],
  ["booth", "audio", "keyboard"],
  ["night", "library"],
  ["connections", "ai"],
  ["about"],
];

export interface SettingEntry {
  id: string;
  section: SectionId;
  /** the row's label as the page shows it */
  label?: MsgKey;
  /** a row labelled with a proper name that is the same in every language (LRCLIB), instead of `label` */
  name?: string;
  /** other labels the same row carries: in another state, or the header of a group that holds only it */
  also?: MsgKey[];
  help?: MsgKey;
  /** CSS selectors, the first one on the page wins */
  target: string[];
  /** what a DJ might type for it, English and Turkish (never shown) */
  syn?: string;
  /**
   * one row of a list its group already stands for (a shortcut among the shortcuts, one boundary's default
   * transition): its label words count less than a setting's own, so "cortina" still leads with the cortina settings
   * and "kulaklık" with the outputs; its whole label typed as shown finds it first all the same
   */
  minor?: boolean;
  /** shown only in the Mac / iPhone / iPad apps, or only on the web */
  only?: "app" | "web";
}

const ds = (s: string) => `[data-setting="${s}"]`;
const tid = (s: string) => `[data-testid="${s}"]`;

export const SETTINGS: SettingEntry[] = [
  // General
  {
    id: "language",
    section: "general",
    label: "settings.language.label",
    help: "settings.language.footer",
    target: [ds("language")],
    syn: "language locale english turkish türkçe dil lisan ingilizce",
  },
  {
    id: "region",
    section: "general",
    label: "settings.where_you_usually_play",
    help: "settings.sets_the_region_in_tonight_for",
    target: [ds("region")],
    syn: "region country city location buenos aires istanbul europe bölge ülke şehir konum avrupa",
  },
  {
    id: "sounds",
    section: "general",
    label: "settings.sound_effects",
    help: "settings.small_clicks_and_chimes_when_you",
    target: [ds("sounds")],
    syn: "sound effects click chime mute ses efekt tıklama sessiz",
  },
  // Appearance
  {
    id: "theme",
    section: "general",
    label: "settings.theme",
    help: "settings.follow_this_device_light_by_day",
    target: [ds("theme")],
    syn: "theme dark mode light mode night mode colour color tema karanlık koyu açık gece modu renk",
  },
  {
    id: "reduce-transparency",
    section: "general",
    label: "settings.reduce_transparency",
    help: "settings.makes_the_bars_and_sheets_solid",
    target: [ds("reduce-transparency")],
    syn: "glass blur transparency opaque solid cam bulanık şeffaflık saydamlık opak",
  },
  {
    id: "indicators",
    section: "general",
    label: "booth.indicatorSwitches.indicators",
    help: "booth.indicatorSwitches.hover_or_long_press_any_indicator",
    target: [tid("indicator-switches")],
    syn: "energy bpm tempo key artwork cover indicator enerji tempo ton kapak gösterge",
  },
  {
    id: "indicator-energy",
    section: "general",
    label: "booth.indicatorList.energy",
    help: "booth.indicatorList.how_lively_each_song_and_tanda",
    target: [ds("indicator-energy")],
    syn: "energy lively indicator enerji gösterge",
  },
  {
    id: "indicator-bpm",
    section: "general",
    label: "booth.indicatorList.bpm",
    help: "booth.indicatorList.the_tempo_in_beats_per_minute",
    target: [ds("indicator-bpm")],
    syn: "bpm tempo beats per minute speed indicator tempo hız gösterge",
  },
  {
    id: "indicator-key",
    section: "general",
    label: "booth.indicatorList.key",
    help: "booth.indicatorList.the_musical_key_camelot_and_name",
    target: [ds("indicator-key")],
    syn: "key musical key camelot tone harmonic indicator ton anahtar gösterge",
  },
  {
    id: "indicator-era",
    section: "general",
    label: "booth.indicatorSwitches.era_badges",
    help: "booth.indicatorList.where_each_side_sits_in_its",
    target: [ds("indicator-era")],
    syn: "era badges year decade golden age heatmap dönem rozet yıl altın çağ",
  },
  {
    id: "indicator-artwork",
    section: "general",
    label: "booth.indicatorList.artwork",
    help: "booth.indicatorList.album_covers_on_every_row_a",
    target: [ds("indicator-artwork")],
    syn: "artwork cover album art image kapak albüm görsel resim",
  },
  {
    id: "era-badge",
    section: "general",
    label: "booth.indicatorSwitches.era_badge",
    help: "booth.indicatorSwitches.grades_from_your_orchestra_heatmap",
    target: [tid("indicator-switches")],
    syn: "era year decade golden age dönem yıl altın çağ rozet",
  },
  // Booth & Playback
  {
    id: "tap-play",
    section: "booth",
    label: "settings.tap_play",
    help: "settings.tap_play_footer",
    target: [ds("tap-play")],
    syn: "tap play song tandas next queue dokun çal şarkı sıradaki",
  },
  {
    id: "booth-confirm",
    section: "booth",
    label: "settings.booth.confirm",
    help: "settings.booth.confirm_footer",
    target: [ds("booth-confirm")],
    syn: "confirm double tap hold safety accidental skip onay iki kez dokun güvenlik",
  },
  {
    id: "booth-always-dark",
    section: "booth",
    label: "settings.booth.always_dark",
    help: "settings.booth.always_dark_tip",
    target: [ds("booth-always-dark")],
    syn: "always dark booth dim room kabin hep koyu karanlık loş",
  },
  {
    id: "booth-reading-size",
    section: "booth",
    label: "settings.booth.reading_size",
    help: "settings.booth.reading_size_tip",
    target: [ds("booth-reading-size")],
    syn: "reading size large text bigger timers far distance font scale okuma boyutu büyük yazı uzaktan",
  },
  {
    id: "booth-alerts",
    section: "booth",
    label: "settings.booth.alerts",
    help: "settings.booth.alerts_tip",
    target: [ds("booth-alerts")],
    syn: "notification notify alert stopped music held ending ten minutes bildirim uyarı müzik durdu bitiyor",
    only: "web",
  },
  {
    id: "gaps",
    section: "booth",
    label: "settings.gaps.short",
    help: "settings.gaps.footer",
    target: [tid("settings-gaps")],
    syn: "gap silence pause between songs trim sessizlik boşluk ara duraklama",
  },
  {
    id: "gap-mode-gap",
    section: "booth",
    label: "booth.silence.gap",
    target: [tid("booth-silence-gap")],
    syn: "silence counts gap trim sessizlik ara boşluk",
  },
  {
    id: "gap-mode-after",
    section: "booth",
    label: "booth.silence.after",
    target: [tid("booth-silence-after")],
    syn: "gap after music ends silence müzik bitince ara sessizlik",
  },
  {
    id: "gap-mode-off",
    section: "booth",
    label: "booth.silence.off",
    target: [tid("booth-silence-off")],
    syn: "off play files edges silence kapalı dosya sessizlik",
  },
  {
    id: "gap-estimate",
    section: "booth",
    label: "booth.silence.estimate",
    help: "booth.silence.estimate_sub",
    target: [ds("gap-estimate")],
    syn: "estimate silence streaming spotify youtube tahmin sessizlik akış",
  },
  {
    id: "transitions",
    section: "booth",
    label: "settings.transitions.header",
    help: "settings.transitions.footer",
    target: [tid("settings-transitions")],
    syn: "transition crossfade fade mix template geçiş karışım şablon",
  },
  {
    id: "transition-defaults",
    section: "booth",
    label: "settings.transitions.defaults_header",
    help: "settings.transitions.defaults_footer",
    target: [tid("settings-transition-defaults")],
    syn: "default transition crossfade varsayılan geçiş",
  },
  {
    id: "transition-inTanda",
    section: "booth",
    label: "settings.transitions.in_tanda",
    target: [ds("transition-inTanda")],
    syn: "song to song inside tanda transition default şarkı tanda içi geçiş",
    minor: true,
  },
  {
    id: "transition-toCortina",
    section: "booth",
    label: "settings.transitions.to_cortina",
    target: [ds("transition-toCortina")],
    syn: "last song to cortina transition default son şarkı kortina geçiş",
    minor: true,
  },
  {
    id: "transition-fromCortina",
    section: "booth",
    label: "settings.transitions.from_cortina",
    target: [ds("transition-fromCortina")],
    syn: "cortina to next tanda transition default kortina sonraki tanda geçiş",
    minor: true,
  },
  {
    id: "transition-cumparsita",
    section: "booth",
    label: "settings.transitions.cumparsita",
    target: [ds("transition-cumparsita")],
    syn: "la cumparsita closing transition default kapanış geçiş",
    minor: true,
  },
  {
    id: "transition-tango",
    section: "booth",
    label: "settings.transitions.rhythm_tango",
    target: [ds("transition-tango")],
    syn: "tango tandas transition default tango geçiş",
    minor: true,
  },
  {
    id: "transition-vals",
    section: "booth",
    label: "settings.transitions.rhythm_vals",
    target: [ds("transition-vals")],
    syn: "vals waltz tandas transition default vals geçiş",
    minor: true,
  },
  {
    id: "transition-milonga",
    section: "booth",
    label: "settings.transitions.rhythm_milonga",
    target: [ds("transition-milonga")],
    syn: "milonga tandas transition default milonga geçiş",
    minor: true,
  },
  {
    id: "device-sources",
    section: "booth",
    label: "deviceSources.header",
    target: [tid("booth-device-sources")],
    syn: "source youtube spotify preview stream automatic kaynak önizleme otomatik",
  },
  // Audio & Outputs
  {
    id: "outputs",
    section: "audio",
    label: "booth.outputs.header",
    target: [tid("settings-booth-audio")],
    syn: "output speaker speakers headphones audio device usb bluetooth latency çıkış hoparlör kulaklık ses cihaz gecikme",
  },
  {
    id: "two-sets",
    section: "audio",
    label: "booth.outputs.two_sets",
    target: [tid("settings-booth-mirror")],
    syn: "two speakers second room mirror iki hoparlör ikinci salon",
  },
  {
    id: "second-output",
    section: "audio",
    label: "booth.outputs.second_output",
    target: [ds("second-output"), tid("settings-booth-mirror")],
    syn: "second room output speaker mirror ikinci salon çıkış hoparlör",
  },
  {
    id: "output-names",
    section: "audio",
    label: "booth.playerToolbar.show_device_names",
    target: [ds("output-names"), tid("settings-booth-audio")],
    syn: "device names outputs speakers headphones permission browser cihaz adları çıkış izin",
  },
  {
    id: "output-disconnect",
    section: "audio",
    label: "booth.outputs.if_disconnects",
    also: ["booth.outputs.disconnect"],
    help: "booth.outputs.disconnect_footer",
    target: [ds("output-disconnect")],
    syn: "disconnect unplug output lost cable pause keep playing bağlantı koptu çıkış kablo duraklat",
  },
  {
    id: "before-night",
    section: "audio",
    label: "booth.before.header",
    help: "booth.before.footer",
    target: [tid("booth-before-night"), tid("settings-booth-audio")],
    syn: "check test sound before soundcheck ses kontrolü deneme",
  },
  {
    id: "controller",
    section: "audio",
    label: "controller.settings.header",
    help: "controller.settings.footer",
    target: [tid("settings-booth-controller")],
    syn: "midi controller ddj pioneer mapping learn hardware kontrolcü eşleme donanım",
  },
  // Keyboard & Gestures
  {
    id: "shortcuts",
    section: "keyboard",
    label: "keys.header",
    help: "keys.footer",
    target: ["#settings-keyboard"],
    syn: "keyboard shortcut shortcuts hotkey keys bind rebind klavye kısayol tuş",
  },
  {
    id: "shake",
    section: "keyboard",
    label: "shake.header",
    help: "shake.footer",
    target: [tid("settings-shake")],
    syn: "shake undo gesture motion salla geri al hareket",
  },
  {
    id: "shake-switch",
    section: "keyboard",
    label: "shake.switch",
    help: "shake.switch_sub",
    target: [ds("shake-switch")],
    syn: "shake undo gesture motion phone salla geri al hareket",
  },
  {
    id: "keys-reset",
    section: "keyboard",
    label: "keys.reset_all",
    target: ["#keys-reset-all"],
    syn: "reset default shortcuts sıfırla varsayılan kısayol",
  },
  // Night rules
  {
    id: "auto-improve",
    section: "night",
    label: "settings.auto_improve_against_published_sets",
    help: "settings.after_each_compose_t_dj_compares",
    target: [ds("auto-improve")],
    syn: "improve compose published sets benchmark iyileştir oluştur",
  },
  {
    id: "rule-check",
    section: "night",
    label: "settings.ask_before_breaking_a_rule",
    help: "settings.ask_before_breaking_a_rule_sub",
    target: [ds("rule-check")],
    syn: "rule warn ask before edit break kural uyar sor",
  },
  {
    id: "tanda-rules",
    section: "night",
    label: "tandaRules.tanda_rules",
    help: "tandaRules.every_tanda_you_compose_improve_swap",
    target: ["#settings-tanda-rules"],
    syn: "tanda length songs per tanda pattern orchestra şarkı sayısı düzen orkestra",
  },
  {
    id: "tanda-one-voice",
    section: "night",
    label: "tandaRules.one_voice_per_tanda",
    target: [ds("tanda-one-voice")],
    syn: "one voice singer instrumental vocal mixed tanda tek ses şarkıcı enstrümantal vokal",
  },
  {
    id: "tanda-vocal-style",
    section: "night",
    label: "tandaRules.vocal_style",
    target: [ds("tanda-vocal-style")],
    syn: "vocal style cantor estribillista singer led rhythm led vokal tarz şarkıcı",
  },
  {
    id: "tanda-arc",
    section: "night",
    label: "tandaRules.where_the_night_rises_and_falls",
    target: [ds("tanda-arc")],
    syn: "energy arc rise fall inside tandas between tandas enerji yüksel alçal",
  },
  {
    id: "tanda-tempo-band",
    section: "night",
    label: "tandaRules.tempo_band",
    target: [ds("tanda-tempo-band")],
    syn: "tempo band bpm range speed close tempo aralık hız",
  },
  {
    id: "tanda-level-band",
    section: "night",
    label: "tandaRules.level_band",
    target: [ds("tanda-level-band")],
    syn: "level band loudness volume range lufs seviye aralık ses yüksekliği",
  },
  {
    id: "tanda-big-four-spread",
    section: "night",
    label: "tandaRules.big_four_spread",
    target: [ds("tanda-big-four-spread")],
    syn: "big four spread d'arienzo di sarli troilo pugliese quartiles büyük dört dağıl",
  },
  {
    id: "tanda-big-four-apart",
    section: "night",
    label: "tandaRules.big_four_apart",
    target: [ds("tanda-big-four-apart"), "#settings-tanda-rules"],
    syn: "big four apart spacing gap tandas between büyük dört ayrı aralık",
  },
  {
    id: "cortina-chorus",
    section: "night",
    label: "settings.start_cortinas_at_the_chorus",
    help: "settings.start_cortinas_at_the_chorus_tip",
    target: [ds("cortina-chorus")],
    syn: "cortina chorus hook start kortina nakarat başlangıç",
  },
  {
    id: "cortina-length",
    section: "night",
    label: "settings.cortina_play_length",
    target: [ds("cortina-length")],
    syn: "cortina length duration seconds kortina süre uzunluk saniye",
  },
  {
    id: "cortina-follow",
    section: "night",
    label: "settings.follow_the_composer_s_cortina_length",
    help: "settings.use_the_cortina_length_you_set",
    target: [ds("cortina-follow")],
    syn: "cortina composer length kortina süre",
  },
  {
    id: "night-closing",
    section: "night",
    label: "settings.night.header",
    help: "settings.night.footer",
    target: [tid("settings-night")],
    syn: "closing la cumparsita ending last tanda última opening last four last 4 tandas tango only kapanış son açılış son dört",
  },
  {
    id: "night-last-cumparsita",
    section: "night",
    label: "settings.night.last_cumparsita",
    target: [ds("night-last-cumparsita")],
    syn: "last la cumparsita closing final song ending son kapanış bitiş",
  },
  {
    id: "night-opening",
    section: "night",
    label: "settings.night.opening",
    help: "settings.night.opening_sub",
    target: [ds("night-opening")],
    syn: "opening la cumparsita first song start açılış ilk şarkı",
  },
  {
    id: "learned-edits",
    section: "night",
    label: "settings.what_t_dj_learned_from_your",
    help: "settings.every_swap_search_and_swap_ai",
    target: [tid("learned-edits")],
    syn: "learned learning edits forget öğrendi öğrenme düzenleme unut",
  },
  {
    id: "learned-forget",
    section: "night",
    label: "settings.forget_what_t_dj_learned_from",
    target: [tid("learned-edits")],
    syn: "forget learned edits reset unut öğrendi sıfırla",
  },
  {
    id: "floor-learning",
    section: "night",
    label: "floorLearn.header",
    help: "floorLearn.footer",
    target: [tid("floor-learning")],
    syn: "floor dancers reactions pist dansçı tepki",
  },
  {
    id: "floor-learn-switch",
    section: "night",
    label: "floorLearn.switch",
    help: "floorLearn.footer",
    target: [ds("floor-learn-switch")],
    syn: "learn floor reactions dancers full emptied learning pist tepki dansçı öğren",
  },
  {
    id: "floor-forget",
    section: "night",
    label: "floorLearn.forget",
    target: [tid("floor-learning")],
    syn: "forget floor reactions reset unut pist sıfırla",
  },
  {
    id: "featured-learned",
    section: "night",
    label: "featuredLearned.header",
    help: "featuredLearned.footer",
    target: [tid("featured-learned")],
    syn: "featured night learned rules choices last four last 4 tandas tango only big four öne çıkan gece öğrenilen kural son dört",
  },
  {
    id: "featured-use",
    section: "night",
    label: "featuredLearned.use",
    help: "featuredLearned.use_tip",
    target: [ds("featured-use")],
    syn: "use featured night edits learned rules öne çıkan gece düzenleme kullan",
  },
  {
    id: "featured-restore",
    section: "night",
    label: "featuredLearned.restore",
    target: [tid("featured-learned")],
    syn: "restore featured night rules reset geri yükle öne çıkan",
  },
  // Connections
  {
    id: "connections-services",
    section: "connections",
    label: "connections.header",
    target: ["#connections"],
    syn: "services own keys accounts connect all bağlantılar hizmetler anahtarlar hesaplar",
    minor: true,
  },
  {
    id: "tdj-server",
    section: "connections",
    label: "appConnections.tdj_server",
    help: "appConnections.t_dj_works_fully_on_this",
    target: ["#app-connections"],
    syn: "server link sync self hosted sunucu bağla eşitle",
    only: "app",
  },
  {
    id: "spotify",
    section: "connections",
    label: "connectors.spotify",
    target: [tid("guide-row-spotify"), "#connector-spotify"],
    syn: "spotify account login log in premium hesap giriş",
  },
  {
    id: "spotify-own-app",
    section: "connections",
    label: "spotify_own.title",
    target: [tid("guide-row-spotify"), "#connector-spotify"],
    syn: "spotify own app client id developer dashboard redirect kendi uygulama geliştirici",
  },
  {
    id: "google",
    section: "connections",
    label: "connectors.google",
    help: "connectors.one_google_account_for_two_things",
    target: ["#connector-google"],
    syn: "google youtube drive account hesap",
  },
  {
    id: "dropbox",
    section: "connections",
    label: "connectors.dropbox",
    target: ["#connector-dropbox"],
    syn: "dropbox files cloud dosya bulut",
  },
  {
    id: "also-used",
    section: "connections",
    label: "connectors.also_used",
    help: "connectors.deezer_and_musicbrainz_need_no_account",
    target: ["#connector-deezer"],
    syn: "deezer musicbrainz",
  },
  {
    id: "deezer",
    section: "connections",
    label: "connectors.deezer",
    target: ["#connector-deezer"],
    syn: "deezer preview clips bpm önizleme",
  },
  {
    id: "musicbrainz",
    section: "connections",
    label: "connectors.musicbrainz",
    target: ["#connector-musicbrainz"],
    syn: "musicbrainz metadata recordings künye kayıt",
  },
  {
    id: "google-permissions",
    section: "connections",
    label: "connectors.google_permissions",
    help: "connectors.drive_files_youtube_playlists",
    target: ["#connector-google-permissions"],
    syn: "google permissions drive youtube scopes access izin erişim",
  },
  {
    id: "owner-setup",
    section: "connections",
    label: "connectors.owner_setup",
    help: "connectors.turn_on_one_tap_logins_for",
    target: ["#connector-owner-setup"],
    syn: "site owner admin setup one tap sign in keys site sahibi yönetici kurulum",
    only: "web",
  },
  {
    id: "webhook",
    section: "connections",
    label: "connectors.bring_your_own_automation",
    help: "connectors.export_webhook_for_pipedream_make_zapier",
    target: ["#connector-webhook"],
    syn: "webhook automation zapier make pipedream otomasyon",
  },
  {
    id: "lyrics",
    section: "connections",
    label: "song.lyrics_sources_header",
    target: ["#lyrics-sources"],
    syn: "lyrics words musixmatch genius lrclib şarkı sözü söz",
  },
  {
    id: "lyrics-lrclib",
    section: "connections",
    name: "LRCLIB",
    target: ["#lyrics-sources"],
    syn: "lyrics words source şarkı sözü kaynak",
  },
  {
    id: "lyrics-musixmatch",
    section: "connections",
    name: "Musixmatch",
    target: ["#lyrics-sources"],
    syn: "lyrics words source şarkı sözü kaynak",
  },
  {
    id: "lyrics-genius",
    section: "connections",
    name: "Genius",
    target: ["#lyrics-sources"],
    syn: "lyrics words source şarkı sözü kaynak",
  },
  {
    id: "import",
    section: "connections",
    label: "import.entry",
    help: "import.entry_sub",
    target: ["#settings-import"],
    syn: "import playlist youtube spotify file içe aktar çalma listesi dosya",
  },
  // AI
  {
    id: "ai-models",
    section: "ai",
    label: "settings.models",
    target: [tid("ai-models")],
    syn: "ai model claude anthropic openai gpt gemini llm assistant review yapay zeka zekâ asistan model",
  },
  {
    id: "ai-own-key",
    section: "ai",
    label: "settings.use_my_own_key",
    target: ["#ai-own-key", tid("ai-models")],
    syn: "own key byok bring your own kendi anahtar",
  },
  {
    id: "ai-provider",
    section: "ai",
    label: "settings.provider",
    target: [ds("ai-provider"), tid("ai-models")],
    syn: "provider anthropic claude openai gemini openrouter sağlayıcı",
  },
  {
    id: "ai-key",
    section: "ai",
    label: "settings.api_key",
    help: "settings.your_own_key_from_the_provider",
    target: ["#ai-key", "#ai-own-key", tid("ai-models")],
    syn: "api key token secret anahtar şifre",
  },
  {
    id: "ai-model",
    section: "ai",
    label: "settings.model",
    target: ["#ai-model", tid("ai-models")],
    syn: "model claude gpt gemini sonnet opus haiku model",
  },
  {
    id: "ai-org",
    section: "ai",
    label: "settings.organisation_id",
    target: ["#ai-workspace", tid("ai-models")],
    syn: "organisation organization workspace id kuruluş kimlik çalışma alanı",
  },
  {
    id: "ai-test",
    section: "ai",
    label: "settings.test_connection",
    also: ["settings.test_connection_add_a_key_first"],
    help: "settings.sends_one_short_request_to_check",
    target: ["#ai-test"],
    syn: "test check connection dene bağlantı kontrol",
  },
  {
    id: "ai-agents",
    section: "ai",
    label: "modelConnections.keys_and_agents",
    help: "modelConnections.the_one_with_the_check_mark",
    target: [tid("model-connections")],
    syn: "agent acp provider keys ajan sağlayıcı anahtarlar",
  },
  {
    id: "ai-add-agent",
    section: "ai",
    label: "modelConnections.add_an_agent_connection",
    target: [tid("model-add-agent"), tid("model-connections")],
    syn: "add agent acp connection local claude code ajan ekle bağlantı",
  },
  // Library & Data
  // 2026-12: Contribute (components/OwnerContributions.tsx ContributeByIssue)
  {
    id: "contribute-export",
    section: "library",
    label: "owner.contribute_export",
    help: "owner.contribute_footer",
    target: ["#contribute-export", tid("settings-contribute")],
    syn: "contribute share changes file export github katkı paylaş dosya",
  },
  {
    id: "contribute-issue",
    section: "library",
    label: "owner.contribute_issue",
    help: "owner.contribute_footer",
    target: ["#contribute-issue", tid("settings-contribute")],
    syn: "contribute github issue attach report katkı konu ekle",
  },
  {
    id: "sync",
    section: "library",
    label: "devsync.header",
    help: "devsync.footer",
    target: ["#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz join qr icloud",
  },
  {
    id: "sync-start",
    section: "library",
    label: "devsync.start",
    target: [tid("sync-start"), "#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz turn on start aç başlat",
  },
  {
    id: "sync-join",
    section: "library",
    label: "devsync.join",
    target: ["#sync-join-code", "#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz join enter katıl gir",
  },
  {
    id: "sync-on",
    section: "library",
    label: "devsync.on",
    target: ["#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz this device bu cihaz",
  },
  {
    id: "sync-show-code",
    section: "library",
    label: "devsync.show_code",
    target: [tid("sync-show-code"), "#settings-sync"],
    syn: "sync code pair link another device phone tablet computer qr scan camera share same nights eşitle eşitleme kod cihaz bağla bağlantı göster kamera",
  },
  {
    id: "sync-devices",
    section: "library",
    label: "devsync.devices",
    help: "devsync.devices_foot",
    target: [tid("sync-devices"), "#settings-sync"],
    syn: "linked devices list remove revoke lost stolen phone rename last synced cihazlar bağlı çıkar kaldır kayıp çalındı ad değiştir",
  },
  {
    id: "sync-icloud",
    section: "library",
    label: "devsync.icloud",
    target: ["#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz icloud apple",
  },
  {
    id: "sync-leave",
    section: "library",
    label: "devsync.leave",
    target: ["#sync-leave", "#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz leave stop turn off çık kapat",
  },
  {
    id: "sync-reset",
    section: "library",
    label: "devsync.reset",
    target: ["#sync-reset", "#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz reset change rotate new code sıfırla yenile değiştir",
  },
  {
    id: "sync-server",
    section: "library",
    label: "devsync.server",
    help: "devsync.server_foot",
    target: ["#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz server relay self hosted sunucu",
  },
  {
    id: "sync-server-url",
    section: "library",
    label: "devsync.server_url",
    target: ["#sync-server-url", "#settings-sync"],
    syn: "sync code pair devices phones same nights eşitle eşitleme kod cihaz server address url sunucu adres",
  },
  {
    id: "sync-export-encrypted",
    section: "library",
    label: "devsync.export_encrypted",
    target: [tid("sync-export-encrypted"), "#settings-sync"],
    syn: "export library file encrypted backup dışa aktar arşiv şifreli yedek",
  },
  {
    id: "sync-export-plain",
    section: "library",
    label: "devsync.export_plain",
    target: [tid("sync-export-plain"), "#settings-sync"],
    syn: "export library file json backup dışa aktar arşiv yedek",
  },
  {
    id: "sync-import",
    section: "library",
    label: "devsync.import",
    target: [tid("sync-import"), "#settings-sync"],
    syn: "import library file restore backup içe aktar arşiv geri yükle yedek",
  },
  {
    id: "sync-file-code",
    section: "library",
    label: "devsync.file_code",
    target: ["#sync-file-code", "#settings-sync"],
    syn: "code of the file encrypted library dosya kod şifreli",
  },
  {
    id: "file-naming",
    section: "library",
    label: "settings.file_naming",
    help: "settings.how_your_music_files_are_named",
    target: ["#file-naming"],
    syn: "file name naming pattern rename dosya adı adlandırma",
  },
  {
    id: "dj-apps",
    section: "library",
    label: "settings.dj_apps",
    target: [ds("dj-apps")],
    syn: "rekordbox serato traktor virtual dj engine folder music folder klasör müzik",
  },
  {
    id: "dj-app-rekordbox",
    section: "library",
    label: "types.rekordbox",
    target: ["#folder-row-rekordbox"],
    syn: "rekordbox music folder path export dj app klasör müzik yol",
  },
  {
    id: "dj-app-traktor",
    section: "library",
    label: "types.traktor",
    target: ["#folder-row-traktor"],
    syn: "traktor music folder path export dj app klasör müzik yol",
  },
  {
    id: "dj-app-serato",
    section: "library",
    label: "types.serato_dj",
    target: ["#folder-row-serato"],
    syn: "serato music folder path export dj app klasör müzik yol",
  },
  {
    id: "dj-app-virtualdj",
    section: "library",
    label: "types.virtualdj",
    target: ["#folder-row-virtualdj"],
    syn: "virtualdj music folder path export dj app klasör müzik yol",
  },
  {
    id: "dj-app-enginedj",
    section: "library",
    label: "types.engine_dj",
    target: ["#folder-row-enginedj"],
    syn: "enginedj music folder path export dj app klasör müzik yol",
  },
  {
    id: "export-cover",
    section: "library",
    label: "settings.export.cover",
    help: "settings.export.cover_tip",
    target: [ds("export-cover")],
    syn: "cover artwork image playlist export kapak görsel resim dışa aktar",
  },
  {
    id: "memory",
    section: "library",
    label: "settings.let_the_assistant_learn_from_my",
    help: "settings.repeated_feedback_becomes_a_preference_for",
    target: [ds("memory-learn")],
    syn: "memory learn feedback preferences hafıza öğren geri bildirim tercih",
  },
  {
    id: "dancer-favourites",
    section: "library",
    label: "fav.title",
    help: "fav.settings_tip",
    target: ["#settings-dancer-favourites"],
    syn: "favourites favorites dancers hearts likes favori dansçı beğeni",
  },
  {
    id: "popularity",
    section: "library",
    label: "pop.use_switch",
    help: "pop.use_tip",
    target: [ds("popularity")],
    syn: "popularity popular top songs databases popüler en çok",
  },
  {
    id: "data-sources",
    section: "library",
    label: "dataSources.data_sources",
    help: "dataSources.where_missing_bpm_key_level_artwork",
    target: ["#data-sources"],
    syn: "bpm key level artwork discogs deezer metadata source token veri kaynağı ton kapak",
  },
  {
    id: "data-source-add",
    section: "library",
    label: "dataSources.add_a_source_2",
    target: ["#data-sources"],
    syn: "add source discogs token bpm key kaynak ekle",
  },
  {
    id: "fill-night",
    section: "library",
    label: "dataSources.fill_tonight_s_night",
    target: [tid("fill-night"), "#data-sources"],
    syn: "fill missing bpm key artwork tonight eksik doldur bu gece",
  },
  {
    id: "storage",
    section: "library",
    label: "settings.storage",
    target: [ds("storage")],
    syn: "storage database browser device local saved depolama veritabanı tarayıcı cihaz",
  },
  // Rooms
  {
    id: "rooms",
    section: "connections",
    label: "settings.rooms.open",
    help: "settings.rooms.footer",
    target: ["#settings-rooms-open"],
    syn: "room rooms share live dancers co dj oda odalar paylaş canlı",
  },
  {
    id: "rooms-server",
    section: "connections",
    label: "appConnections.tdj_server",
    target: ["#settings-rooms-server"],
    syn: "rooms server link sunucu oda bağla",
    only: "app",
  },
  // 2026-12: the rows that fold, and each pane's reset
  {
    id: "fold-transitions",
    section: "booth",
    label: "settings.fold.transitions",
    help: "settings.fold.transitions_summary",
    target: [tid("settings-fold-transitions")],
    syn: "transition templates fade crossfade geçiş şablon",
    minor: true,
  },
  {
    id: "fold-booth-keys",
    section: "keyboard",
    label: "settings.fold.booth_keys",
    target: [tid("settings-fold-booth-keys")],
    syn: "booth shortcuts keys kabin kısayol tuş",
    minor: true,
  },
  {
    id: "fold-learned",
    section: "night",
    label: "settings.fold.learned",
    help: "settings.fold.learned_summary",
    target: [tid("settings-fold-learned")],
    syn: "learned learning memory edits floor featured öğren hafıza düzenleme pist",
    minor: true,
  },
  {
    id: "fold-data",
    section: "library",
    label: "settings.fold.data",
    help: "settings.fold.data_summary",
    target: [tid("settings-fold-data")],
    syn: "data sources storage veri kaynak depolama",
    minor: true,
  },
  ...(["general", "booth", "night"] as const).map(
    (s): SettingEntry => ({
      id: `reset-${s}`,
      section: s,
      label: `settings.reset.${s}`,
      help: "settings.reset.tip",
      target: [ds(`reset-${s}`)],
      syn: "reset defaults restore factory sıfırla varsayılan geri yükle",
    }),
  ),
  // Battery
  {
    id: "battery-saver",
    section: "general",
    label: "power.label",
    help: "power.footer",
    target: [ds("battery-saver"), tid("settings-power")],
    syn: "battery power saver low power energy animations pil batarya güç tasarruf enerji",
  },
  // About
  {
    id: "about",
    section: "about",
    label: "about.about",
    target: ["#settings-about"],
    syn: "about version credits licence hakkında sürüm",
  },
  {
    id: "crash-reports",
    section: "about",
    label: "crash.header",
    help: "crash.footer",
    target: ["#settings-crash"],
    syn: "crash report bug error log diagnostics problem çökme hata rapor günlük sorun",
  },
  {
    id: "check-updates",
    section: "about",
    label: "about.check_updates",
    help: "about.check_updates_sub",
    target: ["#about-check-updates", "#settings-about"],
    syn: "update upgrade new version download güncelle güncelleme yeni sürüm",
    only: "app",
  },
  {
    id: "about-update",
    section: "about",
    label: "about.update_available",
    target: ["#settings-about"],
    syn: "update available new version güncelleme yeni sürüm",
  },
  {
    id: "about-get-updates",
    section: "about",
    label: "about.get_updates",
    target: ["#settings-about"],
    syn: "get updates download güncelleme indir",
  },
  {
    id: "about-mac",
    section: "about",
    label: "about.mac_download",
    target: ["#settings-about"],
    syn: "mac app download macos indir uygulama",
  },
  {
    id: "about-ios",
    section: "about",
    label: "about.iphone_ipad",
    target: ["#settings-about"],
    syn: "iphone ipad app store testflight uygulama",
  },
  {
    id: "about-web",
    section: "about",
    label: "about.web_app",
    target: ["#settings-about"],
    syn: "web app browser tarayıcı",
  },
  // Keyboard: one entry per shortcut, from the keymap itself (a new action is indexed as it is added)
  ...ACTIONS.map(
    (a): SettingEntry => ({
      id: `key-${a.id}`,
      section: "keyboard",
      label: a.label,
      target: [tid(`key-row-${a.id}`)],
      syn: "shortcut key keyboard hotkey rebind kısayol tuş klavye",
      minor: true,
    }),
  ),
];

/**
 * the category an address's query names: `?section=<id>` (an old category opens the pane it became part of); a
 * service's sign-in coming back (`?error=`, `?connected=`)
 */
export function sectionOf(q: Record<string, string | string[] | undefined>): SectionId | null {
  const s = q.section;
  if (typeof s === "string" && isSection(s)) return s;
  if (typeof s === "string" && isLegacySection(s)) return LEGACY_SECTIONS[s].section;
  return q.error !== undefined || q.connected !== undefined ? "connections" : null;
}

/** the part of a pane an old category's address names (`?section=battery` → General's Battery saver), else null */
export function legacyAnchor(q: Record<string, string | string[] | undefined>): string | null {
  const s = q.section;
  return typeof s === "string" && isLegacySection(s) ? LEGACY_SECTIONS[s].anchor : null;
}

/** the setting (or category) a deep-link hash names: a target id, or an older anchor that moved */
const HASH_ALIASES: Record<string, string> = {};
/** anchors of whole groups that no single setting targets */
const ANCHORS: Record<string, SectionId> = {
  connectors: "connections",
  ...Object.fromEntries(Object.values(LEGACY_SECTIONS).map((l) => [l.anchor, l.section])),
};
export function hashTarget(hash: string): { id: string; section: SectionId | null } {
  let raw = hash.replace(/^#/, "");
  try {
    raw = decodeURIComponent(raw);
  } catch {}
  // a link from another device (`#sync=<code>`, docs/SYNC.md): Settings opens on Sync, which asks before it joins.
  // The code itself is read by components/SyncSettings.tsx and never becomes part of a selector
  if (/^sync=/.test(raw)) return { id: "settings-sync", section: "library" };
  const id = HASH_ALIASES[raw] ?? raw;
  if (isSection(id)) return { id: "", section: id };
  // an old category as a hash (`#battery`): the part of the pane it became
  if (isLegacySection(id)) return { id: LEGACY_SECTIONS[id].anchor, section: LEGACY_SECTIONS[id].section };
  const hit = SETTINGS.find((e) => e.target.includes(`#${id}`));
  return { id, section: hit?.section ?? ANCHORS[id] ?? null };
}

/**
 * Text folded for matching: lower case (Turkish dotted and dotless i alike), no accents, so "kulaklik", "KULAKLIK"
 * and "kulaklık" all find Kulaklık, and "muzik" finds müzik.
 */
export function fold(s: string): string {
  return s
    .replace(/İ/g, "i")
    .replace(/I/g, "i")
    .toLowerCase()
    .replace(/ı/g, "i")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

const text = (k: MsgKey | undefined, d: Partial<Record<MsgKey, string>>): string =>
  k ? (d[k] ?? "").replace(/\{\w+\}/g, " ") : "";

/** a setting's label in the app's language (`t` is the page's translator) */
export function entryLabel(e: SettingEntry, t: (k: MsgKey) => string): string {
  return e.label ? t(e.label) : (e.name ?? e.id);
}

/** every label a setting carries, in English and Turkish, folded: what "typed as shown" is compared with */
export function labelsOf(e: SettingEntry): string[] {
  const keys = [e.label, ...(e.also ?? [])].filter((k): k is MsgKey => !!k);
  return [...new Set([...keys.flatMap((k) => [text(k, en), text(k, tr)]), e.name ?? ""].map(fold))].filter(
    Boolean,
  );
}

interface Indexed {
  entry: SettingEntry;
  /** the folded full labels (`labelsOf`) */
  exact: string[];
  label: string[];
  syn: string[];
  rest: string[];
}
let INDEX: Indexed[] | null = null;
function index(): Indexed[] {
  if (INDEX) return INDEX;
  const words = (s: string) => fold(s).split(" ").filter(Boolean);
  INDEX = SETTINGS.map((entry) => {
    const meta = SECTION_META[entry.section];
    const exact = labelsOf(entry);
    return {
      entry,
      exact,
      label: words(exact.join(" ")),
      syn: words(entry.syn ?? ""),
      rest: words(
        [
          text(entry.help, en),
          text(entry.help, tr),
          text(meta.title, en),
          text(meta.title, tr),
          meta.syn,
        ].join(" "),
      ),
    };
  });
  return INDEX;
}

/** what a query word is worth in a setting's label, its synonyms, and its help or category */
const MAJOR = [6, 4, 2];
const MINOR = [3, 3, 2];
/** what a whole label typed as shown is worth: more than any sum of word matches */
const EXACT = 1000;

export interface SearchGroup {
  section: SectionId;
  entries: SettingEntry[];
}

/**
 * Every setting whose label, help text or synonyms (English and Turkish, whatever the app's language) hold each
 * word of the query, as a word or the start of one; the best first (label words before help words), grouped by
 * category, the category with the best match first. A query that is a setting's whole label, as the page shows it in
 * either language, puts that setting first whatever else holds its words.
 */
export function searchSettings(query: string, opts: { app?: boolean } = {}): SearchGroup[] {
  const whole = fold(query);
  const q = whole.split(" ").filter(Boolean);
  if (!q.length) return [];
  const scored: Array<{ e: SettingEntry; score: number; at: number }> = [];
  index().forEach(({ entry, exact, label, syn, rest }, at) => {
    if (entry.only === "app" && !opts.app) return;
    if (entry.only === "web" && opts.app) return;
    // a word in the label counts most, then a synonym (chosen for this setting), then its help or its category
    const worth = entry.minor ? MINOR : MAJOR;
    let score = exact.includes(whole) ? EXACT : 0;
    for (const w of q) {
      const tier = [label, syn, rest].findIndex((ws) => ws.some((l) => l.startsWith(w)));
      if (tier < 0) return;
      const ws = [label, syn, rest][tier]!;
      score += worth[tier]! - (ws.includes(w) ? 0 : 1);
    }
    scored.push({ e: entry, score, at });
  });
  const groups = new Map<SectionId, Array<{ e: SettingEntry; score: number; at: number }>>();
  for (const s of scored) groups.set(s.e.section, [...(groups.get(s.e.section) ?? []), s]);
  return SECTIONS.filter((s) => groups.has(s))
    .map((section) => ({
      section,
      best: Math.max(...groups.get(section)!.map((x) => x.score)),
      entries: groups
        .get(section)!
        .sort((a, b) => b.score - a.score || a.at - b.at)
        .map((x) => x.e),
    }))
    .sort((a, b) => b.best - a.best || SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section))
    .map(({ section, entries }) => ({ section, entries }));
}
