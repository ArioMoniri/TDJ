"use client";
import {
  cleanRoomUser,
  diffNight,
  exportNight,
  isUnchanged,
  type MissingItem,
  type NightFile,
  normalizeRoomCode,
  RoomClient,
  RoomError,
  type RoomLogEntry,
  type RoomOp,
  type RoomView,
  sameJson,
} from "@tdj/core";
import { create } from "zustand";
import { t } from "@/lib/i18n";
import { pollEvery } from "@/lib/power";
import { makeSnapshot } from "./history";
import { lanAvailable, startLanRoom, stopLanRoom } from "./roomsLan";
import { useStore } from "./store";
import { toast } from "./toast";
import type { Playlist } from "./types";

/**
 * The DJ's side of a room: who they are (a username, kept in this browser), the room they are in, the rooms they
 * were in before, and the sync loop. The loop diffs the night in the composer against the last synced one and
 * sends the edits as ops; otherwise it polls the room and brings other DJs' edits into the composer. Every page
 * edits the same night (Compose, the Booth, the Rooms page), so a room needs nothing from them.
 */
export interface RoomRef {
  code: string;
  /** "" = this site */
  server: string;
  name: string;
  lastSeen: string;
  /**
   * 2026-11: this DJ made the room (they may close it for everyone). 2026-12: in a keyed room this is "this device
   * holds the owner key" (the server says so), no longer "the name matches".
   */
  owner?: boolean;
  /**
   * 2026-12: this device's key of the room (lib/server/rooms.ts): minted by the room's server when the room was
   * made here (the owner's) or first joined (a member's), sent with edits, the close and the booth's playing song.
   * Kept only here, in this browser's `tdj-rooms-v1`, and sent only to the room's own server; a Floor screen or a
   * dancer's phone never reads it. Absent: a room from before keys, or a server that has none.
   */
  token?: string;
}
/** 2026-11: a room nobody uses expires on its own this long after its last use (lib/server/rooms.ts) */
export const ROOM_IDLE_DAYS = 30;
/** whole days until a room seen at `lastSeen` expires unless used (0: today) */
export const expiresInDays = (lastSeen: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(lastSeen) + ROOM_IDLE_DAYS * 864e5 - now) / 864e5));
interface Saved {
  user: string;
  active: { code: string; server: string } | null;
  rooms: RoomRef[];
}
const KEY = "tdj-rooms-v1";
const load = (): Saved => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Saved | null;
    if (s && typeof s === "object")
      return { user: s.user ?? "", active: s.active ?? null, rooms: s.rooms ?? [] };
  } catch {}
  return { user: "", active: null, rooms: [] };
};
const save = (s: Saved) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
};

export type RoomStatus = "idle" | "connecting" | "live" | "offline";
export interface RoomInfo {
  code: string;
  server: string;
  name: string;
  rev: number;
  createdBy: string;
  createdAt: string;
  presence: string[];
  slots: string[];
  hasNight: boolean;
  /** 2026-12: this DJ may close the room (the owner key; a room without keys: the name that made it) */
  owner: boolean;
}

interface RoomSession {
  ready: boolean;
  user: string;
  active: { code: string; server: string } | null;
  rooms: RoomRef[];
  info: RoomInfo | null;
  log: RoomLogEntry[];
  missing: MissingItem[];
  status: RoomStatus;
  error: string | null;
  /** the room has no night yet: the DJ's night is shared on their next change, or with "Share my night" */
  waitingForNight: boolean;
  boot: () => void;
  setUser: (u: string) => void;
  create: (name: string, withNight: boolean) => Promise<boolean>;
  join: (code: string, server?: string) => Promise<boolean>;
  leave: () => void;
  forget: (code: string) => void;
  rename: (name: string) => Promise<void>;
  shareNight: () => Promise<void>;
  /** the slot the DJ is moving (named in the log); set right before the reorder reaches the composer */
  moveHint: (slot: string) => void;
  /** a previous room's whole log (read-only) */
  fetchLog: (ref: RoomRef) => Promise<{ log: RoomLogEntry[]; name: string } | null>;
  /**
   * 2026-11: the owner closes a room for everyone (the active one, or one in the list): its night, log and hearts
   * are deleted, the others see "closed by its owner"; true when it is gone
   */
  close: (ref?: { code: string; server: string }) => Promise<boolean>;
  /** 2026-11: the owner puts another night in the room (the others get it, the log says so) */
  switchNight: (p: Playlist) => Promise<boolean>;
  /** 2026-11: rooms not used for `days`: the DJ's own are closed, the others leave the list; how many went */
  forgetOld: (days: number) => Promise<number>;
}

