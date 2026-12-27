"use client";
import { del, get, set } from "idb-keyval";
import { create } from "zustand";
import { invoke, nativeInfo } from "@/lib/app/native";
import { APP } from "@/lib/app/target";
import { type MsgKey, t } from "@/lib/i18n";
import { newCode, normalizeCode } from "./code";
import { b64url, deriveKeys, type SyncKeys } from "./crypto";
import { type Persist, type Report, type SpaceDevice, SyncEngine, type Transport } from "./engine";
import { type DeviceKey, isDevicePub, newDeviceKey, openHandover, sealHandover } from "./handover";
import { onLocalChange, storeSide, storesReady } from "./local";
import { peekSpace, type SpacePeek } from "./peek";
import {
  chooseSyncFolder,
  clearSyncFolder,
  folderDrop,
  folderTransport,
  type ICloudStatus,
  icloudDrop,
  icloudStatus,
  icloudTransport,
  type SyncFolderStatus,
  SyncHttpError,
  serverTransport,
  syncFolderStatus,
} from "./transports";

/**
 * Sync on this device (Settings → Sync, docs/SYNC.md): the code, which transports it uses, the loop that runs a
 * round after every change and every half minute while the page is visible, and what Settings shows.
 *
 * The code is kept in this browser's (or app's) local storage and nowhere else: not on the server, not in iCloud.
 */
export type ServerMode = "default" | "custom" | "off";
export interface SyncConfig {
  code: string;
  on: boolean;
  server: { mode: ServerMode; url: string };
  /** the Apple apps: also mirror into iCloud Documents (on unless turned off) */
  icloud: boolean;
}
export type SyncStatus = "off" | "idle" | "syncing" | "ok" | "error" | "replaced";

const CONFIG_KEY = "tdj-sync-v1";
const DEVICE_KEY = "tdj-sync-device-v1";
const DEVICE_NAME_KEY = "tdj-sync-device-name-v1";
export const DEVICE_NAME_MAX = 40;
const ROUND_MS = 30_000;

/** the build's default sync server (NEXT_PUBLIC_TDJ_SYNC_URL; empty by default, never committed) */
export const BUILD_SYNC_URL = (process.env.NEXT_PUBLIC_TDJ_SYNC_URL ?? "").replace(/\/$/, "");

function readConfig(): SyncConfig | null {
  try {
    const c = JSON.parse(localStorage.getItem(CONFIG_KEY) ?? "null") as SyncConfig | null;
    if (c && typeof c.code === "string" && normalizeCode(c.code))
      return {
        code: normalizeCode(c.code)!,
        on: c.on !== false,
        server: { mode: c.server?.mode ?? "default", url: c.server?.url ?? "" },
        icloud: c.icloud !== false,
      };
  } catch {}
  return null;
}
function writeConfig(c: SyncConfig | null) {
  try {
    if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
    else localStorage.removeItem(CONFIG_KEY);
  } catch {}
}
/** this device's opaque tag (kept across Leave and Join: it names no one) */
export function deviceId(): string {
  try {
    const cur = localStorage.getItem(DEVICE_KEY);
    if (cur && /^[A-Za-z0-9_-]{8,32}$/.test(cur)) return cur;
    const id = b64url(globalThis.crypto.getRandomValues(new Uint8Array(12)));
    localStorage.setItem(DEVICE_KEY, id);
    return id;
  } catch {
    return "nostorage";
  }
}

