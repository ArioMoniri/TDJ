export type Rhythm =
  | "tango"
  | "vals"
  | "milonga"
  | "cancion"
  | "foxtrot"
  | "pasodoble"
  | "ranchera"
  | "zamba"
  | "polca"
  | "estilo"
  | "corrido"
  | "tonada"
  | "shimmy"
  | "candombe"
  | "marcha"
  | "other"
  | "unknown";
export type DanceRhythm = "tango" | "vals" | "milonga";
export type Era =
  | "guardia-vieja"
  | "guardia-nueva"
  | "golden-early"
  | "golden-peak"
  | "golden-late"
  | "post-golden"
  | "nuevo"
  | "contemporary"
  | "unknown";
export type EraPreset =
  | "golden"
  | "golden-extended"
  | "guardia-vieja"
  | "post-golden"
  | "nuevo"
  | "contemporary"
  | "all";

export interface Song {
  id: string;
  title: string;
  rhythm: Rhythm;
  rhythmCode?: string;
  orchestra: string;
  orchestraId: string;
  singer: string | null;
  singerId: string | null;
  vocal: boolean;
  year: number | null;
  date?: string | null;
  era: Era;
  album?: string | null;
  notes?: string | null;
  selection?: boolean;
  source?: string;
  /** seconds; filled from Spotify cache or default estimate */
  durationSec?: number;
  /** cached streaming identifiers */
  spotify?: {
    uri: string;
    url?: string;
    durationMs?: number;
    album?: string;
    popularity?: number;
    /** "Artist – Title" of the match (round 15: re-validated before an export uses it) */
    matched?: string;
    /** round 21: the album's release date as Spotify dates it (judged by the match rules) and when it was checked */
    release?: string;
    checkedAt?: string;
  } | null;
  /** 0..100; computed */
  energy?: number;
  bpm?: number;
  /** 0..5 from the reference corpus (how often it appears in reference sets) */
  fame?: number;
  /** corpus role inside a tanda (reference sets): opener / closer / anytime / cumparsita */
  role?: "opener" | "closer" | "anytime" | "cumparsita";
  /** year ends in 0 without a dated session, or a "1940/70" range: decade placeholder */
  yearApprox?: boolean;
  /** radio / live / acetate transcription or an "inéditos" compilation (index build): never inside a tanda by default */
  transcription?: boolean;
  /** ids of duplicate rows merged into this one at index build (user edits keyed by them still apply) */
  altIds?: string[];
  /** a collection-reissue copy (Altaya, Magenta, "coleccionistas" sets): never inside a tanda while the family has others (round 10) */
  reissue?: boolean;
  /** round 10: a pre-1946 side whose resolved stream is over 3:20 or 115 % of its family's median: a later re-recording */
  streamSuspect?: boolean;
  rhythmOriginal?: string;
  note?: string | null;
  /** round 13: the "1933/48" range of a compilation row whose year was cleared at index build */
  dateRange?: [number, number];
  /** round 13: the user's heatmap grade for this orchestra, mode and year (0 avoid … 4 fantastic; data/index/coverage.json) */
  heat?: import("./knowledge").HeatGrade;
  /** round 14: alternative titles moved out of the display title at index build (dedications, glosses, lyric variants) */
  altTitles?: string[];
  /** round 14: no recording date and an album that names neither the orchestra nor the singer (a mixed compilation) */
  undatedCompilation?: boolean;
  /** round 14: fame 0 under a title another orchestra made famous the same year (dancer R14-4b, R14-13) */
  suspectCredit?: boolean;
  /** round 14: the length is estimateDuration() (no measured stream): shown as "≈", never judged against a length band */
  durationEstimated?: boolean;
  /**
   * round 16 (export matching, discography M2): the later takes of this title the index knows by the same orchestra
   * (≥ 5 years on) or the same singer's own later recording — a stream must then show positive evidence of this side
   */
  laterTakes?: Array<{ year: number; singer?: string | null }>;
  /** round 16 (M5): the years the same orchestra recorded this title with a singer (on an instrumental row) */
  vocalTwins?: number[];
  /** analysed audio features (data/cache/audio/features.json or user database) */
  audio?: import("./audio/dsp").AudioFeatures | null;
  /** resolved streaming/preview track (data/cache/resolve/tracks.json) */
  resolved?: import("./audio/index").ResolvedTrack | null;
  /** round 21: the DJ's loudness correction (dB); the catalogue fills `level` from it or from Deezer's gain */
  gainDb?: number;
  /** round 21: rhythm-led (estribillista) or singer-led (cantor) — the DJ's correction, else data/knowledge/vocal_styles.json */
  vocalStyle?: "estribillo" | "cantor";
  /** round 21: where vocalStyle came from */
  vocalStyleSource?: "dj" | "knowledge" | "heuristic";
  /** round 21: the measured tempo a tanda's cohesion reads, and where it came from (the DJ's bpm wins) */
  tempo?: { bpm: number; source: "dj" | "deezer" | "audio" | "index"; fetchedAt?: string };
  /** round 21: the measured loudness (dB) a tanda's cohesion reads (the DJ's gainDb wins over Deezer's gain) */
  level?: { gainDb: number; source: "dj" | "deezer"; fetchedAt?: string };
  /** round 21: the Deezer track record (data/cache/deezer/tracks.json: id, bpm, gain, release, fetchedAt) */
  deezer?: {
    id: string;
    bpm?: number | null;
    gain?: number | null;
    release?: string | null;
    fetchedAt?: string;
  } | null;
}

