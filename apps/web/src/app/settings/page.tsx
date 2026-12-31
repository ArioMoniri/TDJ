"use client";
import { describeLearned } from "@tdj/core";
import {
  Brain,
  FolderOpen,
  Globe,
  Hand,
  HardDrive,
  Heart,
  ImageIcon,
  KeyRound,
  Languages,
  ListPlus,
  LoaderCircle,
  Music2,
  Palette,
  Play,
  Server,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Volume2,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { use, useEffect, useState } from "react";
import { About } from "@/components/About";
import { AppConnections } from "@/components/AppConnections";
import { IndicatorSwitches } from "@/components/booth/IndicatorSwitches";
import { SilenceGroup } from "@/components/booth/SilenceSettings";
import { TransitionTemplatesGroup } from "@/components/booth/TransitionTemplates";
import { Connections } from "@/components/Connections";
import { Connectors } from "@/components/Connectors";
import { CrashReports } from "@/components/CrashReports";
import { PopularitySwitch } from "@/components/db/DatabaseFavourites";
import { FeaturedLearned } from "@/components/db/FeaturedLearned";
import { FloorLearning } from "@/components/FloorLearning";
import {
  ActionRow,
  FieldRow,
  FoldGroup,
  Group,
  PickerRow,
  Row,
  SegmentedRow,
  StepperRow,
  SwitchRow,
  Tile,
} from "@/components/Form";
import { KeyboardSettings } from "@/components/KeyboardSettings";
import { LearningSignals } from "@/components/LearningSignals";
import { ModelConnections } from "@/components/ModelConnections";
import { ModelRow } from "@/components/ModelPicker";
import { NightClosingGroup } from "@/components/NightClosing";
import { OwnerContributions } from "@/components/OwnerContributions";
import { PowerSaverGroup } from "@/components/PowerSaver";
import { Sheet } from "@/components/Sheet";
import { SyncSettings } from "@/components/SyncSettings";
import { ResetSection } from "@/components/settings/ResetSection";
import { SettingsShell } from "@/components/settings/SettingsShell";
import { LyricsConnections } from "@/components/song/LyricsConnections";
import { TandaRulesGroup } from "@/components/TandaRules";
import { DataSources } from "@/components/ui/DataSources";
import { KeyLink } from "@/components/ui/KeyLink";
import { Tip } from "@/components/ui/Tip";
import { activeAcp } from "@/lib/ai/client";
import { chosenModel, readCache } from "@/lib/ai/modelList";
import { KEY_PLACEHOLDER } from "@/lib/ai/models";
import { chooseKeyProvider, keyOf, withKey } from "@/lib/ai/settings";
import { saveAiKey } from "@/lib/app/boot";
import { APP, KEYCHAIN_KEY } from "@/lib/app/target";
import { indicatorDefaults } from "@/lib/booth/indicatorList";
import { useIndicatorPrefs } from "@/lib/booth/indicatorPrefs";
import { logConn } from "@/lib/connections/connLog";
import { LINKS } from "@/lib/connections/guides";
import { fingerprint, forgetTest, recordTest, useLastTests, verdictFor } from "@/lib/connections/lastTest";

/** the AI Status row's word: the last test of this key (Connected, Key rejected, Couldn't reach), else Key saved */
function aiVerdictWord(provider: string, key: string): string {
  const v = verdictFor(`ai:${provider}`, fingerprint(key));
  return v === "connected"
    ? tx("guide.state.connected")
    : v === "rejected"
      ? tx("guide.state.rejected")
      : v === "unreachable"
        ? tx("guide.state.unreachable")
        : tx("settings.key_saved");
}

import { mapResponse } from "@/lib/connections/testConnection";
import { whenIdle } from "@/lib/hooks";
import { LOCALE_NAME, lazy, t as tx } from "@/lib/i18n";
import { fade, t as tw } from "@/lib/motion";
import { askNotify, notifySupported } from "@/lib/notify";
import { usePower } from "@/lib/power";
import { LEGACY_SECTIONS, type LegacySectionId, type SectionId, sectionOf } from "@/lib/settingsIndex";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import {
  AI_PROVIDERS,
  type AiProvider,
  CORTINA_STOP_RANGE,
  cortinaStopSec,
  DEFAULT_NAMING,
  DEFAULT_SETTINGS,
  DJ_APPS,
  type DjApp,
  type KeyProvider,
  type UserSettings,
} from "@/lib/types";

const REGIONS: Array<[UserSettings["region"], string]> = lazy(() => [
  ["buenos-aires", "Buenos Aires"],
  ["europe", tx("settings.europe")],
  ["istanbul", tx("settings.istanbul")],
  ["asia", tx("settings.asia")],
  ["us", tx("context.us")],
]);
const THEMES: Array<[UserSettings["theme"], string]> = lazy(() => [
  ["auto", tx("settings.auto")],
  ["light", tx("settings.light")],
  ["dark", tx("settings.dark")],
]);

/*
 * 2026-11 (e2e "add a source" and "add an agent" timed out): the Booth's Audio and On this device groups pull in the
 * whole Booth (its store, engine and sources) and probe the device (outputs, Widevine, Spotify, YouTube). They load
 * on their own once the page is idle after hydration (they sit below the fold), never in the page's first bundle.
 */
const BoothAudioSettings = dynamic(
  () => import("@/components/booth/OutputsView").then((m) => m.BoothAudioSettings),
  { ssr: false },
);
const ControllerSettingsBody = dynamic(
  () => import("@/components/booth/ControllerView").then((m) => m.ControllerSettingsBody),
  { ssr: false },
);
const DeviceSourcesGroup = dynamic(
  () => import("@/components/booth/DeviceSources").then((m) => m.DeviceSourcesGroup),
  { ssr: false },
);
/** renders its children once the main thread has a gap after hydration */
/** where each provider's API key is made (the pages the guided setup links to, lib/connections/guides.ts) */
const AI_KEY_PAGE: Record<KeyProvider, string> = {
  anthropic: LINKS.anthropicKeys,
  openai: LINKS.openaiKeys,
  gemini: LINKS.geminiKeys,
  openrouter: LINKS.openrouterKeys,
};

/**
 * 2026-12: a category that became part of another pane (Appearance and Battery in General, Rooms in Connections). It
 * keeps the old pane's test id and is what an old address (`?section=battery`) scrolls to and lights up.
 */
function Part({ was, children }: { was: LegacySectionId; children: React.ReactNode }) {
  return (
    <div id={LEGACY_SECTIONS[was].anchor} data-settings-part={was} data-testid={`settings-pane-${was}`}>
      {children}
    </div>
  );
}

function WhenIdle({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState(false);
  useEffect(() => whenIdle(() => setOn(true), 1500), []);
  return on ? children : null;
}

/* The dotLottie player loads with the first test result, not with the page. */
const DotLottieReact = dynamic(() => import("@/lib/lottie").then((m) => m.DotLottieReact), {
  ssr: false,
});

type TestState = "idle" | "busy" | "ok" | "fail";

/**
 * Test-connection icon (motion-system.md §3.6): idle → nothing; busy → spinner after a 300 ms grace; ok / fail →
 * the save-pulse / error-mark Lottie plays once in the same 20 px slot (final frame under reduced motion).
 */
function TestIcon({ state }: { state: TestState }) {
  const reduced = useReducedMotion();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (state !== "busy") {
      setLate(false);
      return;
    }
    const id = setTimeout(() => setLate(true), 300);
    return () => clearTimeout(id);
  }, [state]);
  const show = state === "ok" || state === "fail" || (state === "busy" && late);
  return (
    <span className="relative inline-grid h-5 w-5 shrink-0 place-items-center align-middle" aria-hidden>
      <AnimatePresence mode="wait" initial={false}>
        {show && (
          <motion.span
            key={state}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={tw.press}
            className="inline-grid h-5 w-5 place-items-center"
            data-testid={`test-icon-${state}`}
          >
            {state === "busy" ? (
              <LoaderCircle size={15} className="animate-spin" />
            ) : (
              <DotLottieReact
                src={state === "ok" ? "/anim/save-pulse.json" : "/anim/error-mark.json"}
                autoplay={!reduced}
                loop={false}
                dotLottieRefCallback={(d) => {
                  if (reduced) d?.setFrame(23);
                }}
                style={{ width: 20, height: 20 }}
              />
            )}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

/** Provider errors as one human line: "The key was rejected by Anthropic (401). Check it and try again." */
function humanError(provider: AiProvider, status: number, raw: unknown): string {
  const name = AI_PROVIDERS.find(([k]) => k === provider)?.[1] ?? provider;
  const text = typeof raw === "string" ? raw : "";
  // an Anthropic key made at organisation level must name the workspace it bills
  if (/not scoped to a workspace|anthropic-workspace-id/i.test(text))
    return tx("settings.this_key_belongs_to_an_organisation");
  if (status === 429 && /site owner|organiser/i.test(text)) return text;
  // the app's own refusal (src-tauri/src/net.rs), never the provider's: not "the key was rejected"
  if (
    /does not contact that site|Only https requests to a model provider|Only a model completion|No connection\./.test(
      text,
    )
  )
    return tx("settings.tdj_blocked_request", { name, reason: text.replace(/\.$/, "") });
  if (
    status === 401 ||
    status === 403 ||
    /invalid x-api-key|authentication|unauthori[sz]ed|invalid api key/i.test(text)
  )
    return tx("settings.the_key_was_rejected_by_check", { name, p1: status || 401 });
  if (status === 404 || /model.*not (found|exist)|does not exist/i.test(text))
    return tx("settings.does_not_know_this_model_leave", { name, status });
  if (status === 429 || /rate limit|quota/i.test(text))
    return tx("settings.is_rate_limiting_this_key_try", { name, status });
  if (status >= 500 || !status)
    return tx("settings.did_not_answer", { name, status: status || tx("settings.network") });
  const short = text
    .replace(/\{[\s\S]*\}/, "")
    .trim()
    .slice(0, 80);
  return tx("settings.answered", { name, status, p1: short ? `: ${short}` : "" });
}

type Search = Record<string, string | string[] | undefined>;

export default function Settings({ searchParams }: { searchParams: Promise<Search> }) {
  // the category the address names, already in the server's HTML (no flash of General before a deep link). The
  // apps are a static export, which cannot read the query on the server: there SettingsShell reads the address
  // on mount (reading it here stops `next build` with output: "export").
  const sp = APP ? {} : use(searchParams);
  const { settings, setSettings, storageMode, memory, options, setOptions, presetOptions, updateMemory } =
    useStore();
  const learnedLines = describeLearned(memory.learned);
  const router = useRouter();
  const [showKey, setShowKey] = useState(false);
  // 2026-12: the notification switch only where the device has notifications. The server cannot know, and a row
  // that arrives after mount pushes Gaps 44 px down under a finger already on its way; so the row is in the first
  // paint, hidden from the start where the device has none (layout.tsx marks <html class="no-notify">, globals.css)
  const [canNotify, setCanNotify] = useState(true);
  useEffect(() => setCanNotify(notifySupported()), []);
  const [folderFor, setFolderFor] = useState<DjApp | null>(null);
  const [test, setTest] = useState<{ state: TestState; text?: string }>({ state: "idle" });
  /** the organiser's shared key (GET /api/ai/quota): exists, and this DJ's use of today's allowance */
  const [shared, setShared] = useState<{ shared: boolean; limit: number; used: number } | null>(null);
  const [ownKey, setOwnKey] = useState(false);
  useEffect(() => {
    void fetch("/api/ai/quota", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => setShared(j ?? { shared: false, limit: 0, used: 0 }))
      .catch(() => setShared({ shared: false, limit: 0, used: 0 }));
  }, []);
  /** "Checking…" waits 300 ms so a fast answer never flashes it */
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    if (test.state !== "busy") {
      setChecking(false);
      return;
    }
    const id = setTimeout(() => setChecking(true), 300);
    return () => clearTimeout(id);
  }, [test.state]);
  // round 22: this group edits one provider's key; the one in use is chosen in Keys and agents below (or here,
  // while a key provider is in use). An ACP agent in use leaves the keys to edit, untouched.
  const agentInUse = activeAcp(settings);
  const [editP, setEditP] = useState<KeyProvider | null>(null);
  const editProvider: KeyProvider =
    settings.ai.provider === "acp" ? (editP ?? "anthropic") : settings.ai.provider;
  const ai = { provider: editProvider, ...keyOf(settings, editProvider) };
  useLastTests();
  const setAi = (patch: Partial<{ key: string; model: string; workspace: string }>) =>
    setSettings(withKey(useStore.getState().settings, editProvider, patch));
  const usingShared = !ai.key && !!shared?.shared;
  // the personal fields fold away under "Use my own key" while the organiser's key does the work
  const showOwn = ownKey || !!ai.key || shared?.shared === false;
  const switchProvider = (provider: AiProvider) => {
    if (provider === "acp") return;
    if (settings.ai.provider === "acp") setEditP(provider);
    else setSettings(chooseKeyProvider(useStore.getState().settings, provider));
    setTest({ state: "idle" });
    // apps: a draft belongs to the provider it was typed for
    if (APP) setDraft(null);
  };
  /** apps: what the DJ is typing (null = untouched); saved to the Keychain shortly after the last keystroke */
  const [draft, setDraft] = useState<string | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: saves on a new draft only (for the provider being edited)
  useEffect(() => {
    if (!APP || draft === null) return;
    const id = setTimeout(() => {
      void saveAiKey(editProvider, draft)
        .then(() => {
          setAi({ key: draft ? KEYCHAIN_KEY : "" });
          forgetTest(`ai:${editProvider}`);
        })
        .catch(() => setTest({ state: "fail", text: tx("settings.the_key_could_not_be_saved") }));
    }, 450);
    return () => clearTimeout(id);
  }, [draft]);
  const testConnection = async () => {
    setTest({ state: "busy" });
    // 2026-12 (DJ round 2): the answer is this provider's status everywhere (Connections, Keys and agents) and a
    // step in the Connection log; neither keeps the key (a fingerprint and the outcome only)
    const done = (status: number, body: string) => {
      const o = mapResponse("ai", status, body);
      recordTest(`ai:${ai.provider}`, ai.key ? fingerprint(ai.key) : "shared", o);
      logConn({
        service: "ai",
        step: `test connection (${ai.provider})`,
        target: "/api/ai/review",
        status: status || undefined,
        ok: o.ok,
        layer: status === 0 ? "network" : "provider",
        detail: o.ok ? "ok" : o.code,
      });
    };
    try {
      const r = await fetch("/api/ai/review", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ai-provider": ai.provider,
          "x-ai-key": ai.key,
          "x-ai-model": chosenModel(ai.provider, ai.model, readCache(ai.provider)),
          "x-ai-workspace": ai.workspace ?? "",
        },
        body: JSON.stringify({ test: true }),
      });
      const raw = await r.text();
      let j: { shared?: boolean; text?: string; error?: string } = {};
      try {
        j = JSON.parse(raw);
      } catch {}
      done(r.status, raw);
      if (r.ok) {
        setTest({
          state: "ok",
          text: j.shared
            ? tx("settings.connected_through_the_organiser_s_key", { text: j.text ?? "" })
            : tx("settings.connected_answered", {
                p1: ai.model || tx("settings.the_default_model"),
                text: j.text ?? "",
              }),
        });
        if (j.shared && shared) setShared({ ...shared, used: Math.min(shared.limit, shared.used + 1) });
      } else setTest({ state: "fail", text: humanError(ai.provider, r.status, j.error) });
    } catch {
      done(0, "");
      setTest({ state: "fail", text: tx("settings.could_not_reach_the_server") });
    }
  };
  const app = DJ_APPS.find((a) => a.id === folderFor);
  const remembered = memory.notes.length + memory.sets.length + memory.feedbackHistory.length;

  /* every category's content; the shell (components/settings/SettingsShell.tsx) shows one at a time */
  const panes: Record<SectionId, React.ReactNode> = {
    general: (
      <>
        {/* wave 3: the app's language; Auto follows the browser (the system, in the apps) */}
        <Group header={tx("settings.language.header")} footer={tx("settings.language.footer")}>
          <SegmentedRow
            label={tx("settings.language.label")}
            setting="language"
            tip={tx("settings.language.tip")}
            tips={{ auto: tx("settings.language.tip_auto"), en: LOCALE_NAME.en, tr: LOCALE_NAME.tr }}
            value={settings.language ?? "auto"}
            items={[
              ["auto", tx("settings.language.auto")],
              ["en", LOCALE_NAME.en],
              ["tr", LOCALE_NAME.tr],
            ]}
            onChange={(l) => setSettings({ language: l })}
            tile={
              <Tile color="#5856d6">
                <Languages size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        <Group header={tx("settings.region")} footer={tx("settings.default_for_tonight_s_region_on")}>
          <PickerRow
            label={tx("settings.where_you_usually_play")}
            setting="region"
            tip={tx("settings.sets_the_region_in_tonight_for")}
            value={settings.region}
            items={REGIONS}
            onChange={(r) => r && setSettings({ region: r })}
            tile={
              <Tile color="#007aff">
                <Globe size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        {/* 2026-12: Appearance is part of General (it was a category of two rows and a list of switches) */}
        <Part was="appearance">
          <Group
            header={tx("settings.appearance")}
            footer={tx("settings.reduce_transparency_makes_navigation_and_sheets")}
          >
            <SegmentedRow
              label={tx("settings.theme")}
              setting="theme"
              tips={{
                auto: tx("settings.follow_this_device_light_by_day"),
                light: tx("settings.always_light"),
                dark: tx("settings.always_dark_easier_on_the_eyes"),
              }}
              value={settings.theme}
              items={THEMES}
              onChange={(t) => setSettings({ theme: t })}
              tile={
                <Tile color="#636366">
                  <Palette size={16} strokeWidth={2} />
                </Tile>
              }
            />
            <SwitchRow
              label={tx("settings.reduce_transparency")}
              setting="reduce-transparency"
              tip={tx("settings.makes_the_bars_and_sheets_solid")}
              checked={settings.reduceGlass}
              onChange={(v) => setSettings({ reduceGlass: v })}
            />
          </Group>
          {/*
            round 22: the song indicators (energy, BPM, key, era, artwork), the same switches as the player's Show.
            2026-12: folded — they are set once, and the player's Show sheet changes them where they are seen.
          */}
          <FoldGroup
            bare
            persist="indicators"
            tip={tx("settings.fold.indicators_tip")}
            data-testid="settings-fold-indicators"
            header={tx("booth.indicatorSwitches.indicators")}
            summary={tx("settings.fold.indicators_summary")}
          >
            <IndicatorSwitches />
          </FoldGroup>
        </Part>
        <Group header={tx("settings.sounds_header")}>
          <SwitchRow
            label={tx("settings.sound_effects")}
            setting="sounds"
            tip={tx("settings.small_clicks_and_chimes_when_you")}
            sub={tx("settings.small_clicks_and_chimes_when_you")}
            checked={settings.sounds !== false}
            onChange={(v) => setSettings({ sounds: v })}
            tile={
              <Tile color="#ff2d55">
                <Volume2 size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        {/* 2026-11: Battery saver (lib/power.ts); 2026-12: part of General */}
        <Part was="battery">
          <PowerSaverGroup />
        </Part>
        <ResetSection
          section="general"
          body={tx("settings.reset.general_body")}
          onReset={() => {
            setSettings({
              language: DEFAULT_SETTINGS.language,
              region: DEFAULT_SETTINGS.region,
              sounds: DEFAULT_SETTINGS.sounds,
              theme: DEFAULT_SETTINGS.theme,
              reduceGlass: DEFAULT_SETTINGS.reduceGlass,
              eraBadges: DEFAULT_SETTINGS.eraBadges,
            });
            const d = indicatorDefaults();
            for (const id of Object.keys(d) as Array<keyof typeof d>)
              useIndicatorPrefs.getState().set(id, d[id]);
            usePower.getState().setMode("auto");
          }}
        />
      </>
    ),
    booth: (
      <>
        {/* 2026-11: what follows a tap on a song or tanda (outside a running Booth night) */}
        <Group
          header={tx("settings.playback")}
          footer={tx("settings.tap_play_footer")}
          data-testid="settings-playback"
        >
          <SegmentedRow
            label={tx("settings.tap_play")}
            setting="tap-play"
            tip={tx("settings.tap_play_footer")}
            value={settings.tapPlay ?? "continue"}
            items={[
              ["only", tx("settings.tap_play_only")],
              ["continue", tx("settings.tap_play_continue")],
            ]}
            onChange={(v) => setSettings({ tapPlay: v })}
            tile={
              <Tile color="#34c759">
                <Play size={16} strokeWidth={2} fill="currentColor" />
              </Tile>
            }
          />
        </Group>
        {/* 2026-11: the Booth's light confirmation (lib/booth/confirm.ts) */}
        <Group
          header={tx("settings.booth.header")}
          footer={tx("settings.booth.confirm_footer")}
          data-testid="settings-booth"
        >
          <SwitchRow
            label={tx("settings.booth.confirm")}
            setting="booth-confirm"
            tip={tx("settings.booth.confirm_footer")}
            checked={settings.boothConfirm !== false}
            onChange={(v) => setSettings({ boothConfirm: v })}
            tile={
              <Tile color="#ff2d55">
                <Hand size={16} strokeWidth={2} />
              </Tile>
            }
          />
          {/* 2026-11: the Booth follows Appearance; always dark there only when the DJ turns this on */}
          <SwitchRow
            label={tx("settings.booth.always_dark")}
            setting="booth-always-dark"
            tip={tx("settings.booth.always_dark_tip")}
            checked={settings.boothDark === true}
            onChange={(v) => setSettings({ boothDark: v })}
          />
          {/* 2026-12: the timers and the playing title, larger for a screen read from across the booth */}
          <SegmentedRow
            label={tx("settings.booth.reading_size")}
            setting="booth-reading-size"
            tip={tx("settings.booth.reading_size_tip")}
            value={settings.boothScale ?? "m"}
            items={[
              ["m", tx("settings.booth.reading_size_m")],
              ["l", tx("settings.booth.reading_size_l")],
              ["xl", tx("settings.booth.reading_size_xl")],
            ]}
            onChange={(k) => setSettings({ boothScale: k === "m" ? undefined : k })}
          />
          {/* 2026-12: one switch, off by default; only where the device can show a notification (lib/notify.ts) */}
          {canNotify && (
            <SwitchRow
              label={tx("settings.booth.alerts")}
              setting="booth-alerts"
              tip={tx("settings.booth.alerts_tip")}
              checked={settings.boothAlerts === true}
              onChange={(v) => {
                if (!v) return setSettings({ boothAlerts: false });
                // the permission is asked here, from the tap that turns it on, and nowhere else
                void askNotify().then((ok) => {
                  if (ok) setSettings({ boothAlerts: true });
                  else toast(tx("settings.booth.alerts_denied"));
                });
              }}
            />
          )}
        </Group>
        {/* 2026-11: Booth → Gaps — a song's own silence and the gap (lib/booth/engine.ts, core silenceJoin) */}
        <SilenceGroup header={tx("settings.gaps.short")} />
        {/* 2026-11: what can play the night on this device, and which one plays on Automatic */}
        <WhenIdle>
          <DeviceSourcesGroup />
        </WhenIdle>
        {/*
          2026-11: Booth → Transitions — the DJ's transition templates and the defaults per join and rhythm.
          2026-12: folded — made once, and the Booth's Mix sheet changes the transition of the join at hand.
        */}
        <FoldGroup
          bare
          persist="transitions"
          tip={tx("settings.fold.transitions_tip")}
          data-testid="settings-fold-transitions"
          header={tx("settings.fold.transitions")}
          summary={tx("settings.fold.transitions_summary")}
        >
          <TransitionTemplatesGroup />
        </FoldGroup>
        <ResetSection
          section="booth"
          body={tx("settings.reset.booth_body")}
          onReset={() =>
            setSettings({
              tapPlay: undefined,
              boothConfirm: undefined,
              boothDark: undefined,
              boothScale: undefined,
              boothAlerts: undefined,
              boothSilence: undefined,
              boothSilenceEstimate: undefined,
            })
          }
        />
      </>
    ),
    audio: (
      <WhenIdle>
        {/* 2026-11: Booth → Audio — outputs, the chain, a controller's pairs, two speaker sets, Before the night */}
        <BoothAudioSettings />
        {/*
          2026-11: Booth → Controller — a DJ controller over MIDI, its mapping and MIDI Learn (lib/controller).
          2026-12: folded — only a DJ with a controller opens it, and its 26 Learn buttons were half of this pane.
        */}
        <FoldGroup
          bare
          persist="controller"
          tip={tx("settings.fold.controller_tip")}
          data-testid="settings-fold-controller"
          header={tx("controller.settings.header")}
          summary={tx("settings.fold.controller_summary")}
        >
          <Group
            header={tx("controller.settings.header")}
            footer={tx("controller.settings.footer")}
            data-testid="settings-booth-controller"
          >
            <ControllerSettingsBody />
          </Group>
        </FoldGroup>
      </WhenIdle>
    ),
    keyboard: (
      <>
        {/* 2026-11: Settings → Keyboard — every shortcut, rebindable on this device (lib/keymap.ts) */}
        <KeyboardSettings />
      </>
    ),
    night: (
      <>
        <Group header={tx("settings.composing")} footer={tx("settings.after_every_compose_the_night_is")}>
          <SwitchRow
            label={tx("settings.auto_improve_against_published_sets")}
            setting="auto-improve"
            tip={tx("settings.after_each_compose_t_dj_compares")}
            checked={settings.autoImprove}
            onChange={(v) => setSettings({ autoImprove: v })}
            tile={
              <Tile color="#34c759">
                <Sparkles size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        {/* the rule check before an edit (lib/ruleCheck.ts): ask first, or apply with a toast and Undo */}
        <Group
          header={tx("settings.compose_rules")}
          footer={tx("settings.compose_rules_footer")}
          data-testid="settings-compose-rules"
        >
          <SwitchRow
            label={tx("settings.ask_before_breaking_a_rule")}
            setting="rule-check"
            sub={tx("settings.ask_before_breaking_a_rule_sub")}
            checked={settings.askBeforeRuleBreak !== false}
            onChange={(v) => setSettings({ askBeforeRuleBreak: v })}
            tile={
              <Tile color="#ff9500">
                <ShieldCheck size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        <TandaRulesGroup
          id="settings-tanda-rules"
          value={options.tandaRules}
          onChange={(tandaRules) => setOptions({ tandaRules })}
        />
        <Group
          header={tx("settings.cortinas")}
          data-testid="settings-cortinas"
          footer={tx("settings.where_a_cortina_stops_t_dj", {
            p1:
              settings.cortinaStopSec === null
                ? tx("settings.following_the_composer_s_cortina_length", {
                    p1: cortinaStopSec(settings, options.cortinaLengthSec),
                  })
                : tx("settings.spotify_playlists_cannot_trim_tracks_cortinas"),
          })}
        >
          {/* 2026-11: a cortina must be told from tango at once: it starts at its chorus, not its intro */}
          <SwitchRow
            label={tx("settings.start_cortinas_at_the_chorus")}
            setting="cortina-chorus"
            sub={
              settings.cortinaHookStart === false
                ? tx("settings.start_cortinas_at_the_chorus_sub")
                : undefined
            }
            tip={tx("settings.start_cortinas_at_the_chorus_tip")}
            checked={settings.cortinaHookStart !== false}
            onChange={(v) => setSettings({ cortinaHookStart: v })}
            tile={
              <Tile color="#ff2d55">
                <Music2 size={16} strokeWidth={2} />
              </Tile>
            }
          />
          <StepperRow
            label={tx("settings.cortina_play_length")}
            setting="cortina-length"
            sub={
              settings.cortinaStopSec === null
                ? tx("settings.follows_the_composer")
                : tx("settings.your_own_length")
            }
            value={cortinaStopSec(settings, options.cortinaLengthSec)}
            unit=" s"
            min={CORTINA_STOP_RANGE.min}
            max={CORTINA_STOP_RANGE.max}
            step={CORTINA_STOP_RANGE.step}
            onChange={(v) => setSettings({ cortinaStopSec: v })}
            tile={
              <Tile color="#ff2d55">
                <Timer size={16} strokeWidth={2} />
              </Tile>
            }
          />
          <SwitchRow
            label={tx("settings.follow_the_composer_s_cortina_length")}
            setting="cortina-follow"
            tip={tx("settings.use_the_cortina_length_you_set")}
            checked={settings.cortinaStopSec === null}
            onChange={(v) =>
              setSettings({ cortinaStopSec: v ? null : cortinaStopSec(settings, options.cortinaLengthSec) })
            }
          />
        </Group>

        {/* 2026-11: the night's closing format and the opening La Cumparsita (components/NightClosing.tsx) */}
        <NightClosingGroup />
        {/*
          2026-12: what T-DJ learned is a record more than a setting (one row per orchestra, song and tanda of the
          featured night: 90 of this pane's 108 rows). Folded under one row; the three switches and lists are inside.
        */}
        <FoldGroup
          bare
          persist="learned"
          tip={tx("settings.fold.learned_tip")}
          data-testid="settings-fold-learned"
          header={tx("settings.fold.learned")}
          summary={tx("settings.fold.learned_summary")}
        >
          {/* (a plain wrapper: the first group keeps its own header under the fold's) */}
          <div>
            <Group
              header={tx("settings.what_t_dj_learned_from_your")}
              footer={tx("settings.every_swap_search_and_swap_ai")}
              data-testid="learned-edits"
            >
              {learnedLines.length ? (
                learnedLines.slice(0, 12).map((l) => <Row key={l} label={l} />)
              ) : (
                <Row label={tx("settings.nothing_yet")} sub={tx("settings.swap_a_side_or_keep_a")} />
              )}
              {learnedLines.length > 0 && (
                <ActionRow
                  label={tx("settings.forget_what_t_dj_learned_from")}
                  tip={tx("settings.clears_what_your_swaps_and_pinned")}
                  destructive
                  onClick={() => updateMemory((m) => ({ ...m, learned: undefined }))}
                />
              )}
            </Group>
            {/* 2026-12: notes, repeated chips, skips and hand choices (core signals.ts), each forgettable */}
            <LearningSignals />
            {/* 2026-11: what the Booth's floor reactions taught (core floor.ts), with its switch */}
            <FloorLearning />
            {/* the featured night's edits: the repo-level store every night composes with (weigh, delete, switch off) */}
            <FeaturedLearned />
          </div>
        </FoldGroup>
        <ResetSection
          section="night"
          body={tx("settings.reset.night_body")}
          onReset={() => {
            setSettings({
              autoImprove: DEFAULT_SETTINGS.autoImprove,
              askBeforeRuleBreak: undefined,
              cortinaHookStart: undefined,
              cortinaStopSec: DEFAULT_SETTINGS.cortinaStopSec,
            });
            // (a reset, not the DJ's own choice: the key is not marked as touched)
            presetOptions({ tandaRules: undefined });
          }}
        />
      </>
    ),
    connections: (
      <>
        {/* 2026-12: one row per service, each with its guided setup (lib/connections/guides.ts, docs/CONNECTORS.md) */}
        <Connections />
        {APP && <AppConnections />}
        {/*
          2026-12: the server's own sign-ins, the automation and the lyrics keys, folded: the list above is what a
          DJ needs. A deep link to anything in here opens it (SettingsShell → reveal).
        */}
        <FoldGroup
          bare
          persist="connections-legacy"
          id="connections-legacy"
          header={tx("guide.legacy")}
          summary={tx("guide.legacy_summary")}
        >
          <Connectors />
          {/* 2026-11: the two lyrics sources that take a key of the DJ's own (Musixmatch, Genius) */}
          <LyricsConnections />
        </FoldGroup>
        {/* 2026-11: a connected service's playlist (or a file) as a night (app/import) */}
        <Group>
          <Row
            tile={
              <Tile color="#ff9500">
                <ListPlus size={16} strokeWidth={2} />
              </Tile>
            }
            label={tx("import.entry")}
            sub={tx("import.entry_sub")}
            chevron
            onClick={() => router.push("/import")}
            id="settings-import"
          />
        </Group>
        {/* 2026-12: Rooms is part of Connections (it was a category of one row) */}
        <Part was="rooms">
          <Group header={tx("rooms.rooms")} footer={tx("settings.rooms.footer")}>
            <Row
              tile={
                <Tile color="#30b0c7">
                  <Users size={16} strokeWidth={2} />
                </Tile>
              }
              label={tx("settings.rooms.open")}
              sub={tx("settings.rooms.open_sub")}
              chevron
              onClick={() => router.push("/rooms")}
              id="settings-rooms-open"
            />
            {/* the apps: a room goes through a linked TDJ server (Connections) */}
            {APP && (
              <Row
                tile={
                  <Tile color="#636366">
                    <Server size={16} strokeWidth={2} />
                  </Tile>
                }
                label={tx("appConnections.tdj_server")}
                sub={tx("settings.rooms.server_sub")}
                chevron
                onClick={() => router.push("/settings?section=connections#app-connections")}
                id="settings-rooms-server"
              />
            )}
          </Group>
        </Part>
      </>
    ),
    ai: (
      <>
        {/* Models and the note under its footer are one block: a column break never parts them (wide screens) */}
        <div data-testid="ai-models">
          <Group
            header={tx("settings.models")}
            footer={
              <span
                role="status"
                aria-live="polite"
                className={
                  test.state === "fail"
                    ? "text-[var(--destructive)]"
                    : test.state === "ok"
                      ? "text-[var(--system-green)]"
                      : undefined
                }
              >
                {/* 2026-12 (Settings → AI: the red error sat further in than the rows around it): the result text starts
                    at the footer's own edge, the icon trails it */}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={
                      test.state === "idle"
                        ? "idle"
                        : test.state === "busy"
                          ? checking
                            ? "busy"
                            : "idle"
                          : test.text
                    }
                    variants={fade}
                    initial="hidden"
                    animate="show"
                    exit="exit"
                    // the result text lands as the check in the Lottie completes (300 ms in)
                    transition={
                      test.state === "ok" || test.state === "fail" ? { ...tw.fade, delay: 0.3 } : tw.fade
                    }
                    className={test.state === "idle" ? "block" : "inline"}
                  >
                    {test.state === "busy"
                      ? checking
                        ? tx("settings.checking")
                        : ""
                      : (test.text ??
                        (usingShared
                          ? tx("settings.the_organiser_s_key_writes_your", { p1: shared?.limit ?? 20 })
                          : APP
                            ? tx("settings.a_model_key_lets_you_ask_2")
                            : tx("settings.a_model_key_lets_you_ask")))}
                  </motion.span>
                </AnimatePresence>
                {test.state !== "idle" && (
                  <span className="ml-1.5 inline-block align-middle">
                    <TestIcon state={test.state} />
                  </span>
                )}
              </span>
            }
          >
            <Row
              tile={
                <Tile color="#5856d6">
                  <KeyRound size={16} strokeWidth={2} />
                </Tile>
              }
              label={tx("settings.status")}
              value={
                agentInUse
                  ? tx("settings.using", { name: agentInUse.name })
                  : ai.key
                    ? // DJ round 3 (N4): one truth on the page — the key's last test (lib/connections/lastTest.ts)
                      aiVerdictWord(ai.provider, ai.key)
                    : shared === null
                      ? tx("settings.checking")
                      : shared.shared
                        ? tx("settings.using_the_organiser_s_key_of", {
                            used: shared.used,
                            limit: shared.limit,
                          })
                        : tx("settings.off")
              }
              id="ai-status"
            />
            {!showOwn && (
              <Row
                label={tx("settings.use_my_own_key")}
                tip={tx("settings.paste_a_key_of_your_own")}
                sub={tx("settings.unlimited_kept_in_this_browser")}
                value={tx("settings.show")}
                onClick={() => setOwnKey(true)}
                id="ai-own-key"
              />
            )}
            {showOwn && (
              <>
                <SegmentedRow
                  label={tx("settings.provider")}
                  setting="ai-provider"
                  tip={tx("settings.the_company_whose_model_writes_your")}
                  value={ai.provider}
                  items={AI_PROVIDERS}
                  onChange={switchProvider}
                />
                <FieldRow
                  label={tx("settings.api_key")}
                  id="ai-key"
                  tip={tx("settings.your_own_key_from_the_provider")}
                >
                  <input
                    id="ai-key"
                    type={showKey ? "text" : "password"}
                    className="field field-value min-w-0 flex-1 font-mono"
                    placeholder={
                      APP && ai.key ? tx("settings.saved_in_your_keychain") : KEY_PLACEHOLDER[ai.provider]
                    }
                    value={APP ? (draft ?? "") : ai.key}
                    onChange={(e) =>
                      APP ? setDraft(e.target.value.trim()) : setAi({ key: e.target.value.trim() })
                    }
                    autoComplete="off"
                    spellCheck={false}
                  />
                  <Tip text={showKey ? tx("settings.hide_the_key") : tx("settings.show_the_key_to_check_it")}>
                    <button
                      type="button"
                      className="btn-plain -mr-2"
                      onClick={() => setShowKey((v) => !v)}
                      aria-pressed={showKey}
                    >
                      {showKey ? tx("settings.hide") : tx("settings.show")}
                    </button>
                  </Tip>
                </FieldRow>
                <KeyLink
                  url={AI_KEY_PAGE[ai.provider]}
                  label={tx(`guide.ai_key.link_${ai.provider}`)}
                  testId="ai-key-link"
                />
                <ModelRow
                  provider={ai.provider}
                  keyValue={ai.key}
                  model={ai.model}
                  onChoose={(m) => setAi({ model: m })}
                />
                {ai.provider === "anthropic" && (
                  <FieldRow
                    label={tx("settings.organisation_id")}
                    sub={tx("settings.only_for_an_anthropic_key_made")}
                    id="ai-workspace"
                  >
                    <input
                      id="ai-workspace"
                      className="field field-value min-w-0 flex-1 font-mono"
                      placeholder="wrkspc_…"
                      value={ai.workspace ?? ""}
                      onChange={(e) => setAi({ workspace: e.target.value.trim() })}
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </FieldRow>
                )}
              </>
            )}
            <ActionRow
              label={
                !ai.key && !usingShared
                  ? tx("settings.test_connection_add_a_key_first")
                  : tx("settings.test_connection")
              }
              tip={tx("settings.sends_one_short_request_to_check")}
              onClick={testConnection}
              disabled={!ai.key && !usingShared}
              busy={test.state === "busy"}
              id="ai-test"
            />
          </Group>
          {showOwn && ai.provider === "anthropic" && (
            // its own paragraph under the group's footer: the -0.5 rem pull overlapped a long footer (wave 2)
            <p className="section-foot mt-1" data-testid="ai-workspace-note">
              {tx("settings.organisation_id_only_needed_when_the")}
            </p>
          )}
        </div>

        <ModelConnections />
      </>
    ),
    library: (
      <>
        {/* docs/SYNC.md: the same nights on every device (sync code, iCloud, a library file) */}
        <SyncSettings />
        <Group
          header={tx("settings.dj_apps")}
          data-setting="dj-apps"
          footer={tx("settings.exports_point_at_real_paths_once", {
            p1: settings.fileNaming || DEFAULT_NAMING,
            p2: (settings.fileNaming || DEFAULT_NAMING)
              .replace("{artist}", "Juan D'Arienzo")
              .replace("{orchestra}", "Juan D'Arienzo")
              .replace("{title}", "El Flete")
              .replace("{singer}", "")
              .replace("{year}", "1936")
              .replace("{rhythm}", "tango")
              .replace("{tanda}", "03")
              .replace("{n}", "011")
              .replace(/\s{2,}/g, " ")
              .trim(),
          })}
        >
          <FieldRow
            label={tx("settings.file_naming")}
            tip={tx("settings.how_your_music_files_are_named")}
            id="file-naming"
            tile={
              <Tile color="#ff9500">
                <FolderOpen size={16} strokeWidth={2} />
              </Tile>
            }
          >
            <input
              id="file-naming"
              className="field field-value min-w-0 flex-1 font-mono"
              value={settings.fileNaming}
              placeholder={DEFAULT_NAMING}
              onChange={(e) => setSettings({ fileNaming: e.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </FieldRow>
          {DJ_APPS.map((a) => (
            <Row
              key={a.id}
              label={a.label}
              sub={a.format}
              chevron
              onClick={() => setFolderFor(a.id)}
              tip={tx("settings.choose_the_folder_where_finds_your", { label: a.label })}
              value={settings.djApps[a.id]?.folder ? tx("settings.set") : tx("settings.off")}
              id={`folder-row-${a.id}`}
            />
          ))}
        </Group>

        {/* wave 4: the night's generated cover on the playlists it is exported to (Spotify) */}
        <Group header={tx("settings.export.header")} footer={tx("settings.export.footer")}>
          <SwitchRow
            label={tx("settings.export.cover")}
            setting="export-cover"
            tip={tx("settings.export.cover_tip")}
            checked={settings.exportCover !== false}
            onChange={(v) => setSettings({ exportCover: v })}
            tile={
              <Tile color="#a33159">
                <ImageIcon size={16} strokeWidth={2} />
              </Tile>
            }
          />
        </Group>
        <Group header={tx("settings.memory")} footer={tx("settings.the_assistant_keeps_notes_the_sets")}>
          <Row
            tile={
              <Tile color="#ff2d55">
                <Brain size={16} strokeWidth={2} />
              </Tile>
            }
            label={tx("settings.stored")}
            value={`${APP ? tx("settings.on_this_device") : storageMode === "server" ? tx("settings.kept_by_this_site") : tx("settings.in_this_browser")} · ${remembered} ${remembered === 1 ? tx("settings.item") : tx("settings.items")}`}
          />
          <SwitchRow
            label={tx("settings.let_the_assistant_learn_from_my")}
            setting="memory-learn"
            tip={tx("settings.repeated_feedback_becomes_a_preference_for")}
            checked={settings.learn}
            onChange={(v) => setSettings({ learn: v })}
          />
          {/* 2026-11: dancer favourites live with the memory (Database → Memory) */}
          <Row
            tile={
              <Tile color="#c9426a">
                <Heart size={16} strokeWidth={2} />
              </Tile>
            }
            label={tx("fav.title")}
            tip={tx("fav.settings_tip")}
            chevron
            onClick={() => router.push("/database?tab=memory#dancer-favourites")}
            id="settings-dancer-favourites"
          />
          {/* 2026-11: popularity from databases (DJ sets, canonical tandas, set lists), default on */}
          <PopularitySwitch />
        </Group>

        {/*
          round 22: where missing BPM, key, level, artwork and dates come from, and "Add a source".
          2026-12: folded with Storage — set once; Sync, the files and the memory are what a DJ comes here for.
        */}
        <FoldGroup
          bare
          persist="data"
          tip={tx("settings.fold.data_tip")}
          data-testid="settings-fold-data"
          header={tx("settings.fold.data")}
          summary={tx("settings.fold.data_summary")}
        >
          <div>
            <DataSources />
            <Group
              header={tx("settings.storage")}
              data-setting="storage"
              footer={
                APP
                  ? tx("settings.your_database_memory_settings_and_the")
                  : storageMode === "server"
                    ? tx("settings.your_database_and_memory_are_kept")
                    : tx("settings.your_database_and_memory_stay_in")
              }
            >
              <Row
                tile={
                  <Tile color="#636366">
                    <HardDrive size={16} strokeWidth={2} />
                  </Tile>
                }
                label={tx("settings.database")}
                value={
                  APP
                    ? tx("settings.this_device")
                    : storageMode === "server"
                      ? tx("settings.this_site")
                      : tx("settings.this_browser")
                }
              />
            </Group>

            {/* 2026-11: the deployment owner only: catalogue edits to the shared repo data (lib/contrib/owner.ts) */}
            <OwnerContributions />
          </div>
        </FoldGroup>
      </>
    ),
    about: (
      <>
        <About />
        <CrashReports />
      </>
    ),
  };

  return (
    <>
      <SettingsShell title={tx("settings.settings")} panes={panes} initial={sectionOf(sp)} />

      <Sheet
        open={!!app}
        onClose={() => setFolderFor(null)}
        title={app?.label ?? ""}
        trailing={tx("settings.done")}
      >
        {app && (
          <Group header={tx("settings.music_folder")} footer={app.note}>
            <label htmlFor={`folder-${app.id}`} className="cell">
              <span className="sr-only">{tx("settings.folder", { label: app.label })}</span>
              <input
                id={`folder-${app.id}`}
                className="field font-mono"
                data-autofocus
                value={settings.djApps[app.id]?.folder ?? ""}
                onChange={(e) =>
                  setSettings({ djApps: { ...settings.djApps, [app.id]: { folder: e.target.value } } })
                }
                placeholder={
                  app.id === "rekordbox" ? "/Users/you/Music/Tango" : tx("settings.music_folder_path")
                }
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          </Group>
        )}
      </Sheet>
    </>
  );
}
