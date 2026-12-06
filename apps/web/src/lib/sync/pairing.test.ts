import { describe, expect, it } from "vitest";
import {
  codeFromHash,
  codeLink,
  codeProblem,
  formatCode,
  formatTyping,
  newCode,
  normalizeCode,
  webLink,
} from "./code";
import { b64url, deriveKeys, fromB64url, seal } from "./crypto";
import { type Item, type LocalSide, type Persist, SyncEngine, type Transport } from "./engine";
import {
  HANDOVER_MAX_CHARS,
  isDevicePub,
  looksLikeHandover,
  newDeviceKey,
  openHandover,
  sealHandover,
} from "./handover";
import type { Library, Night } from "./library";
import { peekSpace } from "./peek";

/**
 * docs/SYNC.md: linking a device (the link and the typed code), looking at a library before joining it, and handing a
 * new code to the devices that stay when one is removed.
 */
const CODE = formatCode("0123456789abcdefghjkmnpqrs");
const OTHER = formatCode("zyxwvtsrqpnmkjhgfedcba9876");

describe("links and typing", () => {
  it("the web link keeps the code in the fragment, never in the path or the query", () => {
    const link = webLink("https://tdj.example.org/", CODE);
    expect(link).toBe(`https://tdj.example.org/settings#sync=${CODE}`);
    const u = new URL(link);
    expect(u.pathname + u.search).toBe("/settings");
    expect(u.pathname + u.search).not.toContain("tango");
    expect(codeFromHash(u.hash)).toBe(CODE);
    expect(new URL(codeLink(CODE)).hash).toBe(`#${CODE}`);
  });
  it("reads a code from a fragment and nothing else", () => {
    expect(codeFromHash(`#sync=${CODE.toUpperCase()}`)).toBe(CODE);
    expect(codeFromHash(`#a=1&sync=${encodeURIComponent(CODE)}&b=2`)).toBe(CODE);
    expect(codeFromHash("#settings-sync")).toBeNull();
    expect(codeFromHash("#sync=tango-0000")).toBeNull();
    expect(codeFromHash("#sync=%E0%A4%A")).toBeNull();
    expect(codeFromHash(`#nosync=${CODE}`)).toBeNull();
  });
  it("formats a code as it is typed and never drops what it cannot place", () => {
    expect(formatTyping("t")).toBe("t");
    expect(formatTyping("tango")).toBe("tango");
    expect(formatTyping("tango-")).toBe("tango");
    expect(formatTyping("TANGO0123")).toBe("tango-0123");
    expect(formatTyping("tango-01234")).toBe("tango-0123-4");
    expect(formatTyping("0123 4567")).toBe("tango-0123-4567");
    expect(formatTyping("tango-OIL0")).toBe("tango-0110");
    expect(formatTyping(CODE.replace(/-/g, "").toUpperCase())).toBe(CODE);
    expect(formatTyping(`  https://tdj.example.org/settings#sync=${CODE} `)).toBe(CODE);
    expect(formatTyping(codeLink(CODE))).toBe(CODE);
    // "u" is in no code: left as typed, and the field says so
    expect(formatTyping("tango-01u3")).toBe("tango-01u3");
    expect(codeProblem("tango-01u3")).toEqual({ problem: "chars" });
    // typing forward and deleting backward go through the same shapes
    let typed = "";
    for (const ch of CODE.replace(/-/g, "")) typed = formatTyping(typed + ch);
    expect(typed).toBe(CODE);
  });
  it("says what is wrong with a code: nothing yet, too short (by how much), too long, a typo", () => {
    expect(codeProblem("")).toEqual({ problem: "empty" });
    expect(codeProblem("tan")).toEqual({ problem: "empty" });
    expect(codeProblem(CODE)).toBeNull();
    expect(codeProblem(CODE.slice(0, -5))).toEqual({ problem: "short", missing: 4 });
    expect(codeProblem(`${CODE}0`)).toEqual({ problem: "long" });
    expect(codeProblem(CODE.replace("0123", "0124"))).toEqual({ problem: "typo" });
    expect(normalizeCode(CODE.replace("0123", "0124"))).toBeNull();
  });
});

/* ---------- devices in memory ---------- */