export interface OrchestraProfile {
  id: string;
  name: string;
  aliases?: string[];
  style: "rhythmic" | "lyrical" | "dramatic" | "guardia" | "nuevo" | "contemporary" | "balanced";
  /** 0..100 baseline intensity */
  energy: number;
  /** per-rhythm bpm hints */
  bpm?: Partial<Record<DanceRhythm, [number, number]>>;
  /** preferred phase of the night */
  phase?: Array<"warmup" | "build" | "peak" | "cooldown" | "any">;
  /** never program this orchestra before this fraction of the night (0..1) */
  notBefore?: number;
  /** energy adjustment per sub-era, e.g. { "golden-late": +8 } */
  eraShift?: Partial<Record<Era, number>>;
  vocalShift?: number;
  instrumentalShift?: number;
  singers?: Record<string, [number, number]>;
  notes?: string;
  tier?: 1 | 2 | 3; // 1 = core golden-age orchestra for any milonga, 2 = secondary, 3 = rarely for dancing
  /** curated knowledge (data/knowledge/orchestra_profiles.json); see docs/MUSICALITY.md "Profile fields" */
  maxPerNight?: number | Record<string, number>;
  notAfter?: number;
  neverClose?: boolean;
  nonDanceTitles?: string[];
  nonDanceSingers?: string[];
  singerDanceable?: Record<string, boolean>;
  singerShift?: Record<string, number>;
  bestYears?: [number, number];
  subPeriods?: Array<{
    years: [number, number];
    phase?: string[];
    difficulty?: number;
    danceable?: string;
    note?: string;
    /** the orchestra's best sub-period: ×1.5 in the phases it names (round 10) */
    preferred?: boolean;
  }>;
  followWith?: string[];
  shareOfNightMax?: number;
  warmupOnly?: { vocal?: boolean; years?: [number, number] };
  difficulty?: number;
  cumparsitaVersions?: number[];
  /** "do not place at the main peak" (Rodríguez, Donato): never fills a planned peak slot (round 9) */
  avoidMainPeak?: boolean;
  /** "use as a tango-only orchestra" (Demare): its vals and milonga families step back ×0.15 (round 9) */
  tangoOnly?: boolean;
  /** singer → stints [[from, to], …]: a tanda never crosses from one stint into another (round 13, cohesion R3a) */
  singerStints?: Record<string, Array<[number, number]>>;
  /** round 13: per-family best / ok year bands (best-years review §2), read with familyBand() */
  bands?: import("./knowledge").FamilyBands;
  /** round 13: the reviewer's families rated above the user's heatmap; ignored unless ComposeOptions.bandOverrides */
  bandOverrides?: import("./knowledge").FamilyBands;
  /** round 13: golden-night core / edge bands and the colour flag (golden-age review §2) */
  goldenBands?: import("./knowledge").GoldenBands;
  /** round 13: "hard" = a hard-driving rhythmic orchestra (R+ in the transitions model: D'Arienzo, Biagi, Tanturi) */
  drive?: "hard";
  /** round 13: curated line-up breaks a tanda never crosses (D'Arienzo instrumentals 1938-07, 1940-06) */
  lineupBreaks?: import("./knowledge").LineupBreak[];
}

export interface Cortina {
  id: string;
  title: string;
  artist: string;
  genre: string;
  culture: string; // e.g. "global", "turkish", "greek", "persian", "balkan", "brazilian", "latin", "italian", "french", "kpop", "afrobeats"
  language?: string;
  energy: number; // 0..100
  year?: number;
  trend?: boolean;
  startSec?: number; // suggested cue-in
  lengthSec?: number;
  /** round 16: the Spotify record (data/cache/spotify/cortinas.json), judged by the cortina match rules (M7) */
  spotify?: { uri: string; url?: string; durationMs?: number; album?: string; matched?: string } | null;
  /** "intro-only", "once-a-night", "late-night", "danceable-risk", "theme:<family>", "tempo:up|medium|slow", "mood:<word>" */
  tags?: string[];
  /** resolved streaming/preview track (data/cache/resolve/cortinas.json) */
  resolved?: import("./audio/index").ResolvedTrack | null;
  /** 2026-11: where the cortina is recognisable (data/cache/cortina_hooks.json): the chorus, else the first vocal line */
  hook?: import("./hooks").CortinaHook | null;
  /**
   * 2026-11 (rooms): the DJ chose this cortina for its gap; the night's mending (insert.ts mendNightCortinas) and a
   * change of the cortina settings keep it where an automatic one is re-picked
   */
  picked?: boolean;
}

export type Phase = "warmup" | "build" | "peak" | "cooldown" | "close";

export interface Slot {
  index: number;
  rhythm: DanceRhythm;
  size: number;
  targetEnergy: number;
  phase: Phase;
  /** fraction of the night 0..1 */
  position: number;
  /** a planned summit of the arc (round 9): peak-phase orchestras only, energy ≥ target − 4 */
  peak?: boolean;
}

/** 2026-12: one of the DJ's signals on a tanda's draw (Tanda.taste) */
export interface TasteFactor {
  kind: "learned" | "floor" | "rested" | "asked" | "skipped";
  factor: number;
  /** 2026-12: for "asked", what the DJ's note said ("more D'Arienzo") */
  label?: string;
}

