"use client";
import { Cloud, FolderSync, KeyRound, QrCode as QrIcon, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActionRow, FieldRow, FoldGroup, Group, Row, SegmentedRow, SwitchRow, Tile } from "@/components/Form";
import {
  DeviceSheet,
  DeviceTile,
  type JoinPreview,
  JoinPreviewSheet,
  LinkDeviceSheet,
  when,
} from "@/components/sync/SyncSheets";
import { APP } from "@/lib/app/target";
import { DOCS_URL } from "@/lib/connections/catalog";
import { downloadBlob } from "@/lib/download";
import { plural } from "@/lib/i18n";
import { useT } from "@/lib/i18n/useT";
import { useStore } from "@/lib/store";
import { BUILD_SYNC_URL, type ServerMode, startSync, useSync } from "@/lib/sync/client";
import {
  CODE_PREFIX,
  canJoin,
  codeFromHash,
  codeProblem,
  formatTyping,
  fromJoinField,
  joinFieldValue,
  normalizeCode,
} from "@/lib/sync/code";
import { exportEncrypted, exportPlain, LIBRARY_EXT, mergeImport, readLibraryFile } from "@/lib/sync/file";
import { storeSide, storesReady } from "@/lib/sync/local";
import { toast } from "@/lib/toast";

/**
 * Settings → Sync (docs/SYNC.md), one self-contained block: it slots into the Settings page as is, or into a "Sync"
 * category of a categorized Settings. Turn on / join with a code or a link, Link another device (QR code, link,
 * code), status with what is waiting to be sent, the devices (rename this one, remove another), the sync server,
 * iCloud (the Apple apps), Leave, Change sync code, and the library file for anyone without either.
 *
 * Joining always shows the library first and asks (components/sync/SyncSheets.tsx): a link opened by mistake, or one
 * somebody else sent, never joins by itself.
 */
