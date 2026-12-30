"use client";
import {
  ArrowRightLeft,
  HardDrive,
  KeyRound,
  ListVideo,
  UserRound,
  UserX,
  Webhook,
  WifiOff,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { appLogin } from "@/lib/app/login";
import { nativeInfo, spotifyClient } from "@/lib/app/native";
import { APP } from "@/lib/app/target";
import { t } from "@/lib/i18n";
import { openExternal } from "@/lib/openLink";
import { directLogout, type GoogleFeature, googleLoginUrl, useConnectors } from "@/lib/spotify";
import { APP_REDIRECT, refusalChecklist, spotifyRefusalText } from "@/lib/spotifyOwnApp";
import { spotifySaid } from "@/lib/spotifySaid";
import { useStore } from "@/lib/store";
import { toast } from "@/lib/toast";
import { OPEN_GUIDE } from "./Connections";
import { ConnLogPanel, ErrorSheet } from "./ErrorSheet";
import { ActionRow, Group, Row, Tile } from "./Form";
import { Sheet } from "./Sheet";

const SPOTIFY_DASHBOARD = "https://developer.spotify.com/dashboard";

const DRIVE_COLOR = "#1fa463";
const YOUTUBE_COLOR = "#ff0000";
const tile = (color: string, icon: ReactNode) => <Tile color={color}>{icon}</Tile>;
const DROPBOX_COLOR = "#0061ff";
const GOOGLE_COLOR = "#4285f4";

/** GET /api/admin/public: what any DJ may know (no secret in it, see lib/server/admin.ts → publicStatus). */
export interface PublicStatus {
  providers: Record<"spotify" | "google" | "dropbox", boolean>;
  ownerContact: string;
  seats: Record<"spotify" | "google" | "dropbox", { used: number; max: number }>;
  ai: { shared: boolean; dailyLimit: number };
}
export async function fetchPublicStatus(): Promise<PublicStatus | null> {
  try {
    const r = await fetch("/api/admin/public", { cache: "no-store" });
    return r.ok ? ((await r.json()) as PublicStatus) : null;
  } catch {
    return null;
  }
}
/** The message a DJ sends the site owner to get one of the Spotify seats. */
export const seatRequest = (origin: string) => t("connectors.hi_i_would_like_to_use", { origin });

/** The status dot in front of a row value: green connected, grey not. */
function Dot({ on }: { on: boolean }) {
  return (
    <span
      className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full align-middle"
      style={{ background: on ? "var(--system-green)" : "var(--label-3)" }}
      aria-hidden
    />
  );
}
const withDot = (on: boolean, text: string) => (
  <span className="inline-flex items-center">
    <Dot on={on} />
    {text}
  </span>
);

/** What a sign-in says in the address when it comes back, as one toast. */
function arrivalToast(connected: string | null, error: string | null, said?: string | null): string {
  if (connected === "spotify") return t("connectors.logged_in_with_spotify");
  if (connected === "google") return t("connectors.connected_with_google");
  if (connected === "dropbox") return t("connectors.connected_to_dropbox");
  if (connected) return t("connectors.connected_you_can_close_the_other");
  const m = error?.match(/^(spotify|google|dropbox)_(\w+)$/);
  if (m) {
    const who =
      m[1] === "spotify"
        ? t("connectors.spotify")
        : m[1] === "google"
          ? t("connectors.google")
          : t("connectors.dropbox");
    if (m[1] === "spotify" && (said || /^(redirect|client|premium|not_listed|failed)$/.test(m[2] ?? "")))
      return spotifyRefusalText(m[2] ?? "failed", said);
    if (m[2] === "denied") return t("connectors.did_not_grant_access", { who });
    if (m[2] === "state") return t("connectors.the_login_expired_try_again");
    return t("connectors.could_not_finish_the_login", { who });
  }
  return t("connectors.the_connection_was_not_completed");
}

/**
 * Settings → Connections, under the guided list (components/Connections.tsx): only what that list does not cover.
 * 2026-12 (the DJ walkthrough, items 27 and 31): Spotify, Dropbox, Deezer, MusicBrainz and the one-tap rows were
 * here a second time, each with its own words for the same state; they are gone, and every link to one of them lands
 * on its one row in the guided list. What stays:
 *   - Google permissions: which of Drive and YouTube playlists this site's Google sign-in may use, one at a time
 *     (only where the site owner turned Google on);
 *   - the site owner's setup, on a site where nothing is turned on yet;
 *   - your own automation: an address that receives every export;
 *   - what a sign-in says when it comes back (a toast), and the sheet for a Spotify account the site cannot let in.
 */
export function Connectors() {
  const { overrides, updateOverrides } = useStore();
  const { spotify, google, dropbox, reload } = useConnectors();
  const [open, setOpen] = useState<"google" | "webhook" | "notlisted" | "unreachable" | null>(null);
  const [pub, setPub] = useState<PublicStatus | null>(null);
  const [otherWays, setOtherWays] = useState(false);
  const [requestCopied, setRequestCopied] = useState(false);
  useEffect(() => {
    void fetchPublicStatus().then(setPub);
  }, []);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** apps: Google signs in through a linked T-DJ server only (the guided list has the app's own way) */
  const [linked, setLinked] = useState(false);
  useEffect(() => {
    if (APP) void nativeInfo().then((i) => setLinked(!!i.linkedServer));
  }, []);
  const showDirect = !APP || linked;
  /** apps: whether the DJ signs in through their own Spotify app (the refusal sheet words it for that) */
  const [ownApp, setOwnApp] = useState(false);
  const [appId, setAppId] = useState("");
  useEffect(() => {
    if (APP && open === "notlisted")
      void spotifyClient().then((c) => {
        setOwnApp(c.own);
        setAppId(c.id);
      });
  }, [open]);
  const [retrying, setRetrying] = useState(false);
  const retrySpotify = async () => {
    setRetrying(true);
    try {
      const s = await reload();
      if (s?.user) {
        setOpen(null);
        toast(arrivalToast("spotify", null));
      } else if (s?.reason) {
        setOpen("unreachable");
        toast(t("errors.tdj_could_not_reach", { who: "Spotify" }));
      } else {
        if (s?.notListed) setOpen("notlisted");
        toast(t("connectors.spotify_still_refuses"));
      }
    } finally {
      setRetrying(false);
    }
  };
  // back from a sign-in: say so once, clean the address
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const connected = q.get("connected");
    const error = q.get("error");
    if (!connected && !error) return;
    // a DJ the site owner has not listed in the Spotify dashboard gets a sheet that says what to do, not a toast
    const said = q.get("spotify_said");
    if (error === "spotify_not_listed") {
      setOpen("notlisted");
      if (said) toast(spotifyRefusalText("not_listed", said));
    } else toast(arrivalToast(connected, error, said));
    history.replaceState(null, "", location.pathname);
  }, []);
  // the apps: signed in, but Spotify refuses the account (Development Mode, not listed): say why, once per view
  const notListed = !!spotify?.notListed;
  useEffect(() => {
    if (notListed) setOpen("notlisted");
  }, [notListed]);
  // 1.1.7: T-DJ itself could not reach Spotify (its own allowlist, no connection): a sheet that says so, never
  // "Spotify did not let you in"
  const ownReason = APP ? (spotify?.reason ?? "") : "";
  useEffect(() => {
    if (ownReason) setOpen("unreachable");
  }, [ownReason]);
  const copyRequest = async () => {
    try {
      await navigator.clipboard.writeText(seatRequest(location.origin));
      setRequestCopied(true);
      setTimeout(() => setRequestCopied(false), 1500);
      toast(t("connectors.request_copied_paste_it_to_the"));
    } catch {
      toast(t("connectors.copy_failed_select_the_text_and"));
    }
  };
  const seats = pub?.seats.spotify;
  const webhookUrl = overrides.connectors?.webhookUrl ?? "";
  const saveHook = () => {
    const v = draft.trim();
    if (v && !/^https:\/\//i.test(v)) {
      toast(t("connectors.the_webhook_must_be_an_https"));
      return;
    }
    updateOverrides((o) => ({ ...o, connectors: { ...(o.connectors ?? {}), webhookUrl: v || undefined } }));
    setOpen(null);
    toast(v ? t("connectors.webhook_saved_in_this_browser") : t("connectors.webhook_removed"));
  };
  const disconnectGoogle = async () => {
    setBusy("google-logout");
    try {
      await directLogout("google");
      await reload();
      toast(t("connectors.disconnected_from_google"));
    } finally {
      setBusy(null);
    }
  };
  const googleUser = google?.user ?? null;
  const granted = (f: GoogleFeature) => google?.scopes?.[f] ?? false;
  const googleHere = showDirect && !!google?.hosted;
  // no service is turned on for this site: the site owner sets them up in the app itself, at /admin
  const needsOwnerSetup =
    !APP &&
    spotify !== null &&
    google !== null &&
    dropbox !== null &&
    !spotify.hosted &&
    !google.hosted &&
    !dropbox.hosted;

  return (
    <>
      {(googleHere || needsOwnerSetup) && (
        <Group header={t("connectors.this_site")} id="connectors-site">
          {googleHere && (
            <Row
              tile={tile(GOOGLE_COLOR, <HardDrive size={16} strokeWidth={2} />)}
              label={t("connectors.google_permissions")}
              sub={t("connectors.drive_files_youtube_playlists")}
              value={
                googleUser ? withDot(true, googleUser.name) : withDot(false, t("connectors.not_connected"))
              }
              chevron
              onClick={() => setOpen("google")}
              id="connector-google-permissions"
            />
          )}
          {needsOwnerSetup && (
            <Row
              tile={tile("#636366", <KeyRound size={16} strokeWidth={2} />)}
              label={t("connectors.owner_setup")}
              sub={t("connectors.turn_on_one_tap_logins_for")}
              value={t("connectors.open")}
              chevron
              onClick={() => location.assign("/admin")}
              id="connector-owner-setup"
            />
          )}
        </Group>
      )}

      <Group
        header={t("connectors.your_automation")}
        footer={t("connectors.for_djs_who_run_their_own")}
        id="connectors"
      >
        <Row
          tile={tile("#5856d6", <Webhook size={16} strokeWidth={2} />)}
          label={t("connectors.bring_your_own_automation")}
          sub={t("connectors.export_webhook_for_pipedream_make_zapier")}
          value={webhookUrl ? t("connectors.set") : t("connectors.off")}
          chevron
          onClick={() => {
            setDraft(webhookUrl);
            setOpen("webhook");
          }}
          id="connector-webhook"
        />
      </Group>

      <Sheet
        open={open === "google"}
        onClose={() => setOpen(null)}
        title={t("connectors.google_permissions")}
        trailing={t("connectors.done")}
      >
        <Group header={t("connectors.account")} footer={t("connectors.one_google_account_for_two_things")}>
          <Row
            label={t("connectors.status")}
            value={
              google === null
                ? t("connectors.checking")
                : googleUser
                  ? t("connectors.connected_as", { name: googleUser.name })
                  : t("connectors.not_connected")
            }
            sub={googleUser?.email}
            busy={google === null}
          />
          {googleUser ? (
            <ActionRow
              label={t("connectors.disconnect")}
              destructive
              onClick={disconnectGoogle}
              busy={busy === "google-logout"}
              id="google-logout"
            />
          ) : (
            <ActionRow
              label={t("connectors.connect_with_google")}
              onClick={() => location.assign(googleLoginUrl("", "/settings?section=connections"))}
              id="google-login"
            />
          )}
        </Group>
        {googleUser && (
          <Group
            header={t("connectors.permissions")}
            footer={t("connectors.each_permission_is_asked_once_on")}
          >
            <Row
              tile={tile(DRIVE_COLOR, <HardDrive size={16} strokeWidth={2} />)}
              label={t("connectors.google_drive")}
              sub={t("connectors.export_files_in_a_tdj_folder")}
              value={
                granted("drive")
                  ? withDot(true, t("connectors.allowed"))
                  : withDot(false, t("connectors.not_yet"))
              }
              id="google-scope-drive"
            />
            {!granted("drive") && (
              <ActionRow
                label={t("connectors.allow_google_drive")}
                onClick={() => location.assign(googleLoginUrl("drive", "/settings?section=connections"))}
                id="google-grant-drive"
              />
            )}
            <Row
              tile={tile(YOUTUBE_COLOR, <ListVideo size={16} strokeWidth={2} />)}
              label={t("connectors.youtube")}
              sub={t("connectors.playlists_youtube_music_sees_them_too")}
              value={
                granted("youtube")
                  ? withDot(true, t("connectors.allowed"))
                  : withDot(false, t("connectors.not_yet"))
              }
              id="google-scope-youtube"
            />
            {!granted("youtube") && (
              <ActionRow
                label={t("connectors.allow_youtube")}
                onClick={() => location.assign(googleLoginUrl("youtube", "/settings?section=connections"))}
                id="google-grant-youtube"
              />
            )}
          </Group>
        )}
      </Sheet>

      {APP && (
        <ErrorSheet
          open={open === "notlisted"}
          onClose={() => {
            setOpen(null);
            setOtherWays(false);
          }}
          testId="spotify-not-listed"
          title={t("connectors.spotify_did_not_let_you_in")}
          glyph={<UserX size={28} strokeWidth={2} />}
          message={t(ownApp ? "connectors.app_refused_own" : "connectors.app_refused_built_in")}
          said={
            spotify?.refusal
              ? { who: t("errors.spotify_said"), text: spotifySaid(spotify.refusal) }
              : undefined
          }
          facts={
            appId
              ? [
                  {
                    label: t("connectors.spotify_app_used"),
                    value: t(ownApp ? "connectors.app_yours_ending" : "connectors.app_built_in_ending", {
                      tail: appId.slice(-4),
                    }),
                    copy: ownApp ? appId : undefined,
                    id: "not-listed-app-used",
                  },
                  { label: t("errors.redirect_uri"), value: APP_REDIRECT, copy: APP_REDIRECT },
                ]
              : undefined
          }
          steps={ownApp ? refusalChecklist({ app: true }).map((text) => ({ text })) : undefined}
          primary={
            ownApp
              ? {
                  label: t("connectors.try_again"),
                  onClick: () => void retrySpotify(),
                  busy: retrying,
                  id: "not-listed-retry",
                }
              : {
                  label: t("guide.spotify_own.title"),
                  id: "not-listed-own-app",
                  onClick: () => {
                    setOpen(null);
                    window.dispatchEvent(
                      new CustomEvent(OPEN_GUIDE, { detail: { service: "spotify", guide: "spotify_own" } }),
                    );
                  },
                }
          }
          secondary={[
            ...(ownApp
              ? [
                  {
                    label: t("errors.open_spotify_dashboard"),
                    onClick: () => void openExternal(SPOTIFY_DASHBOARD),
                    id: "not-listed-dashboard",
                  },
                  {
                    label: t("connectors.log_in_again"),
                    onClick: () => {
                      setOpen(null);
                      void appLogin("spotify", "/settings?section=connections");
                    },
                    id: "not-listed-login",
                  },
                ]
              : []),
            {
              label: otherWays ? t("connectors.hide_other_ways") : t("connectors.other_ways"),
              onClick: () => setOtherWays((v) => !v),
              id: "not-listed-other",
            },
          ]}
        >
          {otherWays && <OtherWays google={google} dropbox={dropbox} />}
          <ConnLogPanel service="spotify" id="not-listed-log" />
        </ErrorSheet>
      )}

      {APP && (
        <ErrorSheet
          open={open === "unreachable"}
          onClose={() => setOpen(null)}
          testId="spotify-unreachable"
          tone="error"
          title={t("errors.tdj_could_not_reach", { who: "Spotify" })}
          glyph={<WifiOff size={28} strokeWidth={2} />}
          message={t("errors.tdj_could_not_reach_body", {
            who: "Spotify",
            reason: spotify?.reason ?? t("errors.no_connection"),
          })}
          steps={[
            { text: t("errors.check_connection") },
            { text: t("errors.update_app") },
            { text: t("errors.copy_log_send") },
          ]}
          primary={{
            label: t("connectors.try_again"),
            onClick: () => void retrySpotify(),
            busy: retrying,
            id: "unreachable-retry",
          }}
        >
          <ConnLogPanel service="spotify" id="unreachable-log" />
        </ErrorSheet>
      )}

      <Sheet
        open={!APP && open === "notlisted"}
        onClose={() => {
          setOpen(null);
          setOtherWays(false);
        }}
        title={t("connectors.spotify_did_not_let_you_in")}
        closeX
        detents={["medium", "large"]}
        testId="spotify-not-listed"
      >
        {APP ? null : (
          <Group header={t("connectors.why")} footer={t("connectors.spotify_limits_a_small_app_like")}>
            <div className="cell">
              <span className="whitespace-normal">{t("connectors.this_app_can_let_in_5")}</span>
            </div>
            {seats && (
              <Row
                label={t("connectors.seats_handed_out")}
                value={t("connectors.of", { used: seats.used, max: seats.max })}
              />
            )}
            {pub?.ownerContact && (
              <Row
                tile={
                  <Tile color="#636366">
                    <UserRound size={16} strokeWidth={2} />
                  </Tile>
                }
                label={t("connectors.organiser")}
                value={<span className="select-all">{pub.ownerContact}</span>}
                id="not-listed-contact"
              />
            )}
            <ActionRow
              label={requestCopied ? t("connectors.copied") : t("connectors.copy_my_request")}
              onClick={copyRequest}
              id="not-listed-copy"
            />
            <div className="cell">
              <span className="whitespace-normal">{t("spotify_own.not_listed_own")}</span>
            </div>
            <ActionRow
              label={t("guide.spotify_own.title")}
              onClick={() => {
                setOtherWays(false);
                setOpen(null);
                // the one guide for a DJ's own Spotify app is in the guided list
                window.dispatchEvent(
                  new CustomEvent(OPEN_GUIDE, { detail: { service: "spotify", guide: "spotify_own" } }),
                );
              }}
              id="not-listed-own-app"
            />
            <ActionRow
              label={otherWays ? t("connectors.hide_other_ways") : t("connectors.other_ways")}
              onClick={() => setOtherWays((v) => !v)}
              id="not-listed-other"
            />
          </Group>
        )}
        {otherWays && <OtherWays google={google} dropbox={dropbox} />}
      </Sheet>

      <Sheet
        open={open === "webhook"}
        onClose={() => setOpen(null)}
        title={t("connectors.your_automation")}
        trailing={t("connectors.save")}
        onTrailing={saveHook}
        detents={["medium", "large"]}
      >
        <Group header={t("connectors.webhook_url")} footer={t("connectors.paste_a_pipedream_make_zapier_or")}>
          <label htmlFor="connector-webhook-url" className="cell">
            <span className="sr-only">{t("connectors.webhook_url")}</span>
            <input
              id="connector-webhook-url"
              className="field font-mono"
              data-autofocus
              inputMode="url"
              placeholder="https://…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        </Group>
        {webhookUrl && (
          <Group>
            <ActionRow
              label={t("connectors.remove_webhook")}
              destructive
              onClick={() => {
                setDraft("");
                updateOverrides((o) => ({
                  ...o,
                  connectors: { ...(o.connectors ?? {}), webhookUrl: undefined },
                }));
                setOpen(null);
              }}
            />
          </Group>
        )}
      </Sheet>
    </>
  );
}