export interface Tanda {
  index: number;
  rhythm: DanceRhythm;
  /**
   * the early D'Arienzo chair the family split rebuilt (vmRepeat.ts mendDarienzoFamily): the step into it may reach
   * DA_SPLIT_STEP behind a cortina (strict.ts energyStep)
   */
  familySplit?: "darienzo";
  orchestra: string;
  orchestraId: string;
  singer: string | null;
  vocal: boolean;
  yearRange: [number, number] | null;
  era: Era;
  songs: Song[];
  energy: number; // mean
  energyCurve: number[]; // per song
  targetEnergy: number;
  phase: Phase;
  /** orchestra style (profile) at build time, so the scorer can check context compliance without the catalogue */
  style?: OrchestraProfile["style"];
  durationSec: number;
  cortina: Cortina | null;
  /** 0..100 mean analysed-audio compatibility between consecutive tracks (undefined when no features) */
  cohesion?: number;
  locked?: boolean;
  note?: string;
  /** why the engine chose it (shown in the UI) */
  reason?: string;
  /**
   * 2026-12: which of the DJ's own signals moved this tanda's family in its slot, as the bounded factors the draw
   * used (learned: the DJ's edits and rated nights; floor: dancer favourites and praise; rested: played in the last
   * nights). Absent when none did. The "Why this tanda" line reads it.
   */
  taste?: TasteFactor[];
  /** reserved for the birthday vals (rules.birthdayValsAt) */
  birthday?: boolean;
  /** 2026-12: the gentle first tanda the DJ chose (options.openingStyle "soft", opening.ts) */
  softOpening?: boolean;
  /** built for a planned peak slot (round 9) */
  peak?: boolean;
  /** round 13: the user's heatmap over the sides: the lowest and the mean grade (sides with a grade) */
  heat?: { min: number; mean: number; label: string };
  /** round 13: the family's best / ok / outside band over the sides (the weakest side's) */
  band?: import("./knowledge").FamilyBand;
  /** round 13: golden-night class of the sides (core, edge, other) */
  golden?: import("./knowledge").GoldenClass;
  /** round 13 (cohesion R3): the tanda crosses a singer stint, a ≥ 18-month recording gap or a line-up break */
  crossesBreak?: boolean;
  /** round 13 (cohesion §4.1): the smallest year spread any tanda of this family could reach tonight */
  spreadFloor?: number;
  /** round 13 (cohesion R7): a vals pool too small for the 2-year cap (cap + 1 inside one stint) */
  poolSmall?: boolean;
  /**
   * round 21: the DJ kept this tanda as is ("Keep my tanda as is", or a hand-made tanda): no rule, fixer or repair
   * edits it, and the strict panel reports what it breaks as a DJ exception, never a fault. Implies `locked`.
   */
  pinned?: {
    by: "dj";
    reason?: string;
    at?: string;
    /**
     * the DJ approved this tanda as it is for ONE night although it breaks these rules ("Do it as I said",
     * editCheck.ts): honoured only in the night with this id, never a template and never a compose signal
     */
    exception?: { nightId: string; rules: string[] };
  };
  /** round 21: "skip tonight" — the player passes over it (its tracks and the cortina after it); exports keep it */
  bypass?: boolean;
  /** 2026-11: the DJ reordered this tanda's songs by hand (Compose, the inspector, History) */
  djOrder?: boolean;
}

export interface PlaylistStats {
  tandas: number;
  tracks: number;
  durationSec: number;
  byRhythm: Record<DanceRhythm, number>;
  orchestras: Record<string, number>;
  vocalRatio: number;
  energyArc: number[];
  targetArc: number[];
  arcFit: number; // 0..1
  /** mean applied cortina length (s) */
  cortinaSec?: number;
  /** real clock of the night with gaps and planned cortina stops (from the booth plan); durationSec stays the sum of recordings */
  wallClockSec?: number;
  /** total planned silence between items (s) */
  gapsSec?: number;
  /** the requested cortina pool could not carry the night (fewer than 8 distinct cues): what was used instead */
  cortinaFallback?: string;
  /** round 15: a night-shape setting (opener, última, closer) the year range could not satisfy, and what played
   * instead ("opener: …", "ultima: …", "closer: …") — the panel reads it, the UI shows it */
  settingFallbacks?: string[];
  /** RMSE of delivered vs target energy over the tandas (round 9) */
  arcRmse?: number;
  /** vocal share of the tango tandas (round 9: 0.55–0.75 in a golden night) */
  vocalTangoShare?: number;
  /** round 13: share of the sides from heatmap grade ≥ 3 years (good / fantastic) */
  heatBestShare?: number;
  /** the planned peak slots and what they delivered (round 9) */
  peaks?: Array<{ index: number; energy: number; target: number; orchestra: string }>;
  /**
   * 2026-11 (debug, read by the e2e): the dancer favourites the family draw weighed, per family and slot role — the
   * factor and the family's rank / share of the slot's weight with and without it (the best slot of its role)
   */
  favourites?: import("./favourites").FavouriteTrace[];
}

