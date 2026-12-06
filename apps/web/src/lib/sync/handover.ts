import { normalizeCode } from "./code";
import { b64url, fromB64url, open, type SyncKeys, seal } from "./crypto";

/**
 * Handing a new sync code to the devices that stay (docs/SYNC.md, "Removing a device"). A sync space has one shared
 * code, so the only way to shut a device out is a new code. Without this, every other device would have to be
 * linked again by hand; with it they follow by themselves:
 *
 * - every device makes an ECDH P-256 key pair once. The private key is a non-extractable WebCrypto key that stays in
 *   the device's own storage; the public key is a field of its (encrypted) device record;
 * - the device that changes the code seals the new code for each device that stays: first with the old space's key
 *   (so only a member of the old space can have written it: the server cannot forge one), then to that device's
 *   public key with a fresh ephemeral key (ECDH → HKDF-SHA-256 → AES-256-GCM), bound to the old space and the
 *   device's id. The removed device gets none, and cannot open another device's;
 * - the envelopes are left with the retired space on the sync server, which gives each device only its own, and only
 *   to a request that already knows the old space id. The server never sees the new code or any key.
 *
 * What this does not do: a device that was in the space has already read what the space held up to then.
 */
const te = new TextEncoder();
const td = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;
const buf = (u: Uint8Array) => u as Uint8Array<ArrayBuffer>;
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
const VERSION = 1;
const PUB_BYTES = 65;
const IV_BYTES = 12;
/** the largest envelope a server keeps (base64url characters) */
export const HANDOVER_MAX_CHARS = 600;

export interface DeviceKey {
  /** non-extractable: it can be used here and never read */
  privateKey: CryptoKey;
  /** base64url of the raw public key (65 bytes), as the device record carries it */
  pub: string;
}

/** A new device key. The private half cannot be exported, by this code or any other. */
export async function newDeviceKey(): Promise<DeviceKey> {
  const pair = await subtle().generateKey(CURVE, false, ["deriveBits"]);
  const raw = new Uint8Array(await subtle().exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, pub: b64url(raw) };
}

export function isDevicePub(s: unknown): s is string {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(s)) return false;
  try {
    const b = fromB64url(s);
    return b.length === PUB_BYTES && b[0] === 4;
  } catch {
    return false;
  }
}

async function wrapKey(shared: ArrayBuffer, info: string, usage: KeyUsage): Promise<CryptoKey> {
  const ikm = await subtle().importKey("raw", shared, "HKDF", false, ["deriveKey"]);
  return subtle().deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: te.encode("tdj-sync-handover-v1"), info: te.encode(info) },
    ikm,
    { name: "AES-GCM", length: 256 },
    false,
    [usage],
  );
}
const context = (spaceId: string, deviceId: string, eph: string, pub: string) =>
  `${spaceId}|${deviceId}|${eph}|${pub}`;
const aad = (deviceId: string) => te.encode(`tdj-sync-handover-v1|${deviceId}`);

/** The new code, for one device that stays. `old`: the keys of the space being retired. */
export async function sealHandover(
  old: SyncKeys,
  recipientPub: string,
  deviceId: string,
  newCode: string,
): Promise<string> {
  const code = normalizeCode(newCode);
  if (!code) throw new Error("invalid sync code");
  if (!isDevicePub(recipientPub)) throw new Error("invalid device key");
  const recipient = await subtle().importKey("raw", buf(fromB64url(recipientPub)), CURVE, false, []);
  const eph = await subtle().generateKey(CURVE, false, ["deriveBits"]);
  const ephPub = new Uint8Array(await subtle().exportKey("raw", eph.publicKey));
  const shared = await subtle().deriveBits({ name: "ECDH", public: recipient }, eph.privateKey, 256);
  const key = await wrapKey(shared, context(old.id, deviceId, b64url(ephPub), recipientPub), "encrypt");
  const inner = await seal(old, { code }, `handover:${deviceId}`);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = new Uint8Array(
    await subtle().encrypt(
      { name: "AES-GCM", iv, additionalData: aad(deviceId) },
      key,
      buf(te.encode(inner)),
    ),
  );
  const out = new Uint8Array(1 + PUB_BYTES + IV_BYTES + ct.length);
  out[0] = VERSION;
  out.set(ephPub, 1);
  out.set(iv, 1 + PUB_BYTES);
  out.set(ct, 1 + PUB_BYTES + IV_BYTES);
  return b64url(out);
}

/**
 * The new code from an envelope addressed to this device, or null: not for this device, not written by a member of
 * the old space, changed on the way, or not a code.
 */
export async function openHandover(
  old: SyncKeys,
  me: DeviceKey,
  deviceId: string,
  envelope: unknown,
): Promise<string | null> {
  try {
    if (typeof envelope !== "string" || envelope.length > HANDOVER_MAX_CHARS) return null;
    const bytes = fromB64url(envelope);
    if (bytes[0] !== VERSION || bytes.length < 1 + PUB_BYTES + IV_BYTES + 16) return null;
    const ephPub = bytes.slice(1, 1 + PUB_BYTES);
    const iv = bytes.slice(1 + PUB_BYTES, 1 + PUB_BYTES + IV_BYTES);
    const eph = await subtle().importKey("raw", buf(ephPub), CURVE, false, []);
    const shared = await subtle().deriveBits({ name: "ECDH", public: eph }, me.privateKey, 256);
    const key = await wrapKey(shared, context(old.id, deviceId, b64url(ephPub), me.pub), "decrypt");
    const inner = td.decode(
      await subtle().decrypt(
        { name: "AES-GCM", iv, additionalData: aad(deviceId) },
        key,
        buf(bytes.slice(1 + PUB_BYTES + IV_BYTES)),
      ),
    );
    const v = await open<{ code?: unknown }>(old, inner, `handover:${deviceId}`);
    return typeof v?.code === "string" ? normalizeCode(v.code) : null;
  } catch {
    return null;
  }
}

/** Whether a string has the shape of an envelope (all a server can check). */
export function looksLikeHandover(s: unknown): s is string {
  return (
    typeof s === "string" &&
    s.length >= 150 &&
    s.length <= HANDOVER_MAX_CHARS &&
    /^[A-Za-z0-9_-]+$/.test(s) &&
    fromB64url(s.slice(0, 4))[0] === VERSION
  );
}