const night = (id: string, title: string): Night => ({
  id,
  createdAt: `2026-12-0${(id.length % 8) + 1}T20:00:00Z`,
  title,
  source: "compose",
  playlist: { tandas: [] },
});
function stores(history: Night[] = []): LocalSide & { lib: Library } {
  const d = {
    lib: { history, memory: {}, settings: { theme: "auto" }, overrides: {} } as Library,
    read: () => d.lib,
    write: (p: Partial<Library>) => {
      d.lib = { ...d.lib, ...p };
    },
  };
  return d;
}
function memoryServer() {
  const recs = new Map<string, { v: number; blob: string }>();
  let ver = 0;
  let down = false;
  const transport = (name = "server"): Transport => ({
    name,
    async pull(cursor) {
      if (down) throw new Error("offline");
      const since = Number(cursor ?? 0);
      const items = [...recs].filter(([, r]) => r.v > since).map(([rid, r]) => ({ rid, blob: r.blob }));
      return { items, cursor: String(ver) };
    },
    async push(items: Item[]) {
      if (down) throw new Error("offline");
      for (const it of items) recs.set(it.rid, { v: ++ver, blob: it.blob });
    },
  });
  return {
    recs,
    transport,
    setDown: (v: boolean) => {
      down = v;
    },
  };
}
const memPersist = (): Persist => {
  const m = new Map<string, unknown>();
  return {
    get: async <T>(k: string) => m.get(k) as T | undefined,
    set: async (k, v) => void m.set(k, v),
    del: async (k) => void m.delete(k),
  };
};
const engineOn = async (
  code: string,
  id: string,
  local: LocalSide,
  t: Transport[],
  pk?: string,
  persist = memPersist(),
) => new SyncEngine(await deriveKeys(code), { id, name: id, platform: "web-mac", pk }, local, t, persist);

describe("a look before joining", () => {
  it("counts the library's nights, the ones this device already has, and its devices, without writing", async () => {
    const server = memoryServer();
    const a = stores([night("n1", "Friday"), night("n22", "Saturday"), night("n333", "Sunday")]);
    await (await engineOn(CODE, "phone-0001", a, [server.transport()])).sync();
    const before = new Map(server.recs);
    const p = await peekSpace(await deriveKeys(CODE), [server.transport()], ["n22", "mine-only"]);
    expect(p).toMatchObject({ reachable: true, replaced: false, nights: 3, shared: 1 });
    expect(p.devices.map((d) => d.id)).toEqual(["phone-0001"]);
    expect(p.devices[0]).toMatchObject({ name: "phone-0001", platform: "web-mac" });
    expect(server.recs).toEqual(before);
  });
  it("a deleted night is not counted", async () => {
    const server = memoryServer();
    const a = stores([night("n1", "Friday"), night("n22", "Saturday")]);
    const ea = await engineOn(CODE, "phone-0001", a, [server.transport()]);
    await ea.sync();
    a.write({ history: [a.lib.history[0]!] });
    await ea.sync();
    expect((await peekSpace(await deriveKeys(CODE), [server.transport()])).nights).toBe(1);
  });
  it("another code opens nothing of this space: the look says the library is empty", async () => {
    const server = memoryServer();
    await (await engineOn(CODE, "phone-0001", stores([night("n1", "Friday")]), [server.transport()])).sync();
    const p = await peekSpace(await deriveKeys(OTHER), [server.transport()], ["n1"]);
    expect(p).toMatchObject({ reachable: true, records: 0, nights: 0, shared: 0, devices: [] });
  });
  it("a record moved under another id is not believed", async () => {
    const keys = await deriveKeys(CODE);
    const server = memoryServer();
    await (await engineOn(CODE, "phone-0001", stores([night("n1", "Friday")]), [server.transport()])).sync();
    // the server serves every blob under a made-up id
    const lying: Transport = {
      name: "server",
      pull: async () => ({
        items: [...server.recs.values()].map((r, i) => ({ rid: `${"x".repeat(21)}${i}`, blob: r.blob })),
        cursor: "9",
        more: false,
      }),
      push: async () => {},
    };
    expect((await peekSpace(keys, [lying])).records).toBe(0);
  });
  it("says so when nothing answers, and when the code was replaced", async () => {
    const server = memoryServer();
    server.setDown(true);
    const p = await peekSpace(await deriveKeys(CODE), [server.transport()]);
    expect(p).toMatchObject({ reachable: false, error: "offline", nights: 0 });
    const gone: Transport = {
      name: "server",
      pull: async () => {
        throw Object.assign(new Error("replaced"), { status: 410 });
      },
      push: async () => {},
    };
    expect(await peekSpace(await deriveKeys(CODE), [gone])).toMatchObject({
      reachable: false,
      replaced: true,
    });
  });
});