export interface Playlist {
  id: string;
  name: string;
  createdAt: string;
  options: ComposeOptions;
  tandas: Tanda[];
  closing: Song | null; // La Cumparsita
  /** round 21: the closing version is the DJ's choice — the panel reports what it breaks as a DJ exception */
  closingPinned?: { by: "dj"; reason?: string; at?: string };
  /** optional La Cumparsita played before the first tanda (rules.openWithCumparsita) */
  opening?: Song | null;
  /** show / performance breaks inserted after a tanda index */
  breaks?: Array<{ afterTanda: number; minutes: number; label: string }>;
  stats: PlaylistStats;
  score: ScoreCard;
  /** the night's timing plan (gaps, cortina stops and fades, gain priors) shared by the booth and the exports */
  booth?: import("./booth").BoothPlan;
  /** 2026-11: an imported playlist's source (service, playlist id, link), kept so a sync can write back to it */
  imported?: import("./playlistImport").ImportSource;
}

export interface ScoreFactor {
  key: string;
  label: string;
  weight: number;
  score: number;
  detail: string;
}
export interface ScoreCard {
  total: number;
  factors: ScoreFactor[];
  verdict: string;
  /** hard failures that capped the total at 60 (undated tanda, duration off, wrong rhythm, cap broken, bootleg última) */
  reasons?: string[];
}

export interface ComposeOptions {
  hours: number;
  /**
   * 2026-12: how the night opens — "classic" (unset, the default: the canon openers, about energy 52) or "soft" (a
   * gentle first tanda near 44; opening.ts)
   */
  openingStyle?: "classic" | "soft";
  name?: string;
  eras: EraPreset[];
  /** "classic" = TTVTTM, "vals-heavy" = TVTM, "milonga-heavy" = TMTV, "tango-only" */
  pattern: "classic" | "TTVTTM" | "TTVTTM-strict" | "TVTM" | "TMTV" | "tango-only" | "custom";
  customPattern?: string; // e.g. "TTVTTM"
  tangoTandaSize: 3 | 4 | 5;
  valsTandaSize: 3 | 4;
  milongaTandaSize: 3 | 4;
  /** energy shape inside a tanda */
  tandaShape: "rise" | "rise-settle" | "hammock" | "flat" | "peak-middle";
  /** night arc model */
  arc: "classic-two-peaks" | "single-peak" | "marathon-plateau" | "gentle";
  /**
   * explicit arc shape over the model: "single" = one peak, "double" = two peaks with a real dip between and the
   * última still highest (nights ≥ 3 h; shorter nights fall back to single). Unset = the arc model's own shape.
   */
  arcShape?: "single" | "double";
  /** restrict the pool to recording years (inclusive), inside the era preset: e.g. [1935, 1945] */
  yearRange?: [number, number];
  cortinaStyle: "family" | "matched" | "constant" | "none";
  cortinaCultures: string[]; // ["global"] or ["turkish","greek"...]
  cortinaGenres?: string[];
  cortinaTrend?: "trend" | "classic" | "mixed";
  /**
   * 2026-11 (rooms → Night settings): "auto" — the engine picks every cortina (a change of the settings re-picks
   * them all); "pick" — the DJ chooses per tanda and the engine fills only the gaps left open. Unset: "auto".
   */
  cortinaChoice?: "auto" | "pick";
  /**
   * Round 19: the night is meant for Spotify (the default): the cortina planner draws only cues with a checked Spotify
   * record, a family with none falls back to a compatible family (said in stats.settingFallbacks), and the strict
   * panel's `cueSpotify` flags a cue without one. `false` (a night played from files) lifts the filter.
   */
  spotifyCortinas?: boolean;
  cortinaLengthSec: number;
  /**
   * 2026-11 (Settings → Cortinas → "Start cortinas at the chorus (recognisable)", on unless false): each cortina's
   * `startSec` is its hook (data/cache/cortina_hooks.json), validated so start + length fits the recording; false = 0.
   */
  cortinaHookStart?: boolean;
  closeWithCumparsita: boolean;
  /** round 21: the tanda coherence rules (voice, vocal style, tempo and level bands, the big four), all on by default */
  tandaRules?: TandaRules;
  /** round 21: preferences learned from the DJ's edits (the user's memory; merged over the repo-level store) */
  learned?: LearnedPreferences;
  /**
   * 2026-11: dancer favourites (favourites.ts) — the decayed table the web builds from the DJ's memory, or the tracker
   * itself. A favourite weighs more in the slot role where it filled the floor (bounded); `off` = compose as without.
   */
  favourites?: import("./favourites").FavouriteTable | import("./favourites").DancerFavourites;
  /** night rules that DJs toggle per event (all optional; era presets set sensible defaults) */
  rules?: NightRules;
  /** minimum tandas between repeats of the same orchestra */
  orchestraRepeatGap: number;
  singerRepeatGap: number;
  avoidTitleRepeats: boolean;
  /** what recent sets (agent memory) already played: families and titles are down-weighted so nights differ */
  recent?: {
    tandaKeys?: string[];
    titles?: string[];
    /** 2026-11: each recent tanda's side set (sorted song ids, comma-joined): a learned template heard lately rests */
    sideSets?: string[];
  };
  maxYearSpread: number; // within a tanda
  mixVocalInstrumental: boolean; // false = strict
  includeOrchestras?: string[];
  excludeOrchestras?: string[];
  onlySelection?: boolean;
  requireSpotify?: boolean;
  seed?: number;
  floorMood?: "traditional" | "balanced" | "energetic" | "romantic";
  avgTrackSec?: number;
  /** measured mean track length per rhythm for the active pool (set by compose) */
  trackSecByRhythm?: Partial<Record<DanceRhythm, number>>;
  locale?: string;
  /** situational context (season, weather, event type…) → factor shifts from data/knowledge/context_factors.json */
  context?: ComposeContext;
  /** per-user database overrides (rules, profiles, songs, cortinas) merged at compose time */
  overrides?: UserOverrides;
  /**
   * keys the DJ set explicitly tonight (the web sends only touched/pinned keys plus this list);
   * context shifts never touch an explicit key. Absent = every key present in the request is explicit.
   */
  explicit?: string[];
  /** what the context model changed and what it left alone because the key was explicit (set by compose) */
  contextApplied?: { applied: string[]; skipped: string[] };
  /** −1..1: vocal families up (+) or down (−); fed by context vocalRatioShift and the vocal/instrumental feedback */
  vocalBias?: number;
  /** context tempo shift (bpm-ish): slower orchestras win when negative */
  tempoShift?: number;
  /** orchestras an era preset prefers (weight ×3) without excluding the rest */
  preferOrchestras?: string[];
  /** families (orchestra + singer, optional years) a night should carry (weight ×3 while unused); golden: the 1935–45 canon */
  preferFamilies?: PreferredFamily[];
  /** beginner floors: families above this profile difficulty are avoided */
  maxDifficulty?: number;
  /** round 13: also apply the reviewer's band overrides (families rated above the user's heatmap; off by default) */
  bandOverrides?: boolean;
}