/** "iPhone", "iPad", "Mac", "Web (Chrome)": what other devices list this one as */
export function deviceLabel(ua = typeof navigator !== "undefined" ? navigator.userAgent : ""): {
  name: string;
  platform: string;
} {
  const touchMac = typeof navigator !== "undefined" && navigator.maxTouchPoints > 1 && /Macintosh/.test(ua);
  const kind = /iPhone/.test(ua)
    ? "iphone"
    : /iPad/.test(ua) || touchMac
      ? "ipad"
      : /Macintosh/.test(ua)
        ? "mac"
        : /Android/.test(ua)
          ? "android"
          : /Windows/.test(ua)
            ? "windows"
            : "other";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Firefox\//.test(ua)
      ? "Firefox"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  const name = t(`devsync.device_${kind}` as MsgKey);
  const own = deviceName();
  return {
    name: own || (APP ? name : browser ? `${name} · ${browser}` : name),
    platform: APP ? `app-${kind}` : `web-${kind}`,
  };
}

/** the name the DJ gave this device (Settings → Sync → Devices), "" for the automatic one */
export function deviceName(): string {
  try {
    return (localStorage.getItem(DEVICE_NAME_KEY) ?? "").trim().slice(0, DEVICE_NAME_MAX);
  } catch {
    return "";
  }
}

const persist: Persist = {
  get: (k) => get(`tdj-sync-v1:${k}`),
  set: (k, v) => set(`tdj-sync-v1:${k}`, v),
  del: (k) => del(`tdj-sync-v1:${k}`),
};

/** where the server transport goes: "" = this site (the web app), an origin, or null = none */
export async function serverBase(c: Pick<SyncConfig, "server">): Promise<string | null> {
  if (c.server.mode === "off") return null;
  if (c.server.mode === "custom") return c.server.url ? c.server.url.replace(/\/$/, "") : null;
  if (BUILD_SYNC_URL) return BUILD_SYNC_URL;
  if (!APP) return "";
  // the apps: the TDJ server the DJ linked (Settings → Connections), else none (iCloud and files only)
  const linked = (await nativeInfo().catch(() => ({ linkedServer: null }))).linkedServer;
  return linked ? linked.replace(/\/$/, "") : null;
}

/** a custom server address as typed: an https origin (http only for this computer) */
export function cleanServerUrl(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
    if (u.protocol !== "https:" && !(local && u.protocol === "http:")) return null;
    return u.origin;
  } catch {
    return null;
  }
}

interface SyncState {
  ready: boolean;
  config: SyncConfig | null;
  status: SyncStatus;
  lastSync: string | null;
  error: string | null;
  devices: SpaceDevice[];
  /** server-side last-seen times by device id (ms) */
  serverSeen: Record<string, number>;
  icloud: ICloudStatus;
  /** the Mac app: a folder the DJ picked that a sync service copies (iCloud Drive, Dropbox, Syncthing…) */
  folder: SyncFolderStatus;
  /** picks the sync folder (the native picker); false when cancelled or refused */
  chooseFolder: () => Promise<boolean>;
  /** stops syncing through the folder (its files stay) */
  clearFolder: () => Promise<void>;
  /** the server chosen before sync is turned on (used by create / join) */
  pendingServer: SyncConfig["server"];
  /** the server this device syncs with ("" = this site), null = none */
  server: string | null;
  init: () => Promise<void>;
  /** turn sync on with a new code (this device's library becomes the space) */
  create: () => Promise<string>;
  /** records waiting to be sent (counted when a round could not reach a place it syncs with) */
  pending: number;
  /** how many times this device followed a code changed on another device (Settings says so once) */
  followed: number;
  /**
   * A look at the library a code opens, before joining it: its nights, how many this device already has, its
   * devices. Reads only. Null when the code is not valid.
   */
  peek: (code: string) => Promise<SpacePeek | null>;
  /**
   * join another device's space; false when the code is not valid. `replace`: this device's own nights are not
   * added to the library (they are removed from this device); the default keeps both.
   */
  join: (code: string, o?: { replace?: boolean }) => Promise<boolean>;
  /** the name other devices list this one as ("" for the automatic one) */
  renameDevice: (name: string) => Promise<void>;
  /**
   * Shut a device out: a new code that the other devices follow by themselves (handover.ts) and the removed one
   * never gets. Returns the new code and how many of the devices that stay must be linked by hand (older versions);
   * null when the sync server cannot be reached now (nothing is changed).
   */
  removeDevice: (id: string) => Promise<{ code: string; manual: number } | null>;
  setOn: (on: boolean) => Promise<void>;
  setServer: (mode: ServerMode, url?: string) => Promise<boolean>;
  setICloud: (on: boolean) => Promise<void>;
  syncNow: () => Promise<Report | null>;
  /** stop syncing on this device; the space and the other devices keep going */
  leave: () => Promise<void>;
  /**
   * a new code: the library moves to a new space, the old one is deleted, and this device's other devices follow
   * by themselves. `manual`: how many of them cannot (older versions) and must be linked again
   */
  reset: () => Promise<{ code: string; manual: number } | null>;
}

