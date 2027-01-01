"use client";
import {
  BookOpen,
  Bot,
  Check,
  CircleAlert,
  CircleX,
  Cloud,
  Disc,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  Library,
  ListVideo,
  LoaderCircle,
  MicVocal,
  Music,
  Radio,
  RefreshCw,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { create } from "zustand";
import { KEY_PROVIDERS, type KeyProvider } from "@/lib/ai/models";
import { chooseKeyProvider, keyOf, withKey } from "@/lib/ai/settings";
import { saveAiKey } from "@/lib/app/boot";
import { appLogin } from "@/lib/app/login";
import { invoke, nativeInfo, saveOwnSpotifyClientId } from "@/lib/app/native";
import { APP, KEYCHAIN_KEY } from "@/lib/app/target";
import { builtInClientId } from "@/lib/connections/builtIn";
import {
  keyHint,
  type OwnProvider,
  ownClientId,
  readByo,
  saveOwnClientId,
  saveYoutubeKey,
  useByo,
} from "@/lib/connections/byo";
import {
  docsLink,
  validDropboxAppKey,
  validGoogleClientId,
  validYoutubeKey,
} from "@/lib/connections/catalog";
import { logConn } from "@/lib/connections/connLog";
import {
  type FieldKind,
  type FillContext,
  fill,
  type GuideId,
  type GuideStep,
  guide,
  KEYLESS_TEST,
  MAIN_SERVICES,
  MORE_SERVICES,
  type Plan,
  type PlanContext,
  planFor,
  type RowState,
  rowState,
  type ServiceId,
  stepsFor,
  type TestId,
} from "@/lib/connections/guides";
import { fingerprint, forgetTest, recordTest, useLastTests, verdictFor } from "@/lib/connections/lastTest";
import {
  fetchManaged,
  MANAGED_APP,
  MANAGED_OFF,
  type ManagedState,
  managedConnected,
  startManaged,
} from "@/lib/connections/managed";
import {
  beginOwnLogin,
  finishOwnLogin,
  type OwnDeps,
  ownAccess,
  ownDisconnect,
} from "@/lib/connections/ownOAuth";
import { outcomeMessage, runTest, type TestOutcome } from "@/lib/connections/testConnection";
import { useMediaQuery } from "@/lib/hooks";
import { type MsgKey, t } from "@/lib/i18n";
import { saveLyricsKey, useLyricsSources } from "@/lib/lyricsSources";
import { openExternal } from "@/lib/openLink";
import {
  beginAuth,
  directLogout,
  dropboxLoginUrl,
  googleLoginUrl,
  hostedLoginUrl,
  hostedLogout,
  useConnectors,
} from "@/lib/spotify";
import {
  BUNDLE_ID,
  cleanSpotifyClientId,
  isSpotifyClientId,
  validSpotifyClientId,
} from "@/lib/spotifyOwnApp";
import { useStore } from "@/lib/store";
import { useSync } from "@/lib/sync/client";
import { parseCode } from "@/lib/sync/code";
import { toast } from "@/lib/toast";
import { ConnLogPanel } from "./ErrorSheet";
import { ActionRow, FoldGroup, Group, PickerRow, Row, Tile } from "./Form";
import { ModelRow } from "./ModelPicker";
import { Sheet } from "./Sheet";
import { Segmented } from "./ui";

/**
 * 2026-12 — Settings → Connections, guided: one row per service with one status (Connected, Needs setup, Optional)
 * and one button. The button opens a sheet with the numbered steps of that service's guide (lib/connections/
 * guides.ts, the same data docs/CONNECTORS.md and `tdj connectors` are rendered from): a button straight to the
 * provider's page, the values to paste there with Copy, one field for what comes back, and "Test connection", which
 * makes one real request and says in plain words what is wrong (lib/connections/testConnection.ts). Everything else
 * (the other way to connect, limits, troubleshooting, sign-out, the full guide) sits behind one "More options".
 *
 * What a DJ pastes stays on this device (the Keychain in the apps) and goes only to its provider. Dropbox and Google
 * Drive sign in from the device itself with PKCE: with the Client ID the build ships with (one tap), or the DJ's own.
 */
const ICON: Record<ServiceId, ReactNode> = {
  spotify: <Radio size={16} strokeWidth={2} />,
  youtube: <ListVideo size={16} strokeWidth={2} />,
  google_drive: <HardDrive size={16} strokeWidth={2} />,
  dropbox: <Cloud size={16} strokeWidth={2} />,
  ai: <Bot size={16} strokeWidth={2} />,
  sync: <RefreshCw size={16} strokeWidth={2} />,
  deezer: <Disc size={16} strokeWidth={2} />,
  musicbrainz: <Library size={16} strokeWidth={2} />,
  lrclib: <MicVocal size={16} strokeWidth={2} />,
  apple_music: <Music size={16} strokeWidth={2} />,
};
const COLOR: Record<ServiceId, string> = {
  spotify: "#1db954",
  youtube: "#ff0000",
  google_drive: "#1fa463",
  dropbox: "#0061ff",
  ai: "#5856d6",
  sync: "#34aadc",
  deezer: "#a238ff",
  musicbrainz: "#ba478f",
  lrclib: "#ff2d55",
  apple_music: "#fa2d48",
};
const BRAND: Partial<Record<ServiceId, string>> = {
  spotify: "Spotify",
  youtube: "YouTube",
  google_drive: "Google Drive",
  dropbox: "Dropbox",
  deezer: "Deezer",
  musicbrainz: "MusicBrainz",
  lrclib: "LRCLIB",
  apple_music: "Apple Music",
};
const label = (s: ServiceId): string => BRAND[s] ?? t(s === "ai" ? "guide.service.ai" : "guide.service.sync");
/** which section of docs/CONNECTORS.md a service's "Full guide" opens */
const DOCS: Record<ServiceId, string> = {
  spotify: "spotify",
  youtube: "youtube-data-api-v3",
  google_drive: "google-drive-oauth",
  dropbox: "dropbox",
  ai: "ai-provider-keys",
  sync: "sync-code",
  deezer: "deezer-musicbrainz-lrclib",
  musicbrainz: "deezer-musicbrainz-lrclib",
  lrclib: "deezer-musicbrainz-lrclib",
  apple_music: "apple-music-musickit",
};
/**
 * The anchors of the rows: `/settings#connector-spotify` and the Settings search land on the one row a service has
 * (the ids the panel this list replaced gave its rows).
 */
const ANCHOR: Partial<Record<ServiceId, string>> = {
  spotify: "connector-spotify",
  google_drive: "connector-google",
  dropbox: "connector-dropbox",
  deezer: "connector-deezer",
  musicbrainz: "connector-musicbrainz",
};
/** `window.dispatchEvent(new CustomEvent(OPEN_GUIDE, { detail: { service, guide } }))` opens a service's sheet */
export const OPEN_GUIDE = "tdj:open-guide";
const TONE: Record<RowState, string> = {
  connected: "var(--system-green)",
  needs_setup: "#ff9500",
  optional: "var(--label-3)",
  checking: "var(--label-3)",
  soon: "var(--label-3)",
  rejected: "var(--destructive)",
  unreachable: "#ff9500",
  untested: "var(--label-3)",
};

function State({ state }: { state: RowState }) {
  return (
    <span className="inline-flex items-center" data-state={state}>
      <span
        className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full"
        style={{ background: TONE[state] }}
        aria-hidden
      />
      {t(`guide.state.${state}`)}
    </span>
  );
}

/** A value to paste at the provider, with Copy. */
function CopyValue({ name, value, id }: { name: string; value: string; id: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="cell-flow mt-2 flex min-w-0 flex-wrap items-center gap-2" data-testid={id}>
      <span className="cell-flow-label min-w-0">
        <span className="text-footnote block text-[var(--label-2)]">{name}</span>
        <span className="block font-mono text-[0.9375rem] break-all" data-testid={`${id}-value`}>
          {value}
        </span>
      </span>
      <button
        type="button"
        className="btn btn-ghost min-h-11 shrink-0 px-3"
        aria-live="polite"
        aria-label={`${copied ? t("connections.copied") : t("connections.copy")}: ${name}`}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {}
        }}
      >
        {copied ? t("connections.copied") : t("connections.copy")}
      </button>
    </div>
  );
}