/** the stores hold this device's nights (a look at a library counts them) */
async function storesLoaded(ms = 8000): Promise<void> {
  const end = Date.now() + ms;
  while (!storesReady() && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
}

/** the guide for running a T-DJ of your own (the UI links to it; it never prints a file path) */
const SELF_DEPLOY_GUIDE = DOCS_URL.replace(/CONNECTORS\.md$/, "SELF_DEPLOY.md");

export function SyncSettings() {
  const t = useT();
  const s = useSync();
  const [joinCode, setJoinCode] = useState("");
  const [joinError, setJoinError] = useState(false);
  const [preview, setPreview] = useState<JoinPreview | null>(null);
  const [deviceOpen, setDeviceOpen] = useState<string | null>(null);
  const [canPaste, setCanPaste] = useState(false);
  const localNights = useStore((x) => x.history.length);
  const [busy, setBusy] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [armed, setArmed] = useState<"leave" | "reset" | null>(null);
  const [url, setUrl] = useState("");
  const [urlError, setUrlError] = useState(false);
  const [modeUI, setModeUI] = useState<ServerMode | null>(null);
  const [fileCode, setFileCode] = useState("");
  const [fileNote, setFileNote] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const c = s.config;

  /** look at the library a code opens, then ask (nothing is joined or written until the DJ says so) */
  const look = useCallback(async (code: string) => {
    setPreview({ code, peek: null });
    await storesLoaded();
    const peek = await useSync
      .getState()
      .peek(code)
      .catch(() => null);
    // (closed, or another code asked for, while it looked)
    setPreview((cur) =>
      cur?.code === code
        ? {
            code,
            peek: peek ?? {
              reachable: false,
              replaced: false,
              records: 0,
              nights: 0,
              shared: 0,
              devices: [],
            },
          }
        : cur,
    );
  }, []);

  useEffect(() => {
    startSync();
    setCanPaste(typeof navigator !== "undefined" && typeof navigator.clipboard?.readText === "function");
    // a code in the address (#sync=… from a QR code or a link): taken out of the address at once (it is never sent
    // anywhere, and does not stay in the history), then shown as a library to join
    const fromLink = () => {
      if (!/(^#|&)sync=/.test(location.hash)) return;
      const code = codeFromHash(location.hash);
      history.replaceState(null, "", `${location.pathname}${location.search}#settings-sync`);
      if (!code) return setJoinError(true);
      void useSync
        .getState()
        .init()
        .then(() => {
          if (useSync.getState().config?.code === code) return toast(t("devsync.already_linked"));
          setJoinCode(code);
          void look(code);
        });
    };
    fromLink();
    void s.init();
    window.addEventListener("hashchange", fromLink);
    return () => window.removeEventListener("hashchange", fromLink);
  }, [s.init, look, t]);
  // another device changed the code and left the new one for this device: say so once
  useEffect(() => {
    if (s.followed <= 0) return;
    toast(t("devsync.followed"));
    useSync.setState({ followed: 0 });
  }, [s.followed, t]);
  const saved = c?.server ?? s.pendingServer;
  useEffect(() => {
    if (saved.mode === "custom") setUrl(saved.url);
  }, [saved.mode, saved.url]);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(null), 4000);
    return () => clearTimeout(id);
  }, [armed]);

  const run = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };
  const join = () => {
    const code = normalizeCode(joinCode);
    setJoinError(!code);
    if (!code) return;
    if (c?.code === code) return toast(t("devsync.already_linked"));
    void look(code);
  };
  const confirmJoin = (replace: boolean) =>
    run("join", async () => {
      if (!preview) return;
      const ok = await s.join(preview.code, { replace });
      setPreview(null);
      setJoinError(!ok);
      if (ok) {
        setJoinCode("");
        toast(t("devsync.joined"));
      }
    });
  const paste = () =>
    void navigator.clipboard.readText().then(
      (text) => {
        setJoinCode(formatTyping(text));
        setJoinError(false);
      },
      () => {},
    );
  /** what the join field says under its label: how far the code is, or what is wrong with it */
  const problem = codeProblem(joinCode);
  const joinHint = (fallback: string) => {
    const bad = (text: string) => <span className="text-[var(--destructive)]">{text}</span>;
    if (!problem) return fallback;
    if (problem.problem === "chars") return bad(t("devsync.code_chars"));
    if (problem.problem === "long") return bad(t("devsync.code_long"));
    if (problem.problem === "typo") return bad(t("devsync.bad_code"));
    if (problem.problem === "short") {
      const more = plural("devsync.code_short", problem.missing ?? 0);
      return joinError ? bad(more) : more;
    }
    return joinError ? bad(t("devsync.bad_code")) : fallback;
  };
  const joinField = (label: string) => (
    <FieldRow
      label={label}
      sub={<span data-testid="sync-join-hint">{joinHint(t("devsync.join_sub"))}</span>}
      id="sync-join-code"
      tile={
        <Tile color="#007aff">
          <KeyRound size={16} strokeWidth={2} />
        </Tile>
      }
    >
      {/* DJ round 5: the prefix is fixed text, never a silent rewrite of what is typed */}
      <span className="flex-none font-mono text-[var(--label-2)]" aria-hidden data-testid="sync-join-prefix">
        {CODE_PREFIX}-
      </span>
      <input
        id="sync-join-code"
        className="field field-value min-w-[7ch] flex-1 font-mono"
        placeholder="xxxx-xxxx-…"
        value={joinFieldValue(joinCode)}
        aria-description={`${CODE_PREFIX}-`}
        onChange={(e) => {
          setJoinCode(fromJoinField(e.target.value));
          setJoinError(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && canJoin(joinCode)) join();
        }}
        aria-invalid={joinError || undefined}
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        data-testid="sync-join-input"
      />
      {!joinCode.trim() && canPaste ? (
        <button type="button" className="btn-plain -mr-2 min-h-11" onClick={paste} data-testid="sync-paste">
          {t("devsync.paste")}
        </button>
      ) : (
        <button
          type="button"
          className="btn-plain -mr-2 min-h-11"
          disabled={!canJoin(joinCode) || busy === "join"}
          onClick={join}
          data-testid="sync-join"
        >
          {t("devsync.join_button")}
        </button>
      )}
    </FieldRow>
  );

  const failing = !!c?.on && s.status !== "syncing" && !!s.error;
  const statusText = !c?.on
    ? t("devsync.status_off")
    : s.status === "syncing"
      ? t("devsync.status_syncing")
      : s.error
        ? s.error
        : s.lastSync
          ? t("devsync.status_ok", { time: when(s.lastSync) })
          : t("devsync.status_idle");
  /** after Remove a device or Change sync code: what happened, and the sheet to link by hand when someone must */
  const changed = (r: { code: string; manual: number } | null, done: string) => {
    if (!r) return toast(t("devsync.change_offline"));
    if (r.manual > 0) {
      toast(plural("devsync.needs_code", r.manual));
      setShowCode(true);
    } else toast(done);
  };
  /** a T-DJ site another device can open in its browser: this one, or the sync server the app uses */
  const webOrigin = APP ? (s.server ?? "") : typeof location !== "undefined" ? location.origin : "";

  const serverItems: Array<[ServerMode, string]> = [
    ["default", t("devsync.server_default")],
    ["custom", t("devsync.server_custom")],
    ["off", t("devsync.server_off")],
  ];
  const defaultServer = BUILD_SYNC_URL || (APP ? "" : t("devsync.server_here"));
  const serverMode: ServerMode = modeUI ?? (c ?? { server: s.pendingServer }).server.mode;

  const exportFile = (encrypted: boolean) =>
    run(encrypted ? "export-enc" : "export", async () => {
      const lib = storeSide.read();
      const day = new Date().toISOString().slice(0, 10);
      const body = encrypted && c ? await exportEncrypted(lib, c.code) : exportPlain(lib);
      await downloadBlob(
        `T-DJ-${day}${encrypted ? "-encrypted" : ""}.${LIBRARY_EXT}`,
        body,
        "application/json",
      );
    });
  const importFile = (f: File) =>
    run("import", async () => {
      const text = await f.text();
      const r = await readLibraryFile(text, normalizeCode(fileCode) ?? c?.code ?? null);
      if (!r.ok) {
        setFileNote(
          r.reason === "needs-code"
            ? t("devsync.import_needs_code")
            : r.reason === "wrong-code"
              ? t("devsync.import_wrong_code")
              : t("devsync.import_bad"),
        );
        return;
      }
      const { next, added } = mergeImport(storeSide.read(), r.file);
      storeSide.write(next);
      setFileNote(null);
      toast(t("devsync.import_done", { count: added }));
    });

  const devices = s.devices.map((d) => ({
    ...d,
    seenMs: Math.max(Date.parse(d.seen) || 0, s.serverSeen[d.id] ?? 0),
  }));

  return (
    <div data-testid="sync-settings" id="settings-sync">
      <Group header={t("devsync.header")} footer={t("devsync.footer")}>
        {!c ? (
          <>
            <Row
              tile={
                <Tile color="#34c759">
                  <RefreshCw size={16} strokeWidth={2} />
                </Tile>
              }
              label={t("devsync.start")}
              sub={t("devsync.start_sub")}
              chevron
              busy={busy === "create"}
              onClick={() => run("create", () => s.create().then(() => setShowCode(true)))}
              data-testid="sync-start"
            />
            {joinField(t("devsync.join"))}
          </>
        ) : (
          <>
            <SwitchRow
              label={t("devsync.on")}
              checked={c.on}
              onChange={(on) => void s.setOn(on)}
              tile={
                <Tile color="#34c759">
                  <RefreshCw size={16} strokeWidth={2} />
                </Tile>
              }
            />
            <Row
              label={t("devsync.status")}
              sub={
                <span data-testid="sync-status" data-status={s.status} aria-live="polite">
                  <span className={failing ? "text-[var(--destructive)]" : undefined}>{statusText}</span>
                  {c.on && s.pending > 0 && s.status !== "syncing" && (
                    <span className="block" data-testid="sync-pending">
                      {plural("devsync.pending", s.pending)}
                    </span>
                  )}
                </span>
              }
              busy={s.status === "syncing"}
            >
              {c.on && (
                <button
                  type="button"
                  className="btn-plain -mr-2 min-h-11"
                  onClick={() => void s.syncNow()}
                  disabled={s.status === "syncing"}
                  data-testid="sync-now"
                >
                  {t(failing && s.status !== "replaced" ? "devsync.retry" : "devsync.sync_now")}
                </button>
              )}
            </Row>
            {/* the code was changed elsewhere and this device was not carried over: the new code goes here */}
            {s.status === "replaced" && joinField(t("devsync.join_new"))}
            <Row
              tile={
                <Tile color="#5856d6">
                  <QrIcon size={16} strokeWidth={2} />
                </Tile>
              }
              label={t("devsync.show_code")}
              sub={t("devsync.show_code_sub")}
              chevron
              onClick={() => setShowCode(true)}
              data-testid="sync-show-code"
            />
          </>
        )}
      </Group>

      {c && devices.length > 0 && (
        <Group header={t("devsync.devices")} footer={t("devsync.devices_foot")} data-testid="sync-devices">
          {devices.map((d) => (
            <Row
              key={d.id}
              tile={<DeviceTile platform={d.platform} />}
              label={d.self ? `${d.name} · ${t("devsync.this_device")}` : d.name}
              sub={d.seenMs ? t("devsync.last_seen", { time: when(d.seenMs) }) : undefined}
              chevron
              onClick={() => setDeviceOpen(d.id)}
              data-testid={d.self ? "sync-device-self" : "sync-device"}
            />
          ))}
        </Group>
      )}

      {/*
        2026-12: which server carries the sync is a choice for a DJ who runs their own: folded, with the server in use
        as the row's summary
      */}
      <FoldGroup
        bare
        persist="sync-server"
        tip={t("settings.fold.sync_server_tip")}
        data-testid="settings-fold-sync-server"
        header={t("devsync.server")}
        summary={serverItems.find(([k]) => k === serverMode)?.[1]}
      >
        <Group
          header={t("devsync.server")}
          footer={
            <>
              {t("devsync.server_foot")}{" "}
              <a
                href={SELF_DEPLOY_GUIDE}
                target="_blank"
                rel="noreferrer"
                className="text-[var(--tint)] underline"
                data-testid="sync-server-guide"
              >
                {t("devsync.server_guide")}
              </a>
            </>
          }
        >
          <SegmentedRow
            label={t("devsync.server")}
            sub={serverMode === "default" ? defaultServer || t("devsync.server_none") : undefined}
            value={serverMode}
            items={serverItems}
            onChange={(m) => {
              // "Your own" waits for an address; the others apply at once
              setModeUI(m);
              if (m !== "custom") void s.setServer(m);
            }}
          />
          {serverMode === "custom" && (
            <FieldRow
              label={t("devsync.server_url")}
              id="sync-server-url"
              sub={
                urlError ? (
                  <span className="text-[var(--destructive)]">{t("devsync.server_url_bad")}</span>
                ) : undefined
              }
            >
              <input
                id="sync-server-url"
                className="field field-value min-w-0 flex-1 font-mono"
                placeholder="https://"
                value={url}
                inputMode="url"
                onChange={(e) => {
                  setUrl(e.target.value);
                  setUrlError(false);
                }}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              <button
                type="button"
                className="btn-plain -mr-2 min-h-11"
                onClick={() => void s.setServer("custom", url).then((ok) => setUrlError(!ok))}
              >
                {t("devsync.server_save")}
              </button>
            </FieldRow>
          )}
        </Group>
      </FoldGroup>

      {APP && c && (
        <Group>
          {s.icloud.available ? (
            <SwitchRow
              label={t("devsync.icloud")}
              sub={t("devsync.icloud_sub")}
              checked={c.icloud}
              onChange={(on) => void s.setICloud(on)}
              tile={
                <Tile color="#0a84ff">
                  <Cloud size={16} strokeWidth={2} />
                </Tile>
              }
            />
          ) : (
            <Row
              tile={
                <Tile color="#8e8e93">
                  <Cloud size={16} strokeWidth={2} />
                </Tile>
              }
              label={t("devsync.icloud")}
              sub={s.icloud.reason === "off" ? t("devsync.icloud_off") : t("devsync.icloud_unsupported")}
            />
          )}
          {/* 2026-12: a folder a sync service copies (the DMG has no iCloud; no server is needed) */}
          {s.folder.reason !== "unsupported" && (
            <Row
              tile={
                <Tile color={s.folder.available ? "#30b0c7" : "#8e8e93"}>
                  <FolderSync size={16} strokeWidth={2} />
                </Tile>
              }
              label={t("devsync.folder")}
              sub={
                <span data-testid="sync-folder">
                  {s.folder.available
                    ? t("devsync.folder_on", { name: s.folder.name ?? "" })
                    : s.folder.reason === "missing"
                      ? t("devsync.folder_missing", { name: s.folder.name ?? "" })
                      : t("devsync.folder_sub")}
                </span>
              }
            >
              <button
                type="button"
                className="btn-plain -mr-2 min-h-11"
                onClick={() => void s.chooseFolder()}
                data-testid="sync-folder-choose"
              >
                {t(s.folder.name ? "devsync.folder_change" : "devsync.folder_choose")}
              </button>
              {s.folder.name && (
                <button
                  type="button"
                  className="btn-plain -mr-2 min-h-11 text-[var(--destructive)]"
                  onClick={() => void s.clearFolder()}
                  data-testid="sync-folder-clear"
                >
                  {t("devsync.folder_clear")}
                </button>
              )}
            </Row>
          )}
        </Group>
      )}

      {c && (
        <Group footer={t("devsync.manage_foot")}>
          <ActionRow
            label={armed === "leave" ? t("devsync.leave_confirm") : t("devsync.leave")}
            destructive
            busy={busy === "leave"}
            onClick={() => {
              if (armed !== "leave") return setArmed("leave");
              setArmed(null);
              void run("leave", () => s.leave());
            }}
            id="sync-leave"
          />
          <ActionRow
            label={armed === "reset" ? t("devsync.reset_confirm") : t("devsync.reset")}
            destructive
            busy={busy === "reset"}
            onClick={() => {
              if (armed !== "reset") return setArmed("reset");
              setArmed(null);
              void run("reset", async () => changed(await s.reset(), t("devsync.reset_done")));
            }}
            id="sync-reset"
          />
        </Group>
      )}

      <Group header={t("devsync.file_header")} footer={fileNote ?? t("devsync.file_foot")}>
        {c && (
          <Row
            label={t("devsync.export_encrypted")}
            sub={t("devsync.export_encrypted_sub")}
            chevron
            busy={busy === "export-enc"}
            onClick={() => exportFile(true)}
            data-testid="sync-export-encrypted"
          />
        )}
        <Row
          label={t("devsync.export_plain")}
          sub={t("devsync.export_plain_sub")}
          chevron
          busy={busy === "export"}
          onClick={() => exportFile(false)}
          data-testid="sync-export-plain"
        />
        <Row
          label={t("devsync.import")}
          sub={t("devsync.import_sub")}
          chevron
          busy={busy === "import"}
          onClick={() => fileInput.current?.click()}
          data-testid="sync-import"
        />
        {fileNote && (
          <FieldRow label={t("devsync.file_code")} id="sync-file-code">
            <input
              id="sync-file-code"
              className="field field-value min-w-0 flex-1 font-mono"
              placeholder="tango-…"
              value={fileCode}
              onChange={(e) => setFileCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </FieldRow>
        )}
        <input
          ref={fileInput}
          type="file"
          accept={`.${LIBRARY_EXT},.json,application/json`}
          className="hidden"
          data-testid="sync-import-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) importFile(f);
          }}
        />
      </Group>

      {c && (
        <LinkDeviceSheet
          open={showCode}
          onClose={() => setShowCode(false)}
          code={c.code}
          webOrigin={webOrigin}
        />
      )}
      <JoinPreviewSheet
        preview={preview}
        localNights={localNights}
        switching={!!c && !!preview && c.code !== preview.code}
        busy={busy === "join"}
        onClose={() => setPreview(null)}
        onJoin={confirmJoin}
        onRetry={() => preview && void look(preview.code)}
      />
      <DeviceSheet
        device={devices.find((d) => d.id === deviceOpen) ?? null}
        seenMs={devices.find((d) => d.id === deviceOpen)?.seenMs ?? 0}
        busy={busy === "device"}
        onClose={() => setDeviceOpen(null)}
        onRename={(name) => void run("device", () => s.renameDevice(name))}
        onRemove={(id) =>
          void run("device", async () => {
            const r = await s.removeDevice(id);
            setDeviceOpen(null);
            changed(r, t("devsync.device_removed"));
          })
        }
      />
    </div>
  );
}