/**
 * Moves this device's library to a new code (Reset sync code, Remove a device, and following another device's
 * change). The new space starts from everything the old log held, tombstones and all.
 */
async function moveTo(c: SyncConfig, code: string, o: { without?: string[] } = {}) {
  const old = engine ?? (await engineFor(c));
  await old.load();
  const records = old.records();
  const config: SyncConfig = { ...c, code };
  engine = null;
  engineKeys = null;
  const fresh = await engineFor(config);
  fresh.absorb(records);
  for (const id of o.without ?? []) fresh.removeDevice(id);
  writeConfig(config);
  useSync.setState({ config, status: "idle", error: null, pending: 0 });
  return { old, config };
}

async function rotate(without: string[]): Promise<{ code: string; manual: number } | null> {
  const c = useSync.getState().config;
  if (!c) return null;
  const before = engine ?? (await engineFor(c));
  await before.load();
  // one last round, so the new space starts from everything the old one held. A code is only changed while the
  // old space can be reached: otherwise the other devices would be left on a code nobody retires
  const last = c.on ? await before.sync().catch(() => null) : null;
  if (!last?.transports.some((x) => x.ok)) return null;
  const oldKeys = engineKeys!;
  const oldBase = await serverBase(c);
  const stay = before.devices().filter((d) => !d.self && !without.includes(d.id));
  const code = newCode();
  const { old } = await moveTo(c, code, { without });
  const r = await useSync.getState().syncNow();
  let manual = stay.length;
  if (r?.transports.some((x) => x.ok)) {
    // the new code for each device that stays, sealed to that device alone; the removed device gets none
    const handover: Record<string, string> = {};
    if (oldBase !== null)
      for (const d of stay) {
        if (!isDevicePub(d.pk)) continue;
        try {
          handover[d.id] = await sealHandover(oldKeys, d.pk, d.id, code);
        } catch {}
      }
    // the old space: deleted on the server (devices still on it are told the code was replaced), out of iCloud
    if (oldBase !== null) {
      const sent = await fetch(`${oldBase}/api/sync`, {
        method: "DELETE",
        headers: {
          "x-tdj-sync-id": oldKeys.id,
          "x-tdj-device": deviceId(),
          "content-type": "application/json",
        },
        body: JSON.stringify({ handover }),
      }).then(
        (x) => x.ok,
        () => false,
      );
      if (sent) manual -= Object.keys(handover).length;
    }
    if (APP) await icloudDrop(oldKeys.id, invoke);
    if (APP) await folderDrop(oldKeys.id, invoke);
    await old.forget();
  }
  return { code, manual };
}

let engine: SyncEngine | null = null;
let engineKeys: SyncKeys | null = null;

/**
 * This device's key pair (handover.ts), made once and kept in this browser's (or app's) IndexedDB. The private key is
 * a non-extractable WebCrypto key: it can be used here and cannot be read, exported or synced.
 */