const Para = ({ children, id }: { children: ReactNode; id?: string }) => (
  <div className="cell" data-testid={id}>
    <span className="min-w-0 whitespace-normal">{children}</span>
  </div>
);

/**
 * 2026-12 (DJ round 2, F3): which saved test result a service's status reads (lib/connections/lastTest.ts) — the
 * provider and a fingerprint of what is in use now (the pasted key, the sign-in) — and whether it rests on a key the
 * DJ pasted (never tested: "Not tested"). A new key or a new sign-in has no result yet.
 */
function testRef(
  service: ServiceId,
  aiProvider: KeyProvider,
): { id: string; fp: string; keyed: boolean } | null {
  const byo = readByo();
  const st = useStore.getState();
  switch (service) {
    case "youtube":
      return byo.youtubeKey
        ? { id: "youtube", fp: fingerprint(byo.youtubeKey), keyed: true }
        : { id: "youtube", fp: "server", keyed: false };
    case "ai": {
      const k = keyOf(st.settings, aiProvider).key;
      return { id: `ai:${aiProvider}`, fp: k ? fingerprint(k) : "shared", keyed: !!k };
    }
    case "spotify":
      return { id: "spotify", fp: fingerprint(st.spotifyToken?.access ?? "session"), keyed: false };
    case "dropbox":
    case "google_drive": {
      const p = service === "dropbox" ? "dropbox" : "google";
      return { id: service, fp: fingerprint(byo[p]?.access ?? "session"), keyed: false };
    }
    default:
      return null;
  }
}
/** the row's facts with the last test's answer */
function rowFacts(service: ServiceId, connected: boolean, aiProvider: KeyProvider, checking?: boolean) {
  const ref = testRef(service, aiProvider);
  return {
    connected,
    checking,
    keyed: ref?.keyed,
    test: ref ? verdictFor(ref.id, ref.fp) : undefined,
  };
}

/** everything the rows and the sheets need to know about this device and this deployment */
interface Facts {
  plan: PlanContext;
  fillCtx: FillContext;
  connected: Record<ServiceId, boolean>;
  checking: boolean;
  managed: ManagedState;
  /** who is signed in, where the service says */
  who: Partial<Record<ServiceId, string>>;
  /** the site's Spotify seats and how to reach the site owner (GET /api/admin/public) */
  seats: { used: number; max: number } | null;
  ownerContact: string;
  serverSession: { dropbox: boolean; google: boolean };
}