/** Round 21: tanda coherence settings (packages/core/src/coherence.ts; unset = the default, on) */
export interface TandaRules {
  /** a tanda is all instrumental or all vocal (default on; `mixVocalInstrumental: true` turns it off) */
  voice?: boolean;
  /** vocal tandas: "either" (default: rhythm-led or singer-led, never mixed), "singer-led" (cantor sides only),
   * "rhythm-led" (estribillista sides only), "off" (not checked) */
  vocalStyle?: "either" | "singer-led" | "rhythm-led" | "off";
  /** the measured tempo of a tanda's sides within a band (default on) */
  bpmBand?: boolean;
  /** the measured loudness of a tanda's sides within a band (default on) */
  levelBand?: boolean;
  /** Di Sarli, D'Arienzo, Troilo, Pugliese spread over the night's quartiles, never back to back (default on) */
  bigFour?: boolean;
  /** tandas between two of the same big-four orchestra (default 5; never fewer than the orchestra gap) */
  bigFourGap?: number;
  /** where the night rises and falls: "between" (default: each tanda keeps one tone, the changes happen between
   * tandas) or "inside" (a tanda may build gently inside, the round-20 behaviour) */
  tone?: "between" | "inside";
}

/** Event-level rules a DJ chooses per night. */
export interface NightRules {
  /**
   * 2026-11: the share of nights (0–1) a learned DJ tanda plays word for word (learn.ts TEMPLATE_SHARE, 1 in 3 by
   * default); on the other nights its family plays with another selection of its sides when it has one
   */
  templateShare?: number;
  /** round 21: where La Cumparsita plays — "open" (before the first tanda, a version matching it), "close" (after
   * the última), "both" (the default), "none". Unset: openWithCumparsita / closeWithCumparsita decide (legacy). */
  cumparsita?: "open" | "close" | "both" | "none";
  /** round 21: the closing La Cumparsita by the última's orchestra near its years (harmony); off = another orchestra */
  cumparsitaHarmony?: boolean;
  /** round 21: "Last 4 tandas tango only" — the player bypasses every vals / milonga among the last four tandas */
  lastFourTango?: boolean;
  /** play La Cumparsita as the very first track too (some Buenos Aires and festival openings) */
  openWithCumparsita?: boolean;
  /** 1 = single closing Cumparsita (Europe); 2 = Buenos Aires style: Cumparsita closes the última tanda AND a final standalone version */
  cumparsitaCount?: 1 | 2;
  /** a vals tanda is reserved for a birthday vals; position as fraction of the night (e.g. 0.6) */
  birthdayValsAt?: number | null;
  /** a show / performance break: insert a cortina-free gap at this fraction; the engine re-ramps energy after it */
  showBreakAt?: number | null;
  showBreakMinutes?: number;
  /** última tanda rule */
  ultimaRule?: "emotional-vocal" | "d-arienzo-rhythmic" | "pugliese" | "any";
  /** first tanda rule */
  openerRule?: "canon" | "lyrical" | "rhythmic" | "any";
  /** round 15: the orchestra that opens the night (an orchestra id; unset = auto, the opener rule decides) */
  openerOrchestra?: string;
  /** round 15: the última's orchestra (unset = auto, the última rule decides) and its singer (null = instrumental,
   * unset = any of its families) */
  ultimaOrchestra?: string;
  ultimaSinger?: string | null;
  /** round 15: the closing side after the última — auto (La Cumparsita, in range when it can), in-range (La
   * Cumparsita from the night's years only), felicia (Felicia instead), none */
  closer?: "auto" | "in-range" | "felicia" | "none";
  /** round 15: how many tandas the warm-up lasts (the arc plans them gentle); unset = the arc's own */
  warmupTandas?: number;
  /** round 15: the cool-down before the última — "lift" (the arc's own end lift) or "gentle" (6 points softer) */
  cooldown?: "lift" | "gentle";
  /** 2026-12: the night's last vals — "auto" (the arc's own plan) or "gentle" (its slot planned 8 points softer and
   * never a summit: the soft last vals the DJs' reviews ask for, strict R16-7). Off (auto) by default. */
  finalVals?: "auto" | "gentle";
  /** at most one Pugliese tanda per night (false allows two in long marathons) */
  puglieseOnce?: boolean;
  /** allow one "colour" tanda (foxtrot, Pirincho milongas, Hugo Díaz) */
  colourTanda?: boolean;
  /** allow mixed-orchestra milonga/vals tandas */
  mixedMilongaVals?: boolean;
  /** cortina after the last tanda before the Cumparsita */
  cortinaBeforeCumparsita?: boolean;
  /**
   * 2026-11 (Settings → Night → "The last La Cumparsita"): how the night closes — "after-cortina" (the última, its
   * cortina, La Cumparsita), "straight" (La Cumparsita straight after the última, no cortina), "in-tanda" (4 + 1: La
   * Cumparsita as the fifth side of a four-side última, the same orchestra preferred), "own-tanda" (a tanda of one
   * after its own cortina), "none". Unset: the legacy keys decide (closeWithCumparsita, cortinaBeforeCumparsita), so a
   * stored night keeps its format exactly. Set, it decides the closing; `cumparsita` then decides the opening only.
   */
  closingFormat?: "after-cortina" | "straight" | "in-tanda" | "own-tanda" | "none";
  /** let undated / placeholder-year / transcription rows into tandas (off: they never build one) */
  allowUndated?: boolean;
  /** at most this many instrumental tango tandas before the first vocal one (golden nights: 2; the early D'Arienzo counts) */
  maxInstrumentalBeforeVocal?: number;
  /** vocal share band for the tango tandas of the night (golden: [0.55, 0.75]); the composer steers inside it */
  vocalShare?: [number, number];
}

