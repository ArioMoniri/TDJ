import { sha256 } from "./crypto";
import type { Item, PullResult, Transport } from "./engine";

/**
 * Where a sync space's encrypted records travel (docs/SYNC.md):
 * - the sync server: this site's `/api/sync`, the build's default (NEXT_PUBLIC_TDJ_SYNC_URL) or the DJ's own;
 * - iCloud Documents (the Mac, iPhone and iPad apps, when iCloud is on): one file per record in the app's ubiquity
 *   container, through the native commands `icloud_*` (apps/desktop/src-tauri/src/icloud.rs). Apple devices keep
 *   syncing with no server reachable; iCloud only ever holds the same ciphertext.
 */

export class SyncHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** with a 410: the new code, sealed for this device (handover.ts) */
    readonly handover?: string,
  ) {
    super(message);
  }
}

/** the server transport: GET/PUT `/api/sync` with the space id and this device's tag in headers */
export function serverTransport(o: {
  base: string;
  id: string;
  device: string;
  fetch?: typeof fetch;
}): Transport {
  const url = `${o.base.replace(/\/$/, "")}/api/sync`;
  const f = o.fetch ?? ((...a: Parameters<typeof fetch>) => globalThis.fetch(...a));
  const headers = { "x-tdj-sync-id": o.id, "x-tdj-device": o.device };
  const fail = async (r: Response) => {
    const j = (await r.json().catch(() => null)) as { error?: string; handover?: unknown } | null;
    return new SyncHttpError(
      r.status,
      j?.error || `HTTP ${r.status}`,
      typeof j?.handover === "string" ? j.handover : undefined,
    );
  };
  return {
    name: `server:${o.base || "here"}`,
    async pull(cursor): Promise<PullResult> {
      const r = await f(`${url}?since=${encodeURIComponent(cursor ?? "0")}`, { headers, cache: "no-store" });
      if (!r.ok) throw await fail(r);
      const j = (await r.json()) as {
        version: number;
        more?: boolean;
        records: Item[];
        devices?: Record<string, number>;
      };
      // a page that is not the last: the cursor moves on and the engine asks again
      const next = String(j.version ?? 0);
      return {
        items: j.records ?? [],
        cursor: next,
        more: !!j.more,
        devices: j.devices,
      };
    },
    async push(items) {
      const r = await f(url, {
        method: "PUT",
        headers: { ...headers, "content-type": "application/json" },
        body: JSON.stringify({ records: items }),
      });
      if (!r.ok) throw await fail(r);
    },
  };
}

/** what the native side lists of a space's iCloud folder */
export interface ICloudFile {
  name: string;
  /** ms */
  modified: number;
  size: number;
}
export type Invoke = <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;

export interface ICloudStatus {
  available: boolean;
  /** "off" (iCloud signed out or iCloud Drive off), "unsupported" (not an Apple build with iCloud), "error" */
  reason?: string;
}

export async function icloudStatus(invoke: Invoke): Promise<ICloudStatus> {
  try {
    return (await invoke<ICloudStatus>("icloud_status")) ?? { available: false, reason: "unsupported" };
  } catch {
    return { available: false, reason: "unsupported" };
  }
}

const REC = /^([A-Za-z0-9_-]{22})\.tdjsync$/;

/**
 * The iCloud transport. The space's folder is named after a hash of its id (never the id or the code); the cursor
 * is the list of files with their modification times last read, so a pull reads only the files that changed.
 */
export function icloudTransport(id: string, invoke: Invoke): Promise<Transport> {
  return filesTransport(id, invoke, "icloud");
}

/**
 * 2026-12 — the sync-folder transport: the same records, in the same layout, in a folder the DJ picked (iCloud
 * Drive, Dropbox, Syncthing…), through the native commands `syncfolder_*` (src-tauri/src/syncfolder.rs). For the
 * DMG, which has no iCloud container, and for anyone who syncs with no server.
 */
export function folderTransport(id: string, invoke: Invoke): Promise<Transport> {
  return filesTransport(id, invoke, "syncfolder");
}

export interface SyncFolderStatus {
  available: boolean;
  /** the folder's own name */
  name?: string;
  /** "none", "missing", "unsupported" */
  reason?: string;
}
export async function syncFolderStatus(invoke: Invoke): Promise<SyncFolderStatus> {
  try {
    return (
      (await invoke<SyncFolderStatus>("syncfolder_status")) ?? { available: false, reason: "unsupported" }
    );
  } catch {
    return { available: false, reason: "unsupported" };
  }
}
/** Opens the folder picker; null when the DJ cancels. */
export async function chooseSyncFolder(invoke: Invoke): Promise<SyncFolderStatus | null> {
  return (await invoke<SyncFolderStatus | null>("syncfolder_choose")) ?? null;
}
export async function clearSyncFolder(invoke: Invoke): Promise<void> {
  await invoke("syncfolder_clear");
}

/** the space's folder name for a transport: a hash of the space id, never the id or the code */
export async function spaceFolder(id: string, kind: "icloud" | "syncfolder"): Promise<string> {
  return (await sha256(`tdj-${kind === "icloud" ? "icloud" : "folder"}:${id}`)).slice(0, 32);
}

async function filesTransport(id: string, invoke: Invoke, kind: "icloud" | "syncfolder"): Promise<Transport> {
  const space = await spaceFolder(id, kind);
  return {
    name: kind,
    async pull(cursor) {
      const known = (() => {
        try {
          return cursor ? (JSON.parse(cursor) as Record<string, number>) : {};
        } catch {
          return {};
        }
      })();
      const files = await invoke<ICloudFile[]>(`${kind}_list`, { space });
      const now: Record<string, number> = {};
      const items: Item[] = [];
      for (const f of files ?? []) {
        const m = REC.exec(f.name);
        if (!m) continue;
        now[f.name] = f.modified;
        if (known[f.name] === f.modified) continue;
        const blob = await invoke<string | null>(`${kind}_read`, { space, name: f.name }).catch(() => null);
        // a file iCloud is still downloading is read on a later round (its time is not recorded yet)
        if (typeof blob !== "string" || !blob) {
          delete now[f.name];
          continue;
        }
        items.push({ rid: m[1]!, blob });
      }
      const next = JSON.stringify(now);
      // one pass reads everything that changed: the engine stops when the cursor stays the same
      return { items, cursor: items.length ? next : (cursor ?? next), more: false };
    },
    async push(items) {
      for (const it of items)
        await invoke(`${kind}_write`, { space, name: `${it.rid}.tdjsync`, data: it.blob });
    },
  };
}

/** Removes this space's iCloud folder (Reset sync code). */
export async function icloudDrop(id: string, invoke: Invoke): Promise<void> {
  await invoke("icloud_remove", { space: await spaceFolder(id, "icloud") }).catch(() => {});
}

/** Removes this space's records from the sync folder (Reset sync code). */
export async function folderDrop(id: string, invoke: Invoke): Promise<void> {
  await invoke("syncfolder_remove", { space: await spaceFolder(id, "syncfolder") }).catch(() => {});
}