export function Connections() {
  const router = useRouter();
  const byo = useByo();
  const settings = useStore((s) => s.settings);
  const spotifyToken = useStore((s) => s.spotifyToken);
  // a test anywhere (this page, Settings → AI, Keys and agents) re-reads every row's status
  useLastTests();
  const { spotify, google, dropbox, reload } = useConnectors();
  const syncOn = useSync((s) => !!s.config?.on);
  const [open, setOpen] = useState<ServiceId | null>(null);
  const [origin, setOrigin] = useState("");
  const [native, setNative] = useState<{ linked: boolean; builtIn: boolean; own: string; bundle: string }>({
    linked: false,
    builtIn: false,
    own: "",
    bundle: "",
  });
  const [youtubeOnServer, setYoutubeOnServer] = useState(false);
  const [pub, setPub] = useState<{ seats: { used: number; max: number } | null; ownerContact: string }>({
    seats: null,
    ownerContact: "",
  });
  /** a guide another screen asks for by name ("Use my own Spotify app" in the not-listed sheet) */
  const [startWith, setStartWith] = useState<GuideId | null>(null);
  useEffect(() => {
    const onOpen = (e: Event) => {
      const d = (e as CustomEvent<{ service?: ServiceId; guide?: GuideId }>).detail;
      if (!d?.service) return;
      setStartWith(d.guide ?? null);
      setOpen(d.service);
    };
    window.addEventListener(OPEN_GUIDE, onOpen);
    return () => window.removeEventListener(OPEN_GUIDE, onOpen);
  }, []);
  const [aiShared, setAiShared] = useState(false);
  const [managed, setManaged] = useState<ManagedState>(MANAGED_OFF);
  // a sign-in finishes in another tab or the system browser: asked again when T-DJ is in front again
  useEffect(() => {
    const load = () => void fetchManaged().then(setManaged);
    load();
    const onFocus = () => document.visibilityState === "visible" && load();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);
  useEffect(() => {
    setOrigin(location.origin);
    void useSync.getState().init();
    void fetch("/api/admin/public", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          j: {
            keys?: { youtube?: boolean };
            seats?: { spotify?: { used: number; max: number } };
            ownerContact?: string;
          } | null,
        ) => {
          setYoutubeOnServer(!!j?.keys?.youtube);
          setPub({ seats: j?.seats?.spotify ?? null, ownerContact: j?.ownerContact ?? "" });
        },
      )
      .catch(() => {});
    void fetch("/api/ai/quota", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { shared?: boolean } | null) => setAiShared(!!j?.shared))
      .catch(() => {});
    if (APP) {
      void nativeInfo().then(async (i) => {
        // an older build kept the DJ's own Client ID in the page's settings: it moves to the Keychain once
        const legacy = useStore.getState().settings.spotifyClientId?.trim() ?? "";
        let own = i.ownSpotifyClientId ?? "";
        if (!own && legacy && isSpotifyClientId(legacy)) {
          try {
            await saveOwnSpotifyClientId(legacy);
            useStore.getState().setSettings({ spotifyClientId: "" });
            own = legacy;
          } catch {}
        }
        setNative((n) => ({ ...n, linked: !!i.linkedServer, builtIn: !!i.spotifyClientId, own }));
      });
      // the build's own bundle ID, as the native side knows it (a build without the public variable)
      void invoke<string>("byo_google_redirect")
        // (a native side without the command answers nothing: no bundle ID then, not a crashed page)
        .then((r) => setNative((n) => ({ ...n, bundle: (r ?? "").split(":")[0] ?? "" })))
        .catch(() => {});
    }
  }, []);

  // what counts as "the server's" here: a browser always talks to its deployment; an app only once linked
  const hasServer = !APP || native.linked;
  // (a malformed ID is no ID: it is never used to sign in)
  const ownSpotifyRaw = APP ? native.own : (settings.spotifyClientId ?? "").trim();
  const ownSpotify = validSpotifyClientId(ownSpotifyRaw) ? ownSpotifyRaw : "";
  const aiProvider: KeyProvider = settings.ai.provider === "acp" ? "anthropic" : settings.ai.provider;
  const facts: Facts = {
    plan: {
      app: APP,
      server: {
        spotify: hasServer && !!spotify?.hosted && !APP,
        google: hasServer && !!google?.hosted,
        dropbox: hasServer && !!dropbox?.hosted,
      },
      builtIn: {
        spotify: APP && native.builtIn,
        dropbox: !!builtInClientId("dropbox"),
        google: !!builtInClientId("google"),
      },
      own: {
        spotify: !!ownSpotify,
        dropbox: !!ownClientId("dropbox", byo),
        google: !!ownClientId("google", byo),
      },
    },
    fillCtx: { origin, bundleId: BUNDLE_ID || native.bundle },
    connected: {
      spotify: !!spotify?.user || !!spotifyToken || managedConnected("spotify", managed),
      youtube:
        !!byo.youtubeKey ||
        (hasServer && (youtubeOnServer || !!google?.scopes?.youtube)) ||
        managedConnected("youtube", managed),
      google_drive:
        !!byo.google?.connected || (hasServer && !!google?.user) || managedConnected("google_drive", managed),
      dropbox:
        !!byo.dropbox?.connected || (hasServer && !!dropbox?.user) || managedConnected("dropbox", managed),
      ai: !!keyOf(settings, aiProvider).key || settings.ai.provider === "acp" || aiShared,
      sync: syncOn,
      deezer: true,
      musicbrainz: true,
      lrclib: true,
      apple_music: false,
    },
    checking: spotify === null || google === null || dropbox === null,
    managed,
    who: {
      spotify: spotify?.user?.name,
      google_drive: google?.user?.name,
      dropbox: dropbox?.user?.name,
    },
    serverSession: { dropbox: hasServer && !!dropbox?.hosted, google: hasServer && !!google?.hosted },
    seats: pub.seats,
    ownerContact: pub.ownerContact,
  };
  const deps: OwnDeps = {
    app: APP,
    fetch: (...a) => fetch(...a),
    invoke: (cmd, args) => invoke(cmd, args),
    openExternal: async (url) => {
      await openExternal(url);
    },
  };
  const back = "/settings?section=connections";

  /** The sign-in of a service, by whoever runs it (lib/connections/guides.ts planFor). */
  const signIn = async (service: ServiceId, plan: Plan): Promise<"left" | "paste" | "wait" | "none"> => {
    // 2026-12 (DJ round 2): the sign-in's first step in the Connection log, whoever runs it (the steps after it are
    // logged where they happen: lib/connections/ownOAuth.ts, lib/app/login.ts, lib/spotify.ts)
    logConn({
      service: service === "google_drive" ? "google" : service,
      step: `sign-in started (${plan.via})`,
      ok: true,
      layer: "app",
    });
    if (service === "spotify") {
      if (APP) {
        await appLogin("spotify", back);
        return "wait";
      }
      if (plan.via === "own") {
        if (!ownSpotify || !(await beginAuth(ownSpotify))) return "none";
      } else location.assign(hostedLoginUrl(back));
      return "left";
    }
    const provider: OwnProvider = service === "dropbox" ? "dropbox" : "google";
    if (plan.via === "server") {
      if (APP) {
        await appLogin(provider, back);
        return "wait";
      }
      location.assign(provider === "dropbox" ? dropboxLoginUrl(back) : googleLoginUrl("drive", back));
      return "left";
    }
    // the apps: one Google consent for Drive and YouTube (playlists, import: lib/connections/ownYoutube.ts)
    const r = await beginOwnLogin(provider, deps, back, { youtube: APP && provider === "google" });
    return r === "no_client" ? "none" : r;
  };
  const signOut = async (service: ServiceId) => {
    if (service === "spotify") {
      await hostedLogout().catch(() => {});
      useStore.getState().setSpotifyToken(null);
    } else {
      const provider: OwnProvider = service === "dropbox" ? "dropbox" : "google";
      if (byo[provider]?.connected) await ownDisconnect(provider, deps);
      else await directLogout(provider).catch(() => {});
    }
    await reload();
    toast(t("guide.signed_out", { label: label(service) }));
  };

  const row = (s: ServiceId) => {
    const plan = planFor(s, facts.plan);
    const state = rowState(
      s,
      rowFacts(
        s,
        facts.connected[s],
        aiProvider,
        facts.checking && (s === "spotify" || s === "dropbox" || s === "google_drive"),
      ),
    );
    const action: MsgKey =
      !plan.primary || state === "soon"
        ? "guide.btn.view"
        : state === "connected"
          ? "guide.btn.manage"
          : plan.via === "server" || plan.via === "builtin"
            ? "guide.btn.connect"
            : "guide.btn.setup";
    const press = () => {
      setOpen(s);
      // one tap where one tap is enough; the sheet shows what happens next (and Dropbox's code field in the apps)
      // (not when every Spotify seat of the site is taken: the sheet then shows whom to ask and the way without a
      // seat, and its own button still signs in)
      const full =
        s === "spotify" && plan.via === "server" && !!facts.seats && facts.seats.used >= facts.seats.max;
      if (action === "guide.btn.connect" && !full) void signIn(s, plan);
    };
    return (
      <div
        key={s}
        className="cell"
        data-leading="tile"
        id={ANCHOR[s]}
        data-testid={`guide-row-${s}`}
        data-state={state}
      >
        <Tile color={COLOR[s]}>{ICON[s]}</Tile>
        <span className="min-w-0 flex-1">
          <span className="cell-label">{label(s)}</span>
          <span className="text-footnote cell-sub text-[var(--label-2)]">
            <State state={state} />
            <span aria-hidden> · </span>
            {t(`guide.sub.${s}`)}
          </span>
        </span>
        <button
          type="button"
          className="btn btn-ghost min-h-11 w-24 shrink-0 px-2"
          onClick={press}
          aria-label={t("guide.btn_label", { action: t(action), label: label(s) })}
          data-testid={`guide-open-${s}`}
        >
          {t(action)}
        </button>
      </div>
    );
  };

  return (
    <section id="connections" data-testid="connections">
      <Group header={t("guide.header")} footer={APP ? t("guide.footer_app") : t("guide.footer")}>
        {MAIN_SERVICES.map(row)}
      </Group>
      <FoldGroup header={t("guide.more")} summary={t("guide.more_summary")} id="connections-more">
        {MORE_SERVICES.map(row)}
      </FoldGroup>
      {[...MAIN_SERVICES, ...MORE_SERVICES].map((s) => (
        <Sheet
          key={s}
          open={open === s}
          onClose={() => {
            setOpen(null);
            setStartWith(null);
          }}
          title={label(s)}
          closeX
          testId={`guide-sheet-${s}`}
          initialFocus="title"
        >
          {open === s && (
            <GuideSheet
              service={s}
              facts={facts}
              deps={deps}
              ownSpotify={ownSpotify}
              startWith={startWith}
              signIn={signIn}
              signOut={signOut}
              onOwnSpotify={(v) => setNative((n) => ({ ...n, own: v }))}
              go={(href) => {
                setOpen(null);
                router.push(href);
              }}
            />
          )}
        </Sheet>
      ))}
    </section>
  );
}