/** a family a night should carry: orchestra + singer (null = instrumental) within a year window */
export interface PreferredFamily {
  id: string;
  orchestraId: string;
  singer: string | null;
  years?: [number, number];
}

/** Round 21: what TDJ learned from the DJ's hand edits (packages/core/src/learn.ts) */
export interface LearnedPreferences {
  /** song id → −1 … 3 (chosen +1 each time, replaced −0.5) */
  sides?: Record<string, number>;
  /** `${orchestraId}|${normTitle(singer)}|${rhythm}` → −1 … 3 */
  families?: Record<string, number>;
  /** tandas the DJ pinned, reusable as templates */
  templates?: Array<{ id: string; rhythm: string; name: string; songIds: string[]; at: string }>;
  /** the edits it learned from (newest first, 100 kept) */
  edits?: Array<{ at: string; playlistId: string; added: string[]; removed: string[]; note?: string }>;
  /**
   * thumbs up / down on composed nights (likes.ts), kept per night id so a toggle or an undo takes back exactly what
   * the rating added; read at compose next to `families` (summed, capped by LIKE_WEIGHTS)
   */
  likes?: Record<string, NightLike>;
  /**
   * the DJ's overrides of the repo-level store (data/knowledge/dj_preferences.json, the featured night's edits),
   * kept in the DJ's memory and sent with the request: the store switched off, a rule reweighted or deleted (rule ids
   * as learnedRules gives them). mergeLearned applies them; the repo file itself never changes at runtime.
   */
  repo?: RepoLearnedOverrides;
  /** the repo-level store only: the featured night's night-level choices (scripts/featured_learned.ts); shown, not applied */
  night?: FeaturedNightChoices;
  /** 2026-11: tandas the DJ praised (praise.ts): feedback, each read as one "Floor full ♥" on the tanda */
  praise?: TandaPraise[];
  /**
   * 2026-11 (succession.ts): `${orchestraA}>${orchestraB}` → −1 … 3, the tanda pairs the DJ made by hand (a replaced
   * tanda: the pairs into and out of the new one +1, the old ones −0.5); a nudge inside PAIR_LIMITS, never a rule
   */
  pairs?: Record<string, number>;
  /** 2026-11 (floor.ts): what the floor reactions taught — tanda pairs and energy steps, small capped nudges */
  floor?: FloorLearned;
  /**
   * 2026-12 (signals.ts): when the DJ last chose (or took out) a family / side by hand: `f:<family>` / `s:<id>` → ISO
   * date. A stamped weight moves on the stronger, fading hand curve; the DJ's own store only (never the repo's).
   */
  hand?: Record<string, string>;
  /** 2026-12 (signals.ts): what the DJ's notes asked for (parsed offline, or by the AI on the DJ's request) */
  asks?: NoteAsk[];
  /** note asks the DJ forgot (`${id}@${at}`): the note stays, the ask is not read again */
  forgotAsks?: string[];
  /** 2026-12 (signals.ts): sides the DJ skipped early while playing (on device): song id → count, last time, family */
  skips?: Record<string, { n: number; at: string; family: string }>;
  updatedAt?: string;
}

/** 2026-12 (signals.ts): one structured preference read from the DJ's note, with its provenance */
export interface NoteAsk {
  /** `${kind}:${target}:${polarity}:${when}` */
  id: string;
  kind: "orchestra" | "singer" | "rhythm" | "era" | "energy" | "cortina";
  /** orchestra id, normalised singer name, "vals" / "milonga", "1940" / "golden", "energy", "length" */
  target: string;
  /** what it says, short ("more D'Arienzo") */
  label: string;
  polarity: 1 | -1;
  /** 2 for an outright "no" */
  strength: 1 | 2;
  /** the part of the night it names: early = before midnight (first half), late = after */
  when?: "early" | "late";
  /** the note's date */
  at: string;
  from: "note" | "ai";
  /** the note's words (first 200 characters) */
  text: string;
}