/* the sync engine's own state (not rendered) */
let client: RoomClient | null = null;
let synced: { night: NightFile | null; slots: string[]; rev: number } = { night: null, slots: [], rev: 0 };
/** the composer's night when the room had none: shared once it changes */
let held: NightFile | null = null;
let moved: string | null = null;
let busy = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

/**
 * QA fix 2026-11: a room carries the night exactly (each side's recording, length, tempo and level, each cortina's
 * cue): a second DJ joining no longer turned 4:37:07 into the catalogue's 4:35:53 on both screens.
 */
const EXACT = { exact: true } as const;
const local = (): NightFile | null => {
  const p = useStore.getState().playlist;
  return p ? exportNight(p, EXACT) : null;
};

const refOf = (code: string, server: string): RoomRef | undefined =>
  useRooms.getState().rooms.find((r) => r.code === code && r.server === server);
/** a room client that holds this device's key of the room, and keeps a key the server mints */
function clientFor(code: string, server: string, user: string, token?: string | null, owner?: boolean) {
  const ref = refOf(normalizeRoomCode(code) ?? code, server);
  return new RoomClient({
    server,
    code,
    user,
    token: token ?? ref?.token ?? null,
    owner: token ? !!owner : !!ref?.token && !!ref.owner,
    onToken: (tok, own) => keepKey(normalizeRoomCode(code) ?? code, server, tok, own),
  });
}
/** the key a join minted (or null: the server no longer knows it) goes into the room's entry on this device */
function keepKey(code: string, server: string, token: string | null, owner: boolean) {
  const s = useRooms.getState();
  const prev = refOf(code, server);
  const { token: _t, ...rest } = prev ?? { code, server, name: code, lastSeen: new Date().toISOString() };
  const next: RoomRef = { ...rest, owner: !!token && owner, ...(token ? { token } : {}) };
  const rooms = [next, ...s.rooms.filter((r) => !(r.code === code && r.server === server))].slice(0, 30);
  useRooms.setState({ rooms });
  save({ user: s.user, active: s.active, rooms });
}

function remember(ref0: RoomRef) {
  const s = useRooms.getState();
  // (the key stays with the room's entry whatever refreshes it)
  const prev = refOf(ref0.code, ref0.server);
  const ref: RoomRef = { ...ref0, ...(ref0.token || !prev?.token ? {} : { token: prev.token }) };
  const rooms = [ref, ...s.rooms.filter((r) => !(r.code === ref.code && r.server === ref.server))].slice(
    0,
    30,
  );
  useRooms.setState({ rooms });
  save({ user: s.user, active: s.active, rooms });
}

/**
 * 2026-12: whether this DJ owns the room. With a key on this device the server's word (`owner` in the view), else
 * what was kept with the key; a room without keys (legacy) is still "the name that made it".
 */
function ownerOf(v: RoomView, server: string, user: string): boolean {
  const ref = refOf(v.code, server);
  if (typeof v.owner === "boolean") return v.owner;
  if (ref?.token) return !!ref.owner;
  return v.createdBy === user;
}

function infoOf(v: RoomView, server: string): RoomInfo {
  return {
    owner: ownerOf(v, server, useRooms.getState().user),
    code: v.code,
    server,
    name: v.name,
    rev: v.rev,
    createdBy: v.createdBy,
    createdAt: v.createdAt,
    presence: v.presence,
    slots: v.slots,
    hasNight: !!v.night,
  };
}