function GuideSheet({
  service,
  facts,
  deps,
  ownSpotify,
  startWith,
  signIn,
  signOut,
  onOwnSpotify,
  go,
}: {
  service: ServiceId;
  facts: Facts;
  deps: OwnDeps;
  ownSpotify: string;
  startWith: GuideId | null;
  signIn: (s: ServiceId, plan: Plan) => Promise<"left" | "paste" | "wait" | "none">;
  signOut: (s: ServiceId) => Promise<void>;
  onOwnSpotify: (v: string) => void;
  go: (href: string) => void;
}) {
  const plan = planFor(service, facts.plan);
  /** the guide on screen: the plan's, or the other one the DJ chose under More options */
  const [chosen, setChosen] = useState<GuideId | null>(
    startWith && (startWith === plan.primary || plan.advanced.includes(startWith)) ? startWith : null,
  );
  const shown = chosen ?? plan.primary;
  const g = shown ? guide(shown) : null;
  const via: Plan["via"] = chosen && chosen !== plan.primary ? "own" : plan.via;
  const settings = useStore((s) => s.settings);
  const [aiProvider, setAiProvider] = useState<KeyProvider>(
    settings.ai.provider === "acp" ? "anthropic" : settings.ai.provider,
  );
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState("");
  useLastTests();
  const inUse: KeyProvider = settings.ai.provider === "acp" ? "anthropic" : settings.ai.provider;
  const state = rowState(
    service,
    rowFacts(service, facts.connected[service], service === "ai" ? aiProvider : inUse, facts.checking),
  );
  const platform = APP ? "app" : "web";
  const steps = g ? stepsFor(g, platform) : [];
  const test: TestId | undefined = g?.test ?? KEYLESS_TEST[service];
  const signedIn =
    service === "spotify" || service === "dropbox" || service === "google_drive"
      ? facts.connected[service]
      : false;

  const doSignIn = async () => {
    setError("");
    setBusy(true);
    try {
      const r = await signIn(service, { ...plan, via });
      if (r === "paste") setCode("");
      else if (r === "wait") toast(t("guide.signin_opened"));
      else if (r === "none") setError(t("guide.test.fail.no_key"));
    } finally {
      setBusy(false);
    }
  };
  const finishCode = async () => {
    setBusy(true);
    try {
      const r = await finishOwnLogin({ code: code ?? "" }, deps);
      if (r.ok) {
        setCode(null);
        toast(t("guide.connected_toast", { label: label(service) }));
      } else setError(t("guide.signin_failed"));
    } finally {
      setBusy(false);
    }
  };
  const signinLabel = t(
    service === "spotify"
      ? "guide.signin.spotify"
      : service === "dropbox"
        ? "guide.signin.dropbox"
        : "guide.signin.google",
  );

  const narrow = useMediaQuery("(max-width: 599.98px)");
  const under = (s: GuideStep) => {
    switch (s.action) {
      case "pick_ai":
        // design gate: four providers do not fit a phone's step as segments ("OpenRouter" was cut): a menu row there
        return narrow ? (
          <div className="guide-pick mt-2" data-testid="guide-ai-provider">
            <PickerRow
              label={t("settings.provider")}
              value={aiProvider}
              items={KEY_PROVIDERS}
              onChange={(p) => p && setAiProvider(p)}
            />
          </div>
        ) : (
          <div className="mt-2">
            <Segmented
              value={aiProvider}
              items={KEY_PROVIDERS}
              onChange={(p) => setAiProvider(p)}
              label={t("settings.provider")}
            />
          </div>
        );
      case "paste":
        return g?.field ? (
          <PasteField
            guideId={g.id}
            kind={g.field.kind}
            name={t(g.field.label as MsgKey)}
            secret={g.field.secret}
            aiProvider={aiProvider}
            ownSpotify={ownSpotify}
            onOwnSpotify={onOwnSpotify}
          />
        ) : null;
      case "signin":
        // (1.1.7: the one primary of the sheet, under the steps: guideSignin below)
        return null;
      case "code":
        return code !== null || via !== "server" ? (
          <div className="mt-2 flex min-w-0 items-center gap-2">
            <input
              className="field min-h-11 min-w-0 flex-1 font-mono"
              aria-label={t("guide.code_label")}
              placeholder={t("guide.code_label")}
              value={code ?? ""}
              onChange={(e) => setCode(e.target.value.trim())}
              autoComplete="off"
              spellCheck={false}
              data-testid="guide-code"
            />
            <button
              type="button"
              className="btn btn-ghost min-h-11 shrink-0 px-3"
              onClick={() => void finishCode()}
              disabled={!code || busy}
              data-testid="guide-code-finish"
            >
              {t("guide.code_finish")}
            </button>
          </div>
        ) : null;
      case "open_sync":
        return (
          <button
            type="button"
            className="btn btn-ghost mt-2 min-h-11 w-full"
            onClick={() => go("/settings?section=library#settings-sync")}
            data-testid="guide-open-sync"
          >
            {t("guide.open_sync")}
          </button>
        );
      default:
        return null;
    }
  };

  return (
    <div className="guide-body" data-testid={`guide-body-${service}`} data-guide={shown ?? "none"}>
      <Group footer={g ? t(g.gives as MsgKey) : undefined}>
        <Row
          label={g ? t(g.title as MsgKey) : label(service)}
          value={<State state={state} />}
          sub={facts.who[service]}
          id={`guide-status-${service}`}
        />
        {plan.note && !g && <Para id={`guide-note-${service}`}>{t(plan.note)}</Para>}
        {plan.limitation && shown === plan.primary && state !== "connected" && (
          <Para id={`guide-limitation-${service}`}>{t(plan.limitation)}</Para>
        )}
      </Group>

      {g && steps.length > 0 && (
        <Group header={t("guide.steps")} footer={error || undefined}>
          <ol className="m-0 list-none p-0" data-testid="guide-steps">
            {steps.map((s, i) => {
              const links = (s.links ?? []).filter((l) => !l.when || l.when === aiProvider);
              const copies = (s.copy ?? [])
                .map((c) => ({ name: t(c.label as MsgKey), value: fill(c.value, facts.fillCtx) }))
                .filter((c) => c.value.trim() && !c.value.startsWith("/"));
              return (
                // the steps of one guide never reorder: the text key names the step
                <li key={String(s.text)} className="cell items-start" data-testid="guide-step">
                  <span
                    className="mt-0.5 inline-grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[var(--fill-2)] text-[0.8125rem] font-semibold tabular-nums"
                    aria-hidden
                  >
                    {i + 1}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-normal">
                    <span className="sr-only">{t("guide.step_n", { n: i + 1 })}: </span>
                    {t(s.text as MsgKey)}
                    {links.map((l) => (
                      <a
                        key={l.url}
                        href={l.url}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-ghost mt-2 flex min-h-11 w-full items-center justify-center gap-1.5"
                        data-testid="guide-link"
                        onClick={(e) => {
                          // the apps: the system browser, never T-DJ's own view
                          if (APP) {
                            e.preventDefault();
                            void openExternal(l.url);
                          }
                        }}
                      >
                        {t(l.label as MsgKey)}
                        <ExternalLink size={14} strokeWidth={2} aria-hidden />
                      </a>
                    ))}
                    {copies.map((c, k) => (
                      <CopyValue
                        // two values of one step may share a name (two permissions): the value tells them apart
                        key={c.value}
                        name={c.name}
                        value={c.value}
                        id={`guide-copy-${i + 1}-${k + 1}`}
                      />
                    ))}
                    {under(s)}
                  </span>
                </li>
              );
            })}
          </ol>
        </Group>
      )}

      {service === "ai" && g && steps.some((x) => x.action === "paste") && (
        <Group footer={t("modelPicker.footer")} data-testid="guide-model">
          <ModelRow
            provider={aiProvider}
            keyValue={keyOf(settings, aiProvider).key}
            model={keyOf(settings, aiProvider).model}
            onChoose={(m) =>
              useStore.getState().setSettings(withKey(useStore.getState().settings, aiProvider, { model: m }))
            }
            fetchOnMount
            id="guide-ai-model"
          />
        </Group>
      )}

      {steps.some((x) => x.action === "signin") && (
        <div className="guide-primary">
          <button
            type="button"
            className="btn btn-primary w-full"
            onClick={() => void doSignIn()}
            disabled={busy}
            data-testid={`guide-signin-${service}`}
          >
            {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : signinLabel}
          </button>
        </div>
      )}

      {service === "spotify" && shown === "spotify" && via === "server" && !facts.connected.spotify && (
        <Seats
          facts={facts}
          canOwn={plan.advanced.includes("spotify_own")}
          onOwn={() => setChosen("spotify_own")}
        />
      )}

      {test && (
        <TestConnection
          test={test}
          service={service}
          facts={facts}
          deps={deps}
          aiProvider={aiProvider}
          key={`${test}-${shown}`}
        />
      )}

      <FoldGroup header={t("guide.advanced")} id={`guide-advanced-${service}`} bare>
        {g && (
          <>
            <Group header={t("guide.who_label")}>
              <Para>{t(g.who as MsgKey)}</Para>
            </Group>
            <Group header={t("guide.limits_label")}>
              <Para>{t(g.limits as MsgKey)}</Para>
            </Group>
            <Group header={t("guide.trouble")}>
              {g.troubleshooting.map((x) => (
                <Para key={String(x)}>{t(x as MsgKey)}</Para>
              ))}
            </Group>
          </>
        )}
        <Group>
          {plan.advanced.map((id) =>
            shown === id ? null : (
              <Row
                key={id}
                label={t(guide(id).title as MsgKey)}
                sub={t(guide(id).who as MsgKey)}
                chevron
                onClick={() => setChosen(id)}
                id={`guide-use-${id}`}
              />
            ),
          )}
          {chosen && plan.primary && chosen !== plan.primary && (
            <Row
              label={t("guide.back_to", { title: t(guide(plan.primary).title as MsgKey) })}
              chevron
              onClick={() => setChosen(null)}
              id="guide-back"
            />
          )}
          {facts.managed.enabled && MANAGED_APP[service as keyof typeof MANAGED_APP] && (
            <OneTap service={service} />
          )}
          {service === "ai" && (
            <Row
              label={t("guide.open_ai")}
              chevron
              onClick={() => go("/settings?section=ai")}
              id="guide-open-ai"
            />
          )}
          {(service === "spotify" ||
            service === "dropbox" ||
            service === "google_drive" ||
            service === "youtube" ||
            service === "ai") && (
            <ConnLogPanel
              service={
                service === "google_drive"
                  ? ["google", "google_drive"]
                  : service === "youtube"
                    ? ["youtube", "google"]
                    : service
              }
              id={`guide-log-${service}`}
            />
          )}
          {signedIn && (
            <ActionRow
              label={t("guide.signout")}
              destructive
              onClick={() => void signOut(service)}
              id={`guide-signout-${service}`}
            />
          )}
          <Row
            tile={
              <Tile color="#636366">
                <BookOpen size={16} strokeWidth={2} />
              </Tile>
            }
            label={t("connections.full_guide")}
            sub={t("guide.owner_docs_sub")}
            chevron
            onClick={() => void openExternal(docsLink(DOCS[service]))}
            id={`guide-docs-${service}`}
          />
        </Group>
      </FoldGroup>
    </div>
  );
}