/**
 * 2026-11 — one tanda the DJ praised on a night: a record of the DJ's feedback (praise.ts). Compose reads only its
 * sides, family, years, role and date, as one "Floor full ♥" on the tanda (favourites.ts withPraise); the neighbours
 * and cortinas are kept as context of what the DJ heard, and are read by nothing. Family keys are learn.ts `familyKey`.
 */
export interface TandaPraise {
  /** `${nightId}#${tanda}` */
  id: string;
  /** the night (Playlist.id) */
  nightId: string;
  /** 0-based tanda index in the night */
  tanda: number;
  rhythm: string;
  /** the tanda's sides, as they were played */
  songIds: string[];
  /** the tanda's family (its first side's orchestra + singer, the tanda's rhythm) */
  family: string;
  /** the tanda's recording years (the favourites tracker's year band) */
  years: [number, number] | null;
  /** the slot role (the tanda's phase) */
  role: Phase;
  /** context: the tanda before (its family and role) */
  prevFamily: string | null;
  prevRole: Phase | null;
  /** context: the cortina between the previous tanda and this one */
  prevCortinaId: string | null;
  /** context: the cortina between this tanda and the next */
  nextCortinaId: string | null;
  /** context: the tanda after (its family and role) */
  nextFamily: string | null;
  nextRole: Phase | null;
  /** the DJ's words */
  reason: string;
  /** an optional short note (the Booth's praise action) */
  note?: string;
  /** the tanda, for the list ("Orchestra · title, title …") */
  name?: string;
  at: string;
  /** the featured night's store, or the DJ in the app (their memory) */
  source?: "featured" | "dj";
}

/**
 * 2026-11 — floor learning (floor.ts): each tanda's floor reaction (Floor full ♥ / OK / Floor emptied) nudges the pair
 * into that tanda and the energy step it took, inside FLOOR_LEARN's caps. One reaction is a nudge, never a rule; the
 * family itself is the dancer-favourites tracker's (favourites.ts). `off`: the DJ switched floor learning off (kept,
 * not read).
 */
export interface FloorLearned {
  off?: boolean;
  /** `${orchestraA}>${orchestraB}` → FLOOR_LEARN.pairMin … pairMax */
  pairs: Record<string, number>;
  /** `${role}|${down|flat|up}` (the step into a tanda of that role) → stepMin … stepMax */
  steps: Record<string, number>;
  /** the reaction each tanda holds (`${nightId}#${index}`), so a changed or taken-back tap moves the weights back */
  taps: Record<string, { reaction: "full" | "ok" | "emptied"; pair?: string; step?: string; at: string }>;
  updatedAt?: string;
}

export interface RepoLearnedOverrides {
  off?: boolean;
  weights?: Record<string, number>;
  deleted?: string[];
}

export interface FeaturedNightChoices {
  cumparsita?: string;
  openingCumparsita?: { id: string; orchestraId: string; matchesFirstTanda?: boolean } | null;
  closingCumparsita?: { id: string; orchestraId: string } | null;
  bigFourQuartiles?: boolean;
  lastFourTango?: boolean;
  cortinaCultures?: string[];
  cortinas?: string[];
  /**
   * tandas the DJ approved as they are in THIS night although they break the default tanda rule (one mode, one
   * singer, close years): a one-time exception scoped to the night's id — never a template, never a compose signal.
   * The strict panel accepts a pinned tanda of that night that matches (by song ids, or by rhythm + orchestras +
   * titles when a take changes).
   */
  exceptions?: NightException[];
}

export interface NightException {
  /** the night it applies to (Playlist.id) */
  nightId: string;
  /** `${rhythm}:${song ids}` (templateIdOf) when recorded */
  tandaId?: string;
  rhythm: string;
  orchestraIds: string[];
  /** normalised titles (normTitle), in order */
  titles: string[];
  /** the DJ's words */
  reason: string;
  /** what it mixes (templateMix) */
  mixed?: Array<"mode" | "singer" | "years">;
  /** the tanda, for the list ("Orchestra · title, title …") */
  name?: string;
  at?: string;
  /** the rule codes the DJ accepted ("Do it as I said": editCheck.ts EditRule); unset = the tanda as a whole */
  rules?: string[];
  /** who approved it: the featured night's edits (the repo store) or the DJ in the app (their memory) */
  source?: "featured" | "dj";
}

/** the settings of a rated night: its "shape" (likes.ts) */
export interface LikedShape {
  hours: number;
  eras: EraPreset[];
  arc: ComposeOptions["arc"];
  arcShape?: ComposeOptions["arcShape"];
  cortinaCultures: string[];
}

/** one rated night's contribution to the learned preferences */
export interface NightLike {
  at: string;
  liked: boolean;
  name: string;
  /** `${familyKey}|${yearBand}` → weight (LIKE_WEIGHTS: positive for a like, scaled-down negative for a dislike) */
  families: Record<string, number>;
  shape?: LikedShape;
}

