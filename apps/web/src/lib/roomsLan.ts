import { useSyncExternalStore } from "react";
import { handleLocalRoom, type LocalRole } from "./roomsLocal";

/**
 * 2026-12, the DJ's room on this network (src-tauri/src/lan_room.rs): starts the app's local server for the room,
 * then answers each guest request it passes on (already checked: the room key, the role, the network, the rate)
 * with the local room (lib/roomsLocal.ts). Nothing here is awaited by playback: if the server cannot start or
 * stops, the night plays on and only the guests see the room offline.
 */
export interface LanInfo {
  code: string;
  address: string;
  /** QR code for a TV or a dancer's phone: watch the Floor screen, heart a song */
  floorUrl: string;
  /** QR code for a helper DJ: edit the night with you */
  editorUrl: string;
  bonjour: boolean;
}
interface Job {
  id: number;
  method: string;
  path: string;
  query: string;
  body: string;
  role: "floor" | "editor";
}
type Invoke = <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
type Catalog = Parameters<typeof handleLocalRoom>[1];

let running: { code: string; info: LanInfo; gen: number } | null = null;
let gen = 0;
const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

/** whether this page runs inside the app (the native bridge is there) */
export const lanAvailable = () =>
  typeof window !== "undefined" && !!(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;

/** answers one guest request (exported for tests) */
export function answerJob(job: Job, catalog?: Catalog) {
  const role: LocalRole = job.role === "editor" ? "editor" : "floor";
  try {
    return handleLocalRoom({ ...job, role }, catalog);
  } catch (e) {
    return { status: 500, body: { error: (e as Error).message || "Something went wrong." } };
  }
}

async function pump(invoke: Invoke, mine: number, catalog?: Catalog) {
  let fails = 0;
  while (running?.gen === mine) {
    try {
      const job = await invoke<Job | null>("room_lan_next", { waitMs: 20_000 });
      fails = 0;
      if (!job) continue;
      const r = answerJob(job, catalog);
      void invoke("room_lan_answer", { id: job.id, status: r.status, body: JSON.stringify(r.body) }).catch(
        () => {},
      );
    } catch {
      // the server is gone (closed, or the app is quitting): back off, never spin
      if (++fails > 5) break;
      await new Promise((ok) => setTimeout(ok, 1000 * fails));
    }
  }
}

/** Opens the room on this network; null when the app cannot (no Wi-Fi, no permission, the web). */
export async function startLanRoom(
  code: string,
  name: string,
  o: { invoke?: Invoke; catalog?: Catalog } = {},
): Promise<LanInfo | null> {
  const invoke = o.invoke ?? (await nativeInvoke());
  if (!invoke) return null;
  if (running?.code === code) return running.info;
  try {
    const info = await invoke<LanInfo>("room_lan_start", { code, name });
    running = { code, info, gen: ++gen };
    changed();
    void pump(invoke, running.gen, o.catalog);
    return info;
  } catch {
    running = null;
    return null;
  }
}

export async function stopLanRoom(o: { invoke?: Invoke } = {}): Promise<void> {
  running = null;
  gen++;
  changed();
  const invoke = o.invoke ?? (await nativeInvoke());
  await invoke?.("room_lan_stop").catch(() => {});
}

export const lanRoomInfo = (): LanInfo | null => running?.info ?? null;

/** the open room's QR links when `code` is the room this device shares (null: none, or not in the app) */
export function useLanRoom(code: string | null): LanInfo | null {
  const info = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    lanRoomInfo,
    () => null,
  );
  return code && info?.code === code ? info : null;
}

async function nativeInvoke(): Promise<Invoke | null> {
  if (!lanAvailable()) return null;
  const m = await import("./app/native");
  return m.invoke as Invoke;
}
