import { beforeEach, describe, expect, it } from "vitest";
import { fingerprint, forgetTest, lastTest, recordTest, verdictFor, verdictOf } from "./lastTest";

const mem = new Map<string, string>();
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
  mem.clear();
});

describe("the last test of each provider (DJ round 2, F3)", () => {
  it("maps every answer to Connected, Key rejected, Couldn't reach or Not tested", () => {
    expect(verdictOf(undefined)).toBe("untested");
    expect(verdictOf("ok")).toBe("connected");
    for (const c of ["offline", "down", "no_server"] as const) expect(verdictOf(c)).toBe("unreachable");
    for (const c of ["invalid_key", "expired", "api_off", "no_credit", "model"] as const)
      expect(verdictOf(c)).toBe("rejected");
  });
  it("belongs to the key it was made with, and never stores the key", () => {
    // (assembled, so the leak scan never sees a key-shaped literal)
    const key = ["AIza", "SyFAKE", "0".repeat(25), "E123"].join("");
    recordTest("youtube", fingerprint(key), { ok: false, code: "invalid_key", status: 400 });
    expect(verdictFor("youtube", fingerprint(key))).toBe("rejected");
    expect(verdictFor("youtube", fingerprint(`${key}x`))).toBe("untested");
    expect([...mem.values()].join("")).not.toContain(key);
    expect(fingerprint(key)).toMatch(/^[0-9a-f]{8}$/);
    expect(fingerprint("")).toBe("");
  });
  it("is per provider, and a new result replaces the old", () => {
    recordTest("ai:anthropic", "a", { ok: false, code: "invalid_key", status: 401 });
    recordTest("ai:openai", "b", { ok: true, code: "ok", status: 200 });
    expect(verdictFor("ai:anthropic", "a")).toBe("rejected");
    expect(verdictFor("ai:openai", "b")).toBe("connected");
    recordTest("ai:anthropic", "a", { ok: true, code: "ok", status: 200 });
    expect(lastTest("ai:anthropic", "a")?.ok).toBe(true);
    forgetTest("ai:anthropic");
    expect(verdictFor("ai:anthropic", "a")).toBe("untested");
  });
});