/** What the AI DJ and the engine remember for a user between sessions (stored in the user's database). */
export interface AgentMemory {
  /** round 21: what TDJ learned from the DJ's edits (swaps, pins, hand-made tandas) */
  learned?: LearnedPreferences;
  /** 2026-11: dancer favourites (favourites.ts): floor reactions, room hearts, repeat evidence */
  favourites?: import("./favourites").DancerFavourites;
  /** the DJ's overrides of the repo-level learned store (the featured night's edits): off, reweighted, deleted */
  repoLearned?: RepoLearnedOverrides;
  /** free-form notes the DJ or the assistant wrote ("this room likes Donato milongas") */
  notes: Array<{ at: string; text: string; source: "dj" | "assistant" }>;
  /** feedback given on sets, kept so the next composition starts from it */
  feedbackHistory: Array<{ at: string; playlistId: string; feedback: string[]; instruction?: string }>;
  /** compact log of sets composed: id, name, hours, era, score, context */
  sets: Array<{
    at: string;
    id: string;
    name: string;
    hours: number;
    eras: string[];
    score: number;
    context?: ComposeContext;
    liked?: boolean;
    /** family keys "orchestraId|singer|rhythm" and normalised titles played, for variety across nights */
    tandas?: string[];
    titles?: string[];
    /** 2026-11: each tanda's side set (sorted song ids, comma-joined), for the learned templates' variety cap */
    sideSets?: string[];
  }>;
  /** learned preferences the assistant may apply by default */
  preferences: Partial<
    Pick<
      ComposeOptions,
      | "eras"
      | "pattern"
      | "customPattern"
      | "tandaShape"
      | "arc"
      | "cortinaStyle"
      | "cortinaCultures"
      | "cortinaTrend"
      | "cortinaLengthSec"
      | "floorMood"
      | "excludeOrchestras"
      | "includeOrchestras"
      | "orchestraRepeatGap"
    >
  > & { rules?: NightRules; context?: ComposeContext };
  updatedAt?: string;
}

export interface ComposeContext {
  season?: "winter" | "spring" | "summer" | "autumn";
  weather?: "clear" | "rain" | "heat" | "humid" | "cold" | "storm" | "snow";
  roomTemp?: "cold" | "comfortable" | "warm" | "hot";
  timeOfDay?: "afternoon" | "evening" | "night" | "late-night" | "sunrise";
  event?: "milonga" | "marathon" | "encuentro" | "festival" | "practica" | "wedding" | "show";
  crowdLevel?: "beginner" | "mixed" | "advanced" | "milonguero";
  crowdSize?: "small" | "medium" | "large";
  region?: "buenos-aires" | "europe" | "istanbul" | "asia" | "us";
  holiday?: "none" | "christmas" | "new-year" | "valentines" | "carnival";
  mood?: "romantic" | "energetic" | "nostalgic" | "playful" | "dramatic" | "elegant";
  dayOfWeek?: "weekday" | "thursday" | "friday" | "saturday" | "sunday";
  ageMix?: "young" | "mixed" | "senior";
  roleRatio?: "balanced" | "leaderSurplus" | "followerSurplus";
  origin?: "locals" | "mixed" | "tourists";
  floorType?: "sprungWood" | "laminate" | "tile" | "sticky" | "outdoor";
  roomSize?: "small" | "medium" | "largeHall";
  acoustics?: "dry" | "moderate" | "reverberant";
  daylight?: "shortDays" | "longDays" | "equatorial" | "temperate" | "startsInDaylight";
}

export interface ContextFactorOption {
  id: string;
  label: string;
  energyShift?: number;
  tempoShift?: number;
  vocalRatioShift?: number;
  valsShare?: number;
  milongaShare?: number;
  cortinaGenres?: string[];
  tandaSizeShift?: number;
  notes?: string;
  evidence?: "strong" | "moderate" | "weak" | "lore";
  arcShift?: Partial<Record<Phase, number>>;
  preferStyles?: string[];
  avoidStyles?: string[];
}
export interface ContextFactor {
  id: string;
  label: string;
  options: ContextFactorOption[];
}
export interface ContextModel {
  factors: ContextFactor[];
  rhythmFeatures?: Record<string, unknown>;
  eraTable?: Record<string, unknown>;
  baseline?: { valsShare?: number; milongaShare?: number; vocalRatio?: number };
  version?: string | number;
}

/** What a user can change in their own deployed database (merged over the repo-hosted index). */
export interface UserOverrides {
  /**
   * partial song edits keyed by song id (year, singer, rhythm, energy, bpm, spotify uri, hide).
   * `hidden: true` hides every copy of that orchestra + title (the Database's duplicates included);
   * `hiddenScope: "copy"` hides that one row only.
   */
  songs?: Record<string, Partial<Song> & { hidden?: boolean; hiddenScope?: "title" | "copy" }>;
  /** recordings hidden by orchestra + title, keyed `${orchestraId}|${normTitle(title)}` (see hideKey()) */
  hiddenTitles?: string[];
  /** orchestra profile edits keyed by orchestraId */
  profiles?: Record<string, Partial<OrchestraProfile>>;
  /** extra or replaced cortinas keyed by id */
  cortinas?: Record<string, Cortina | null>;
  /** engine rule knobs */
  rules?: Partial<
    Pick<
      ComposeOptions,
      | "orchestraRepeatGap"
      | "singerRepeatGap"
      | "maxYearSpread"
      | "tangoTandaSize"
      | "valsTandaSize"
      | "milongaTandaSize"
      | "cortinaLengthSec"
      | "mixVocalInstrumental"
    >
  > & { trackEnergy?: Record<string, number>; notBefore?: Record<string, number> };
  /** extra songs added by the user (e.g. own recordings) */
  addedSongs?: Song[];
  updatedAt?: string;
}