/**
 * 2026-12 (the DJ walkthrough, item 27: "0 of 5 seats, with no way to ask for a seat and no name or address of the
 * person to ask") — Spotify through the site's own sign-in: how many of its seats are taken, who the site owner is
 * when they left a contact, a ready request to copy and send them, and the way that needs no seat.
 */
function Seats({ facts, canOwn, onOwn }: { facts: Facts; canOwn: boolean; onOwn: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(
        t("connectors.hi_i_would_like_to_use", { origin: location.origin }),
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
      toast(t("connectors.request_copied_paste_it_to_the"));
    } catch {
      toast(t("connectors.copy_failed_select_the_text_and"));
    }
  };
  return (
    <Group
      header={t("guide.seats.header")}
      footer={t(facts.ownerContact ? "guide.seats.footer" : "guide.seats.footer_no_contact")}
      data-testid="guide-seats"
    >
      {facts.seats && (
        <Row
          label={t("connectors.seats_handed_out")}
          value={t("connectors.of", { used: facts.seats.used, max: facts.seats.max })}
          id="guide-seats-count"
        />
      )}
      {facts.ownerContact && (
        <Row
          label={t("connectors.organiser")}
          value={<span className="select-all">{facts.ownerContact}</span>}
          id="guide-seats-owner"
        />
      )}
      <ActionRow
        label={copied ? t("connectors.copied") : t("connectors.copy_my_request")}
        onClick={() => void copy()}
        id="guide-seats-copy"
      />
      {canOwn && <Row label={t("guide.spotify_own.title")} chevron onClick={onOwn} id="guide-seats-own" />}
    </Group>
  );
}