describe("handing a new code to the devices that stay", () => {
  it("the device it was sealed for opens it; the code is nowhere in the envelope", async () => {
    const old = await deriveKeys(CODE);
    const mac = await newDeviceKey();
    expect(isDevicePub(mac.pub)).toBe(true);
    const next = newCode();
    const env = await sealHandover(old, mac.pub, "mac-00000001", next);
    expect(looksLikeHandover(env)).toBe(true);
    expect(env.length).toBeLessThanOrEqual(HANDOVER_MAX_CHARS);
    expect(await openHandover(old, mac, "mac-00000001", env)).toBe(next);
    const bytes = new TextDecoder("latin1").decode(fromB64url(env));
    expect(bytes).not.toContain("tango");
    expect(bytes).not.toContain(next.replace(/-/g, "").slice(5, 15));
    // two envelopes for one device and one code share nothing but their length
    const again = await sealHandover(old, mac.pub, "mac-00000001", next);
    expect(again).not.toBe(env);
    expect(again.slice(4, 40)).not.toBe(env.slice(4, 40));
  });
  it("the private key cannot be exported", async () => {
    const k = await newDeviceKey();
    expect(k.privateKey.extractable).toBe(false);
    await expect(globalThis.crypto.subtle.exportKey("pkcs8", k.privateKey)).rejects.toThrow();
    await expect(globalThis.crypto.subtle.exportKey("jwk", k.privateKey)).rejects.toThrow();
  });
  it("no other device opens it: not the removed one, not one with another id", async () => {
    const old = await deriveKeys(CODE);
    const mac = await newDeviceKey();
    const removed = await newDeviceKey();
    const env = await sealHandover(old, mac.pub, "mac-00000001", newCode());
    // the removed device knows the old code and sees the envelope, but has no key that opens it
    expect(await openHandover(old, removed, "mac-00000001", env)).toBeNull();
    expect(await openHandover(old, removed, "removed-0001", env)).toBeNull();
    // the right key under another device id (an envelope served to the wrong device)
    expect(await openHandover(old, mac, "ipad-0000001", env)).toBeNull();
  });
  it("only a member of the old space can write one: a server that knows a public key cannot", async () => {
    const old = await deriveKeys(CODE);
    const stranger = await deriveKeys(OTHER);
    const mac = await newDeviceKey();
    const forged = await sealHandover(stranger, mac.pub, "mac-00000001", newCode());
    expect(await openHandover(old, mac, "mac-00000001", forged)).toBeNull();
  });
  it("a changed, cut or oversize envelope opens nothing", async () => {
    const old = await deriveKeys(CODE);
    const mac = await newDeviceKey();
    const env = await sealHandover(old, mac.pub, "mac-00000001", newCode());
    const bytes = fromB64url(env);
    for (const at of [0, 1, 40, 70, 80, bytes.length - 1]) {
      const b = bytes.slice();
      b[at] = b[at]! ^ 1;
      expect(await openHandover(old, mac, "mac-00000001", b64url(b))).toBeNull();
    }
    expect(await openHandover(old, mac, "mac-00000001", env.slice(0, -8))).toBeNull();
    expect(
      await openHandover(old, mac, "mac-00000001", `${env}${"A".repeat(HANDOVER_MAX_CHARS)}`),
    ).toBeNull();
    expect(await openHandover(old, mac, "mac-00000001", null)).toBeNull();
    expect(looksLikeHandover("tango-plain-text")).toBe(false);
    expect(looksLikeHandover(await seal(old, { code: CODE }, "x"))).toBe(false);
  });
  it("refuses to seal anything that is not a code, or to a key that is not one", async () => {
    const old = await deriveKeys(CODE);
    const mac = await newDeviceKey();
    await expect(sealHandover(old, mac.pub, "mac-00000001", "not a code")).rejects.toThrow();
    await expect(sealHandover(old, "AAAA", "mac-00000001", newCode())).rejects.toThrow();
    expect(isDevicePub(mac.pub.slice(1))).toBe(false);
  });
});