const comings = new Set(["join", "leave"]);
/** what other DJs did, as one toast */
function announce(entries: RoomLogEntry[], me: string) {
  const theirs = entries.filter((e) => e.by !== me && !comings.has(e.kind));
  if (!theirs.length) {
    const j = [...entries].reverse().find((e) => e.by !== me && comings.has(e.kind));
    if (j) toast(t(j.kind === "leave" ? "rooms.left_the_room" : "rooms.joined_the_room", { name: j.by }));
    return;
  }
  const e = theirs[theirs.length - 1]!;
  toast(
    theirs.length === 1
      ? `${e.by} ${e.text}`
      : t("rooms.and_others_made_changes", { by: e.by, length: theirs.length }),
  );
}

function applyView(v: RoomView, o: { entries?: boolean } = {}) {
  const s = useRooms.getState();
  if (!s.active) return;
  const log = [...s.log];
  for (const e of v.log)
    if (!log.some((x) => x.rev === e.rev && x.text === e.text && x.by === e.by)) log.push(e);
  log.sort((a, b) => a.rev - b.rev);
  useRooms.setState({
    info: infoOf(v, s.active.server),
    log: log.slice(-400),
    status: "live",
    error: null,
    ...(v.missing ? { missing: v.missing } : {}),
  });
  if (o.entries) announce(v.log, s.user);
  remember({
    code: v.code,
    server: s.active.server,
    name: v.name,
    lastSeen: new Date().toISOString(),
    owner: ownerOf(v, s.active.server, s.user),
  });
}

/** brings the room's night into the composer (the DJ's own unsynced edits are never overwritten) */
function adopt(v: RoomView, before: Playlist | null) {
  synced = { night: v.night, slots: v.slots, rev: v.rev };
  if (!v.night) {
    held = local();
    useRooms.setState({ waitingForNight: true });
    return;
  }
  useRooms.setState({ waitingForNight: false });
  held = null;
  const p = v.playlist ?? null;
  if (!p) return;
  // compare like with like: the night as this catalogue resolves it
  synced = { night: exportNight(p, EXACT), slots: v.slots, rev: v.rev };
  const st = useStore.getState();
  if (st.playlist !== before) return; // the DJ edited meanwhile: the next tick sends that edit first
  if (!sameJson(local(), synced.night)) st.setPlaylist(p);
}

async function tick() {
  if (busy || !client) return;
  busy = true;
  const before = useStore.getState().playlist;
  try {
    const mine = local();
    let ops: RoomOp[] = [];
    if (held) {
      if (!sameJson(mine, held)) ops = mine ? [{ type: "night", night: mine, base: synced.rev }] : [];
    } else if (mine) ops = diffNight(synced, mine); // (an emptied composer never clears the room's night)
    if (moved) {
      for (const op of ops) if (op.type === "order") op.moved = moved;
      moved = null;
    }
    let v: RoomView | null = null;
    if (ops.length) {
      v = await client.send(ops, { since: synced.rev });
      applyView(v, { entries: true });
      if (sameJson(v.night, mine)) {
        synced = { night: mine, slots: v.slots, rev: v.rev };
        held = null;
        useRooms.setState({ waitingForNight: !mine });
        v = null;
      }
    } else {
      const r = await client.get({ since: synced.rev });
      if (isUnchanged(r)) {
        const info = useRooms.getState().info;
        if (info) useRooms.setState({ info: { ...info, presence: r.presence }, status: "live", error: null });
      } else {
        applyView(r, { entries: true });
        v = r;
      }
    }
    if (v) {
      const full = await client.get({ since: synced.rev, resolve: true });
      if (!isUnchanged(full)) {
        applyView(full);
        adopt(full, before);
      }
    }
    failures = 0;
  } catch (e) {
    failures++;
    if (e instanceof RoomError && e.status === 410) {
      // 2026-11: the owner closed it: said once, the room leaves this DJ's list
      const a = useRooms.getState().active;
      stop();
      useRooms.setState({ status: "idle", active: null, info: null, error: t("rooms.closed_by_owner") });
      if (a) useRooms.getState().forget(a.code);
      toast(t("rooms.closed_by_owner"));
    } else if (e instanceof RoomError && e.status === 404) {
      useRooms.setState({ status: "offline", error: t("rooms.this_room_no_longer_exists") });
      stop();
    } else useRooms.setState({ status: "offline", error: (e as Error).message });
  } finally {
    busy = false;
  }
}

