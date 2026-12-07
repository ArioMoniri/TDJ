import { beforeEach, describe, expect, it } from "vitest";
import {
  clearCrashes,
  importNative,
  issueUrl,
  listCrashes,
  MAX,
  recordCrash,
  redact,
  reportText,
} from "./log";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

beforeEach(() => {
  (globalThis as { localStorage?: Storage }).localStorage = memoryStorage();
});

describe("crash log", () => {
  it("keeps what failed, where and in which version, on the device", () => {
    recordCrash("error", new TypeError("x is not a function"), { route: "/booth" });
    const c = listCrashes()[0]!;
    expect(c.kind).toBe("error");
    expect(c.message).toBe("TypeError: x is not a function");
    expect(c.route).toBe("/booth");
    expect(c.stack).toContain("log.test");
    expect(c.count).toBe(1);
  });

  it("counts a repeating failure once instead of filling the log with it", () => {
    for (let i = 0; i < 5; i++) recordCrash("promise", "same thing", { route: "/" });
    expect(listCrashes()).toHaveLength(1);
    expect(listCrashes()[0]!.count).toBe(5);
  });

  it("holds the newest MAX entries, newest first", () => {
    for (let i = 0; i < MAX + 7; i++) recordCrash("error", `failure ${i}`);
    const all = listCrashes();
    expect(all).toHaveLength(MAX);
    expect(all[0]!.message).toBe(`failure ${MAX + 6}`);
  });

  it("drops the noise that is not a failure", () => {
    recordCrash("error", "ResizeObserver loop completed with undelivered notifications.");
    recordCrash("promise", Object.assign(new Error("The user aborted a request."), { name: "AbortError" }));
    recordCrash("error", "Script error.");
    expect(listCrashes()).toHaveLength(0);
  });

  it("never keeps keys, tokens, addresses' queries, e-mail addresses or the user's folder name", () => {
    const raw =
      "GET https://api.spotify.com/v1/me?access_token=BQDabc123 failed, Authorization: Bearer BQD4f5g6h7j8k9l0aaaaaaaaaaaa " +
      "key sk-ant-api03-AbCdEfGhIjKlMnOpQrStUv at /Users/maria/Music/a.mp3 by dj@example.com " +
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.abcDEF123456ghiJKL";
    const r = redact(raw);
    expect(r).not.toMatch(/BQD|sk-ant|maria|dj@example|eyJhbGci/);
    expect(r).toContain("https://api.spotify.com/v1/me");
    recordCrash("error", raw, { route: "/callback?code=SECRETCODE#frag" });
    const c = listCrashes()[0]!;
    expect(JSON.stringify(c)).not.toMatch(/BQD|sk-ant|maria|SECRETCODE|frag/);
    expect(c.route).toBe("/callback");
  });

  it("takes the native app's reports in once", () => {
    const native = [{ at: 1000, text: "panicked at src/audio.rs:10:5: boom" }];
    expect(importNative(native)).toBe(1);
    expect(importNative(native)).toBe(0);
    expect(listCrashes()[0]!.kind).toBe("native");
  });

  it("writes one report to copy, and a GitHub issue link that fits in an address", () => {
    for (let i = 0; i < MAX; i++) recordCrash("error", new Error(`failure ${i} ${"x".repeat(900)}`));
    const text = reportText(listCrashes(), { version: "1.1.1", channel: "dmg", userAgent: "UA" });
    expect(text).toContain("T-DJ 1.1.1 (dmg)");
    expect(text).toContain("failure 0");
    const url = issueUrl(text, "ArioMoniri/TDJ");
    expect(url.startsWith("https://github.com/ArioMoniri/TDJ/issues/new?")).toBe(true);
    expect(url.length).toBeLessThanOrEqual(7000);
  });

  it("clears", () => {
    recordCrash("error", "a");
    clearCrashes();
    expect(listCrashes()).toHaveLength(0);
  });

  it("does not throw when storage is unavailable", () => {
    (globalThis as { localStorage?: Storage }).localStorage = {
      ...memoryStorage(),
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(() => recordCrash("error", "a")).not.toThrow();
    expect(listCrashes()).toEqual([]);
  });
});