describe("the devices of a space", () => {
  it("each device publishes its public key in its own record; a device that leaves comes off the list", async () => {
    const server = memoryServer();
    const ka = await newDeviceKey();
    const kb = await newDeviceKey();
    const ea = await engineOn(
      CODE,
      "phone-0001",
      stores([night("n1", "Friday")]),
      [server.transport()],
      ka.pub,
    );
    const eb = await engineOn(CODE, "mac-00000001", stores(), [server.transport()], kb.pub);
    await ea.sync();
    await eb.sync();
    await ea.sync();
    expect(ea.devices().map((d) => [d.id, d.pk, d.self])).toEqual(
      expect.arrayContaining([
        ["phone-0001", ka.pub, true],
        ["mac-00000001", kb.pub, false],
      ]),
    );
    // the records are sealed: no public key is readable on the server
    for (const r of server.recs.values())
      expect(new TextDecoder("latin1").decode(fromB64url(r.blob))).not.toContain(kb.pub.slice(0, 20));
    await eb.retire();
    await ea.sync();
    expect(ea.devices().map((d) => d.id)).toEqual(["phone-0001"]);
  });
  it("removing a device from the list is bookkeeping: one that still syncs is listed again", async () => {
    const server = memoryServer();
    const ea = await engineOn(CODE, "phone-0001", stores(), [server.transport()]);
    const eb = await engineOn(CODE, "mac-00000001", stores(), [server.transport()]);
    await ea.sync();
    await eb.sync();
    await ea.sync();
    expect(ea.removeDevice("mac-00000001")).toBe(true);
    expect(ea.removeDevice("nobody-00001")).toBe(false);
    await ea.sync();
    expect(ea.devices().map((d) => d.id)).toEqual(["phone-0001"]);
    // (it reads that it was taken off, writes itself back, and sends that on its next round)
    await eb.sync();
    await eb.sync();
    await ea.sync();
    expect(
      ea
        .devices()
        .map((d) => d.id)
        .sort(),
    ).toEqual(["mac-00000001", "phone-0001"]);
  });
  it("counts what is waiting while the server cannot be reached, and nothing after it is sent", async () => {
    const server = memoryServer();
    const a = stores([night("n1", "Friday")]);
    const ea = await engineOn(CODE, "phone-0001", a, [server.transport()]);
    await ea.sync();
    expect(await ea.pending()).toBe(0);
    server.setDown(true);
    a.write({ history: [...a.lib.history, night("n22", "Saturday")] });
    const r = await ea.sync();
    expect(r.transports[0]).toMatchObject({ ok: false, error: "offline" });
    expect(await ea.pending()).toBe(1);
    // the night is still on the device
    expect(a.lib.history).toHaveLength(2);
    server.setDown(false);
    await ea.sync();
    expect(await ea.pending()).toBe(0);
  });
  it("a round reports the status and the envelope of a retired space", async () => {
    const gone: Transport = {
      name: "server",
      pull: async () => {
        throw Object.assign(new Error("replaced"), { status: 410, handover: "envelope" });
      },
      push: async () => {},
    };
    const r = await (await engineOn(CODE, "phone-0001", stores(), [gone])).sync();
    expect(r.transports[0]).toMatchObject({ ok: false, status: 410, handover: "envelope" });
  });
  it("a removed device's library moves to the new code with its deletes; the removed device is not in it", async () => {
    const server = memoryServer();
    const a = stores([night("n1", "Friday"), night("n22", "Saturday")]);
    const ea = await engineOn(CODE, "phone-0001", a, [server.transport("old")]);
    const eb = await engineOn(CODE, "lost-0000001", stores(), [server.transport("old")]);
    await ea.sync();
    await eb.sync();
    a.write({ history: a.lib.history.filter((h) => h.id === "n1") });
    await ea.sync();
    // the new space, on a new code: everything the old log held, minus the removed device
    const next = memoryServer();
    const fresh = await engineOn(OTHER, "phone-0001", a, [next.transport("new")]);
    fresh.absorb(ea.records());
    fresh.removeDevice("lost-0000001");
    await fresh.sync();
    expect(fresh.devices().map((d) => d.id)).toEqual(["phone-0001"]);
    const p = await peekSpace(await deriveKeys(OTHER), [next.transport()], ["n1"]);
    expect(p).toMatchObject({ nights: 1, shared: 1 });
    expect(p.devices.map((d) => d.id)).toEqual(["phone-0001"]);
    // the old code opens nothing of it
    expect((await peekSpace(await deriveKeys(CODE), [next.transport()])).records).toBe(0);
  });
});