function schedule() {
  if (timer) clearTimeout(timer);
  if (!client) return;
  const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
  // Battery saver: a room is read every 30 s; the DJ's own edits still go out at once (roomPushNow, lib/power.ts)
  const wait = pollEvery(hidden ? 8000 : Math.min(15000, 1500 * 2 ** Math.min(failures, 3)), 30_000);
  timer = setTimeout(async () => {
    await tick();
    schedule();
  }, wait);
}
/** Battery saver: an edit of the DJ's goes to the room now, not at the next (long) poll */
export function roomPushNow(): void {
  if (client && !busy) void tick().then(schedule);
}
function stop() {
  if (timer) clearTimeout(timer);
  timer = null;
  client = null;
}

/** joins the room: the room's night replaces the composer's (which is kept in History first) */
async function connect(code: string, server: string, user: string, opening?: RoomView) {
  stop();
  // (a room made a moment ago: its owner key came with `opening` and is kept before anything else)
  if (opening?.token) keepKey(opening.code, server, opening.token, opening.owner === true);
  client = clientFor(code, server, user);
  useRooms.setState({
    active: { code: client.code, server },
    status: "connecting",
    error: null,
    log: [],
    missing: [],
  });
  const s = useRooms.getState();
  save({ user: s.user, active: { code: client.code, server }, rooms: s.rooms });
  const first = opening ?? (await client.join());
  applyView(first);
  // 2026-12: a room made on this device (the app answers it: lib/roomsLocal.ts) is shared on this Wi-Fi; never
  // awaited, and a failure only means guests cannot reach it (the night plays on)
  if (!server && lanAvailable()) void startLanRoom(first.code, first.name).catch(() => {});
  const before = useStore.getState().playlist;
  const mine = local();
  if (first.night && sameJson(first.night, mine)) {
    synced = { night: mine, slots: first.slots, rev: first.rev };
    held = null;
    useRooms.setState({ waitingForNight: false });
  } else {
    const full = await client.get({ since: 0, resolve: true, log: "all" });
    if (isUnchanged(full)) return;
    useRooms.setState({ log: full.log });
    if (full.night && before) {
      // the DJ's own night stays in History
      const st = useStore.getState();
      if (!st.history.some((h) => h.playlist.id === before.id && h.playlist.createdAt === before.createdAt))
        st.addSnapshot(makeSnapshot(before, before.options, "compose"));
    }
    applyView(full);
    adopt(full, before);
  }
  schedule();
}