/** Other ways to get a night to Spotify without signing in (the refusal sheets) */
function OtherWays({
  google,
  dropbox,
}: {
  google?: { hosted?: boolean } | null;
  dropbox?: { hosted?: boolean } | null;
}) {
  return (
    <Group
      header={t("connectors.other_ways")}
      footer={t("connectors.the_transfer_service_matches_every_track")}
      id="not-listed-other-ways"
    >
      <Row
        tile={
          <Tile color="#1db954">
            <ArrowRightLeft size={16} strokeWidth={2} />
          </Tile>
        }
        label={t("connectors.spotify_via_a_transfer_service")}
        sub={t("connectors.export_send_to_a_csv_for")}
        value={t("connectors.open_compose")}
        chevron
        onClick={() => location.assign("/")}
        id="not-listed-transfer"
      />
      <Row
        tile={tile(YOUTUBE_COLOR, <ListVideo size={16} strokeWidth={2} />)}
        label={t("connectors.youtube_playlist")}
        sub={t("connectors.export_send_to_youtube")}
        value={google?.hosted ? t("connectors.available") : t("connectors.not_enabled")}
      />
      <Row
        tile={tile(DROPBOX_COLOR, <HardDrive size={16} strokeWidth={2} />)}
        label={t("connectors.files_to_dropbox_or_drive")}
        sub={t("connectors.rekordbox_traktor_m3u8_csv")}
        value={dropbox?.hosted || google?.hosted ? t("connectors.available") : t("connectors.not_enabled")}
      />
    </Group>
  );
}