let deviceKey: Promise<DeviceKey | null> | null = null;
function myDeviceKey(): Promise<DeviceKey | null> {
  deviceKey ??= (async () => {
    try {
      const saved = await persist.get<DeviceKey>("device-key");
      if (saved?.privateKey && isDevicePub(saved.pub)) return saved;
      const made = await newDeviceKey();
      await persist.set("device-key", made);
      return made;
    } catch {
      // storage that cannot keep a key (a private window): this device is linked by hand after a code change
      return null;
    }
  })();
  return deviceKey;
}

async function transportsFor(
  c: SyncConfig,
  keys: SyncKeys,
): Promise<{ list: Transport[]; server: string | null; icloud: ICloudStatus; folder: SyncFolderStatus }> {
  const list: Transport[] = [];
  const server = await serverBase(c);
  if (server !== null) list.push(serverTransport({ base: server, id: keys.id, device: deviceId() }));
  let ic: ICloudStatus = { available: false, reason: "unsupported" };
  let fo: SyncFolderStatus = { available: false, reason: "unsupported" };
  if (APP) {
    ic = await icloudStatus(invoke);
    if (ic.available && c.icloud) list.push(await icloudTransport(keys.id, invoke));
    fo = await syncFolderStatus(invoke);
    if (fo.available) list.push(await folderTransport(keys.id, invoke));
  }
  return { list, server, icloud: ic, folder: fo };
}

async function engineFor(c: SyncConfig): Promise<SyncEngine> {
  const keys = engineKeys && engine ? engineKeys : await deriveKeys(c.code);
  const { list, server, icloud, folder } = await transportsFor(c, keys);
  useSync.setState({ server, icloud, folder });
  if (engine && engineKeys?.id === keys.id) {
    engine.setTransports(list);
    return engine;
  }
  engineKeys = keys;
  const pk = (await myDeviceKey())?.pub;
  engine = new SyncEngine(
    keys,
    { id: deviceId(), ...deviceLabel(), ...(pk ? { pk } : {}) },
    storeSide,
    list,
    persist,
  );
  return engine;
}

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;
const errorText = (r: Report): { text: string | null; replaced: boolean } => {
  const bad = r.transports.filter((x) => !x.ok);
  if (!bad.length) return { text: null, replaced: false };
  const replaced = bad.some((x) => x.status === 410 || /replaced|410/.test(x.error ?? ""));
  if (replaced) return { text: t("devsync.replaced"), replaced };
  if (bad.length < r.transports.length) return { text: null, replaced: false };
  if (isOffline()) return { text: t("devsync.error_offline"), replaced: false };
  if (bad.some((x) => x.status === 429)) return { text: t("devsync.error_busy"), replaced: false };
  if (bad.some((x) => x.status === 413)) return { text: t("devsync.error_full"), replaced: false };
  if (bad.some((x) => x.status === 503)) return { text: t("devsync.error_unavailable"), replaced: false };
  return { text: t("devsync.error_unreachable"), replaced: false };
};

/** how many code changes one round follows (each is one hop to the next space) */
const MAX_FOLLOW = 3;