export const useRooms = create<RoomSession>()((set, get) => ({
  ready: false,
  user: "",
  active: null,
  rooms: [],
  info: null,
  log: [],
  missing: [],
  status: "idle",
  error: null,
  waitingForNight: false,
  boot: () => {
    if (get().ready) return;
    const s = load();
    set({ ready: true, user: s.user, rooms: s.rooms });
    if (s.active && s.user)
      void connect(s.active.code, s.active.server, s.user).catch((e) =>
        set({ status: "offline", error: (e as Error).message, active: s.active }),
      );
    if (typeof document !== "undefined")
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && client) {
          void tick().then(schedule);
        }
      });
  },
  setUser: (u) => {
    const user = cleanRoomUser(u) ?? "";
    set({ user });
    save({ user, active: get().active, rooms: get().rooms });
  },
  create: async (name, withNight) => {
    const user = get().user;
    if (!user) return false;
    set({ status: "connecting", error: null });
    try {
      const night = withNight ? local() : null;
      // the server answers the room's owner key once: connect keeps it on this device
      const { client: c, view } = await RoomClient.create({ server: "", user, name, night });
      await connect(c.code, "", user, view);
      return true;
    } catch (e) {
      set({ status: "idle", error: (e as Error).message, active: null });
      return false;
    }
  },
  join: async (code0, server = "") => {
    const user = get().user;
    const code = normalizeRoomCode(code0);
    if (!user || !code) {
      set({ error: code ? t("rooms.choose_a_name_first") : t("rooms.that_code_is_six_letters_and") });
      return false;
    }
    set({ status: "connecting", error: null });
    try {
      await connect(code, server, user);
      return true;
    } catch (e) {
      stop();
      set({ status: "idle", error: (e as Error).message, active: null, info: null });
      save({ user, active: null, rooms: get().rooms });
      return false;
    }
  },
  leave: () => {
    // tell the room, so the others' log says so and their presence list drops this DJ at once (wave 2: a leave was
    // never logged); fire and forget: leaving never waits on the network
    const c = client;
    if (c) void c.send([{ type: "leave" }], { since: synced.rev }).catch(() => {});
    if (c && !get().active?.server) void stopLanRoom();
    stop();
    synced = { night: null, slots: [], rev: 0 };
    held = null;
    set({
      active: null,
      info: null,
      log: [],
      status: "idle",
      error: null,
      waitingForNight: false,
      missing: [],
    });
    save({ user: get().user, active: null, rooms: get().rooms });
  },
  forget: (code) => {
    const rooms = get().rooms.filter((r) => r.code !== code);
    set({ rooms });
    save({ user: get().user, active: get().active, rooms });
  },
  rename: async (name) => {
    if (!client) return;
    try {
      const v = await client.rename(name, synced.rev);
      applyView(v);
    } catch (e) {
      toast((e as Error).message);
    }
  },
  shareNight: async () => {
    if (!client) return;
    const mine = local();
    if (!mine) return;
    held = null;
    synced = { night: null, slots: [], rev: synced.rev };
    await tick();
  },
  moveHint: (slot) => {
    moved = slot;
  },
  close: async (ref) => {
    const user = get().user;
    const a = ref ?? get().active;
    if (!a || !user) return false;
    const c =
      client && client.code === a.code && (get().active?.server ?? "") === a.server
        ? client
        : clientFor(a.code, a.server, user);
    try {
      await c.close();
    } catch (e) {
      // already gone: it only leaves the list
      if (!(e instanceof RoomError && (e.status === 404 || e.status === 410))) {
        toast((e as Error).message);
        return false;
      }
    }
    if (!a.server) void stopLanRoom();
    if (get().active?.code === a.code) {
      stop();
      synced = { night: null, slots: [], rev: 0 };
      held = null;
      set({
        active: null,
        info: null,
        log: [],
        status: "idle",
        error: null,
        waitingForNight: false,
        missing: [],
      });
    }
    get().forget(a.code);
    return true;
  },
  switchNight: async (p) => {
    if (!client) return false;
    const night = exportNight(p, EXACT);
    try {
      const v = await client.switchNight(night, synced.rev);
      applyView(v);
      synced = { night, slots: v.slots, rev: v.rev };
      held = null;
      set({ waitingForNight: false });
      return true;
    } catch (e) {
      toast((e as Error).message);
      return false;
    }
  },
  forgetOld: async (days) => {
    const cut = Date.now() - days * 864e5;
    const old = get().rooms.filter(
      (r) => Date.parse(r.lastSeen) < cut && !(get().active && get().active!.code === r.code),
    );
    for (const r of old) {
      if (r.owner) await get().close({ code: r.code, server: r.server });
      else get().forget(r.code);
    }
    return old.length;
  },
  fetchLog: async (ref) => {
    try {
      // (reading needs no key; this device's own is sent only so its presence still counts)
      const c = clientFor(ref.code, ref.server, get().user || "guest");
      const v = await c.get({ since: 0, log: "all" });
      return isUnchanged(v) ? null : { log: v.log, name: v.name };
    } catch {
      return null;
    }
  },
}));

/** the share link of a room on this site */
export function roomShareLink(code: string, server = ""): string {
  const origin = server || (typeof location !== "undefined" ? location.origin : "");
  return `${origin}/rooms?join=${code}`;
}

/** 2026-11, dancer hearts: the sync engine's room client (null when the DJ is in no room) */
export const roomClient = () => client;
