import { open, recordId, type SyncKeys } from "./crypto";
import type { Transport } from "./engine";
import { DEVICE, NIGHT, nightOf } from "./library";
import { isLive, isRec, mergeInto, type Rec, valuesOf } from "./merge";

/**
 * A look at a sync space before this device joins it (docs/SYNC.md, "Joining"): how many nights it holds, how many
 * of them this device already has, and which devices are in it. It only reads: nothing is written to the space or to
 * this device, so the DJ can still say no. A code that opens nothing (the wrong sync server, a library that was
 * reset, a code nobody made) shows as an empty space instead of silently starting a new one.
 */
export interface SpacePeek {
  /** at least one place answered */
  reachable: boolean;
  /** the first error, when no place answered */
  error?: string;
  /** the code was replaced (the server answers 410) */
  replaced: boolean;
  /** records this code opens (0: nothing is stored under this code here) */
  records: number;
  nights: number;
  /** nights this device has too (the same night, by id) */
  shared: number;
  devices: Array<{ id: string; name: string; platform: string; seen: string }>;
}

export async function peekSpace(
  keys: SyncKeys,
  transports: Transport[],
  localNightIds: Iterable<string> = [],
): Promise<SpacePeek> {
  const doc = new Map<string, Rec>();
  let reachable = false;
  let replaced = false;
  let error: string | undefined;
  for (const t of transports) {
    try {
      let cursor: string | null = null;
      for (let page = 0; page < 100; page++) {
        const res = await t.pull(cursor);
        const recs: Rec[] = [];
        for (const it of res.items) {
          try {
            const r = await open<Rec>(keys, it.blob, it.rid);
            // a record must sit under its own id: a server cannot pass one record off as another
            if (isRec(r) && (await recordId(keys, r.k)) === it.rid) recs.push(r);
          } catch {
            // not sealed with this code: not part of this space
          }
        }
        mergeInto(doc, recs);
        const done = res.more === false || res.cursor === cursor || res.items.length === 0;
        cursor = res.cursor;
        if (done) break;
      }
      reachable = true;
    } catch (e) {
      if ((e as { status?: number })?.status === 410) replaced = true;
      error ??= (e as Error)?.message || String(e);
    }
  }
  const mine = new Set(localNightIds);
  const out: SpacePeek = {
    reachable,
    replaced: replaced && !reachable,
    records: doc.size,
    nights: 0,
    shared: 0,
    devices: [],
    ...(reachable ? {} : { error }),
  };
  for (const [name, r] of doc) {
    if (!isLive(r)) continue;
    const v = valuesOf(r);
    if (name.startsWith(NIGHT)) {
      if (!nightOf(name, v)) continue;
      out.nights += 1;
      if (mine.has(name.slice(NIGHT.length))) out.shared += 1;
    } else if (name.startsWith(DEVICE))
      out.devices.push({
        id: name.slice(DEVICE.length),
        name: String(v.name ?? ""),
        platform: String(v.platform ?? ""),
        seen: String(v.seen ?? ""),
      });
  }
  out.devices.sort((a, b) => (a.seen < b.seen ? 1 : a.seen > b.seen ? -1 : 0));
  return out;
}