/** "Test connection": one real request, its answer in plain words. */
/** the Connection log's service names of a sheet's test (lib/connections/testConnection.ts → LOG_SERVICE) */
const LOG_OF: Partial<Record<ServiceId, readonly string[]>> = {
  google_drive: ["google", "google_drive"],
  youtube: ["youtube", "google"],
};

/** rg12: what the sync sheet's code field says right now (its Test connection waits for a valid code) */
const useSyncCodeField = create<{ verdict: "empty" | "ok" | "bad" }>(() => ({ verdict: "empty" }));

function TestConnection({
  test,
  service,
  facts,
  deps,
  aiProvider,
}: {
  test: TestId;
  service: ServiceId;
  facts: Facts;
  deps: OwnDeps;
  aiProvider: KeyProvider;
}) {
  const [busy, setBusy] = useState(false);
  const [resultRaw, setResult] = useState<TestOutcome | null>(null);
  // rg12: the sync sheet never tests nor reports success while its field says "That is not a sync code"
  const codeBad = useSyncCodeField((f) => test === "sync" && f.verdict === "bad");
  const result = codeBad ? null : resultRaw;
  const run = async () => {
    if (codeBad) return;
    setBusy(true);
    setResult(null);
    try {
      const byo = (await import("@/lib/connections/byo")).readByo();
      const s = useStore.getState();
      const k = keyOf(s.settings, aiProvider);
      const o = await runTest(test, {
        app: APP,
        fetch: (...a) => fetch(...a),
        invoke: deps.invoke,
        spotifyToken: () => s.spotifyToken?.access ?? null,
        youtubeKey: () =>
          byo.youtubeKey === KEYCHAIN_KEY ? "keychain" : byo.youtubeKey ? byo.youtubeKey : null,
        ownAccess: async (p) => (byo[p]?.connected ? ownAccess(p, deps) : null),
        serverSession: facts.serverSession,
        ai: () => ({
          provider: aiProvider,
          key: k.key,
          model: k.model,
          workspace: k.workspace ?? "",
          shared: facts.connected.ai && !k.key,
        }),
        syncServer: () => useSync.getState().server,
      });
      setResult(o);
      // every status that shows this provider says what this test said (lib/connections/lastTest.ts)
      const ref = testRef(service, aiProvider);
      if (ref) recordTest(ref.id, ref.fp, o);
    } finally {
      setBusy(false);
    }
  };
  const name =
    test === "ai" ? (KEY_PROVIDERS.find(([p]) => p === aiProvider)?.[1] ?? label(service)) : label(service);
  const m = result ? outcomeMessage(test, result, name) : null;
  // rg12: the result reads on the same white surface as Test connection and Show details (a grey footer band sat
  // between them); the live region is always there, empty until a test ran
  const status = (
    <span
      role="status"
      aria-live="polite"
      data-testid="guide-test-result"
      data-code={result?.code}
      className={
        result ? (result.ok ? "text-[var(--green-text)]" : "text-[var(--destructive-text)]") : undefined
      }
    >
      {result &&
        (result.ok ? (
          <Check size={14} strokeWidth={2.5} className="mr-1 inline align-[-2px]" aria-hidden />
        ) : (
          <CircleAlert size={14} strokeWidth={2.5} className="mr-1 inline align-[-2px]" aria-hidden />
        ))}
      {m ? t(m.key, m.vars) : ""}
    </span>
  );
  return (
    <Group>
      <ActionRow
        label={t("guide.test")}
        onClick={() => void run()}
        busy={busy}
        disabled={codeBad}
        id={`guide-test-${service}`}
      />
      <div className="guide-test-status" data-empty={result ? undefined : ""}>
        {status}
      </div>
      {/* design gate: a failed test offers its Connection log at once (Show details / Copy log), not only under
          More options */}
      {result && !result.ok && (
        <ConnLogPanel service={LOG_OF[service] ?? service} id={`guide-test-log-${service}`} />
      )}
    </Group>
  );
}