export const useSync = create<SyncState>()((setState, getState) => ({
  ready: false,
  config: null,
  status: "off",
  lastSync: null,
  error: null,
  devices: [],
  serverSeen: {},
  pending: 0,
  followed: 0,
  icloud: { available: false, reason: "unsupported" },
  folder: { available: false, reason: "unsupported" },
  chooseFolder: async () => {
    if (!APP) return false;
    const r = await chooseSyncFolder(invoke).catch(() => null);
    if (!r) return false;
    engine = null;
    setState({ folder: r });
    if (getState().config?.on) await getState().syncNow();
    return r.available;
  },
  clearFolder: async () => {
    if (!APP) return;
    await clearSyncFolder(invoke).catch(() => {});
    engine = null;
    setState({ folder: await syncFolderStatus(invoke) });
  },
  server: null,
  pendingServer: { mode: "default", url: "" },
  init: async () => {
    if (getState().ready) return;
    const config = readConfig();
    setState({ ready: true, config, status: config?.on ? "idle" : "off" });
    if (!config) {
      if (APP) setState({ icloud: await icloudStatus(invoke), folder: await syncFolderStatus(invoke) });
      setState({ server: await serverBase({ server: { mode: "default", url: "" } }) });
      return;
    }
    const e = await engineFor(config);
    await e.load();
    setState({ devices: e.devices() });
  },
  create: async () => {
    const code = newCode();
    const config: SyncConfig = {
      code,
      on: true,
      server: getState().config?.server ?? getState().pendingServer,
      icloud: true,
    };
    writeConfig(config);
    engine = null;
    setState({ config, status: "idle", error: null });
    await getState().syncNow();
    return code;
  },
  peek: async (raw) => {
    const code = normalizeCode(raw);
    if (!code) return null;
    const cur = getState().config;
    const keys = await deriveKeys(code);
    const base = await serverBase({ server: cur?.server ?? getState().pendingServer });
    const list: Transport[] = [];
    // (no device tag: a look does not put this device in the server's list)
    if (base !== null) list.push(serverTransport({ base, id: keys.id, device: "" }));
    if (APP && (cur?.icloud ?? true) && (await icloudStatus(invoke)).available)
      list.push(await icloudTransport(keys.id, invoke));
    if (APP && (await syncFolderStatus(invoke)).available) list.push(await folderTransport(keys.id, invoke));
    if (!list.length)
      return { reachable: false, replaced: false, records: 0, nights: 0, shared: 0, devices: [] };
    return peekSpace(
      keys,
      list,
      storeSide.read().history.map((h) => h.id),
    );
  },
  join: async (raw, o = {}) => {
    const code = normalizeCode(raw);
    if (!code) return false;
    const cur = getState().config;
    if (cur && cur.code !== code && engine) {
      if (cur.on) await engine.retire().catch(() => {});
      await engine.forget();
    }
    // "Replace": this device's nights are not added to the library. They leave this device only (the space this
    // device was in, if any, was left above, so nothing is deleted anywhere else)
    if (o.replace && cur?.code !== code && storesReady()) storeSide.write({ history: [] });
    const config: SyncConfig = {
      code,
      on: true,
      server: cur?.server ?? getState().pendingServer,
      icloud: cur?.icloud ?? true,
    };
    writeConfig(config);
    engine = null;
    setState({ config, status: "idle", error: null, pending: 0 });
    await getState().syncNow();
    return true;
  },
  renameDevice: async (name) => {
    try {
      const clean = name.trim().slice(0, DEVICE_NAME_MAX);
      if (clean) localStorage.setItem(DEVICE_NAME_KEY, clean);
      else localStorage.removeItem(DEVICE_NAME_KEY);
    } catch {}
    engine?.setDevice({ id: deviceId(), ...deviceLabel() });
    await getState().syncNow();
    if (engine) setState({ devices: engine.devices() });
  },
  removeDevice: async (id) => (id === deviceId() ? null : rotate([id])),
  setOn: async (on) => {
    const c = getState().config;
    if (!c) return;
    const config = { ...c, on };
    writeConfig(config);
    setState({ config, status: on ? "idle" : "off" });
    if (on) await getState().syncNow();
  },
  setServer: async (mode, url = "") => {
    const c = getState().config;
    let clean = "";
    if (mode === "custom") {
      const u = cleanServerUrl(url);
      if (!u) return false;
      clean = u;
    }
    const server = { mode, url: clean };
    if (c) {
      const config = { ...c, server };
      writeConfig(config);
      setState({ config });
      await getState().syncNow();
    } else setState({ pendingServer: server, server: await serverBase({ server }) });
    return true;
  },
  setICloud: async (on) => {
    const c = getState().config;
    if (!c) return;
    const config = { ...c, icloud: on };
    writeConfig(config);
    setState({ config });
    await getState().syncNow();
  },
  syncNow: async () => {
    const c = getState().config;
    if (!c?.on || !storesReady()) return null;
    setState({ status: "syncing" });
    try {
      let e = await engineFor(c);
      if (
        getState().server === null &&
        !(getState().icloud.available && c.icloud) &&
        !getState().folder.available
      ) {
        // nothing to sync with, but the log keeps this device's changes for when there is
        e.capture();
        await e.save();
        setState({ status: "error", error: t("devsync.error_no_transport"), devices: e.devices() });
        return null;
      }
      let r = await e.sync();
      // the code was changed on another device, which left the new one for this device: follow it
      for (let hop = 0; hop < MAX_FOLLOW; hop++) {
        const envelope = r.transports.find((x) => x.status === 410 && x.handover)?.handover;
        const cur = getState().config;
        const mine = await myDeviceKey();
        const oldKeys = engineKeys;
        if (!envelope || !cur || !mine || !oldKeys) break;
        const next = await openHandover(oldKeys, mine, deviceId(), envelope);
        if (!next || next === cur.code) break;
        const { old } = await moveTo(cur, next);
        e = await engineFor(getState().config!);
        r = await e.sync();
        if (r.transports.some((x) => x.ok)) {
          if (APP) await icloudDrop(oldKeys.id, invoke);
          if (APP) await folderDrop(oldKeys.id, invoke);
          await old.forget();
          setState({ followed: getState().followed + 1 });
        }
      }
      const err = errorText(r);
      const seen = r.transports.find((x) => x.devices)?.devices ?? getState().serverSeen;
      const allOk = r.transports.every((x) => x.ok);
      setState({
        status: err.replaced ? "replaced" : err.text ? "error" : "ok",
        error: err.text,
        lastSync: r.transports.some((x) => x.ok) ? r.at : getState().lastSync,
        devices: e.devices(),
        serverSeen: seen,
        pending: allOk ? 0 : await e.pending().catch(() => 0),
      });
      return r;
    } catch {
      // (never the error's text: it is shown in Settings, and nothing about a space belongs in a message)
      setState({ status: "error", error: t("devsync.error_unreachable") });
      return null;
    }
  },
  leave: async () => {
    // this device comes off the other devices' list (when it can say so), then forgets the space
    if (engine && getState().config?.on) await engine.retire().catch(() => {});
    if (engine) await engine.forget();
    engine = null;
    engineKeys = null;
    writeConfig(null);
    setState({
      config: null,
      status: "off",
      devices: [],
      serverSeen: {},
      lastSync: null,
      error: null,
      pending: 0,
    });
  },
  reset: () => rotate([]),
}));

/* ---------- the loop ---------- */

let started = false;
/** Starts syncing on this page (components/Boot.tsx): after the stores load, on every change, every half minute. */
export function startSync() {
  if (started || typeof window === "undefined") return;
  started = true;
  // a code in the address (#sync=… from a QR code or a link) opens Settings → Sync with it; it never reaches a server
  void useSync
    .getState()
    .init()
    .then(() => loop());
}

function loop() {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let failures = 0;
  const schedule = (ms: number) => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, ms);
  };
  const run = async () => {
    const s = useSync.getState();
    if (!s.config?.on) return schedule(ROUND_MS);
    if (!storesReady() || document.visibilityState === "hidden") return schedule(ROUND_MS);
    const r = await s.syncNow();
    failures = r?.transports.every((x) => x.ok) ? 0 : Math.min(failures + 1, 6);
    // (a replaced code keeps asking, slowly: the device that changed it may still leave the new one for this device)
    schedule(ROUND_MS * 2 ** failures);
  };
  onLocalChange(() => {
    if (useSync.getState().config?.on) schedule(2500);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") schedule(500);
  });
  window.addEventListener("online", () => schedule(500));
  // the stores load their data once (Boot): the first round waits for it
  schedule(1500);
}

export { SyncHttpError };