/**
 * The one field of a guide: what the DJ pasted, checked by shape, kept on this device. 2026-12 (DJ round 2): also
 * the lyrics keys' field (components/song/LyricsConnections.tsx, `lyrics`), so every key field has the dots, the eye,
 * the "ends in" line, Save and the Keychain in the apps.
 */
export function PasteField({
  guideId,
  kind,
  name,
  secret,
  aiProvider = "anthropic",
  ownSpotify = "",
  onOwnSpotify = () => {},
  lyrics,
}: {
  guideId: GuideId | `lyrics-${"musixmatch" | "genius"}`;
  kind: FieldKind;
  name: string;
  secret: boolean;
  aiProvider?: KeyProvider;
  ownSpotify?: string;
  onOwnSpotify?: (v: string) => void;
  /** kind "lyrics_key": whose key */
  lyrics?: "musixmatch" | "genius";
}) {
  const byo = useByo();
  const settings = useStore((s) => s.settings);
  const lyricsKey = useLyricsSources((s) => (lyrics ? s[lyrics].key : ""));
  const saved: string =
    kind === "spotify_client_id"
      ? ownSpotify
      : kind === "dropbox_app_key"
        ? ownClientId("dropbox", byo)
        : kind === "google_client_id"
          ? ownClientId("google", byo)
          : kind === "youtube_key"
            ? (byo.youtubeKey ?? "")
            : kind === "ai_key"
              ? keyOf(settings, aiProvider).key
              : kind === "lyrics_key"
                ? lyricsKey
                : "";
  // a public ID is shown as saved; a key never comes back into the field
  const [draft, setDraft] = useState(secret ? "" : saved);
  // a pasted secret stays hidden; the eye shows it, and the line under the field names its end and length
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // biome-ignore lint/correctness/useExhaustiveDependencies: another provider's key is another field
  useEffect(() => {
    if (secret) setDraft("");
  }, [aiProvider]);
  const invalid = (v: string): boolean => {
    switch (kind) {
      case "spotify_client_id":
        return !validSpotifyClientId(v);
      case "youtube_key":
        return !validYoutubeKey(v);
      case "dropbox_app_key":
        return !validDropboxAppKey(v);
      case "google_client_id":
        return !validGoogleClientId(v);
      case "sync_code":
        return !parseCode(v);
      default:
        return v.length < 16 || /\s/.test(v);
    }
  };
  const save = async (raw: string) => {
    // a Client ID pasted with its label, a line break or an invisible space is still the ID
    const v = kind === "spotify_client_id" ? cleanSpotifyClientId(raw) : raw.trim();
    setError("");
    if (v && invalid(v)) return setError(t(`guide.invalid.${kind}`));
    setBusy(true);
    try {
      switch (kind) {
        case "spotify_client_id":
          if (APP) {
            await saveOwnSpotifyClientId(v);
            if (settings.spotifyClientId) useStore.getState().setSettings({ spotifyClientId: "" });
          } else useStore.getState().setSettings({ spotifyClientId: v });
          onOwnSpotify(v);
          break;
        case "youtube_key":
          await saveYoutubeKey(v, { app: APP, invoke: (c, a) => invoke(c, a) });
          // the apps keep only the Keychain's mark: a new key there is a new, untested key
          forgetTest("youtube");
          break;
        case "dropbox_app_key":
          saveOwnClientId("dropbox", v);
          break;
        case "google_client_id":
          saveOwnClientId("google", v);
          break;
        case "ai_key": {
          if (APP) await saveAiKey(aiProvider, v);
          const s = useStore.getState();
          const withProvider = v
            ? { ...s.settings, ...chooseKeyProvider(s.settings, aiProvider) }
            : s.settings;
          s.setSettings(withKey(withProvider, aiProvider, { key: v && APP ? KEYCHAIN_KEY : v }));
          forgetTest(`ai:${aiProvider}`);
          break;
        }
        case "lyrics_key": {
          if (!lyrics) break;
          // the apps: the Keychain holds it and the page only the mark (lib/lyricsSources.ts → saveLyricsKey)
          if (APP) await saveLyricsKey(lyrics, v);
          else {
            const st = useLyricsSources.getState();
            st.set({ [lyrics]: { ...st[lyrics], key: v } });
          }
          forgetTest(`lyrics:${lyrics}`);
          break;
        }
        case "sync_code":
          if (!(await useSync.getState().join(v))) return setError(t("guide.invalid.sync_code"));
          toast(t("guide.joined"));
          setDraft("");
          return;
      }
      if (secret) setDraft("");
      toast(v ? (APP && secret ? t("guide.saved_keychain") : t("guide.saved")) : t("guide.removed"));
    } catch {
      setError(t("guide.save_failed"));
    } finally {
      setBusy(false);
    }
  };
  const fieldId = `guide-field-${guideId}`;
  const hint = secret && saved ? keyHint(saved) || t("guide.saved_keychain") : "";
  const cleaned = kind === "spotify_client_id" ? cleanSpotifyClientId(draft) : draft.trim();
  // live check by shape: a glyph and one line, as the DJ types or pastes
  const verdict: "empty" | "ok" | "bad" = !cleaned ? "empty" : invalid(cleaned) ? "bad" : "ok";
  const shownBad = verdict === "bad" || (kind === "sync_code" && !!error);
  useEffect(() => {
    if (kind !== "sync_code") return;
    useSyncCodeField.setState({ verdict: shownBad ? "bad" : verdict });
    return () => useSyncCodeField.setState({ verdict: "empty" });
  }, [kind, verdict, shownBad]);
  const canSave = !busy && verdict === "ok" && (secret || cleaned !== saved);
  const paste = async () => {
    try {
      const v = (await navigator.clipboard.readText()).trim();
      if (v) setDraft(v);
    } catch {
      toast(t("guide.paste_failed"));
    }
  };
  return (
    <div className="kfield-wrap" data-testid={`guide-paste-${guideId}`}>
      <label className="kfield" htmlFor={fieldId} data-state={verdict}>
        <span className="kfield-label">{name}</span>
        <span className="kfield-line">
          <input
            id={fieldId}
            type={secret && !reveal ? "password" : "text"}
            className={`kfield-input${draft ? " kfield-filled" : ""}${secret && !reveal && draft ? " kfield-masked" : ""}`}
            placeholder={hint ? t("guide.saved_hint", { hint }) : t("guide.paste_placeholder")}
            value={draft}
            onChange={(e) => {
              setError("");
              setDraft(e.target.value.trim());
            }}
            onKeyDown={(e) => e.key === "Enter" && canSave && void save(draft)}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            data-testid={fieldId}
          />
          {verdict === "ok" && <Check size={17} className="kfield-ok shrink-0" aria-hidden />}
          {verdict === "bad" && <CircleAlert size={17} className="kfield-bad shrink-0" aria-hidden />}
          {secret && draft && (
            <button
              type="button"
              className="kfield-clear"
              onClick={() => setReveal((r) => !r)}
              aria-label={t(reveal ? "guide.hide_key" : "guide.show_key")}
              aria-pressed={reveal}
              data-testid={`${fieldId}-reveal`}
            >
              {reveal ? <EyeOff size={17} aria-hidden /> : <Eye size={17} aria-hidden />}
            </button>
          )}
          {draft ? (
            <button
              type="button"
              className="kfield-clear"
              onClick={() => {
                setDraft("");
                setReveal(false);
              }}
              aria-label={t("guide.clear_field")}
            >
              <CircleX size={17} aria-hidden />
            </button>
          ) : (
            <button type="button" className="kfield-paste" onClick={() => void paste()}>
              {t("guide.paste")}
            </button>
          )}
        </span>
      </label>
      {(error || verdict === "bad") && (
        <p className="kfield-msg kfield-msg-bad" role="alert" data-testid={`${fieldId}-error`}>
          {error || t(`guide.invalid.${kind}`)}
        </p>
      )}
      {!error && verdict === "ok" && (
        <p className="kfield-msg kfield-msg-ok" data-testid={`${fieldId}-ok`}>
          {secret
            ? t("guide.key_summary", { end: cleaned.slice(-4), count: cleaned.length })
            : t("guide.looks_right")}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary mt-3 w-full"
        onClick={() => void save(draft)}
        disabled={!canSave}
        data-testid={`${fieldId}-save`}
      >
        {busy ? <LoaderCircle size={16} className="animate-spin" aria-hidden /> : t("guide.save")}
      </button>
      {saved && kind !== "sync_code" && (
        <button
          type="button"
          className="btn-plain mt-1 w-full text-[var(--destructive-text)]"
          onClick={() => {
            setDraft("");
            void save("");
          }}
          data-testid={`${fieldId}-remove`}
        >
          {t("guide.remove")}
        </button>
      )}
    </div>
  );
}

/** "Connect through this server (one tap)": the server's Pipedream Connect, optional (lib/connections/managed.ts). */
function OneTap({ service }: { service: ServiceId }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      await startManaged(service as Parameters<typeof startManaged>[0], {
        app: APP,
        fetch: (...a) => fetch(...a),
        openExternal: (u) => openExternal(u),
        openTab: () => window.open("", "_blank"),
      });
      toast(t("connections.managed.opened"));
    } catch (e) {
      toast(t("connections.managed.failed", { reason: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Row
      label={t("guide.one_tap")}
      sub={t("guide.one_tap_sub")}
      chevron
      busy={busy}
      onClick={() => void go()}
      id={`guide-one-tap-${service}`}
    />
  );
}
