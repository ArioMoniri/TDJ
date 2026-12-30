import { beforeEach, describe, expect, it } from "vitest";
import {
  CONN_LOG_MAX,
  clearConnLog,
  formatConnLog,
  logConn,
  providerWords,
  readConnLog,
  redactText,
  redactUrl,
} from "./connLog";

const mem = new Map<string, string>();
beforeEach(() => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
  mem.clear();
});

describe("the Connection log", () => {
  it("keeps host and path, never a query value", () => {
    expect(
      redactUrl("https://accounts.spotify.com/authorize?client_id=abc&code_challenge=XYZ&state=s3cr3t#frag"),
    ).toBe("accounts.spotify.com/authorize?client_id=…&code_challenge=…&state=…");
    expect(redactUrl("tdj://spotify-callback?code=AQB&state=1")).toBe(
      "tdj://spotify-callback?code=…&state=…",
    );
    expect(redactUrl("https://user:pw@api.spotify.com/v1/me")).toBe("api.spotify.com/v1/me");
  });
  it("removes bearer tokens, codes, refresh tokens and long opaque strings from text", () => {
    const t = redactText(
      'Authorization: Bearer BQD.abc-123 {"access_token":"AT-1","refresh_token":"RT-2"} code=AQBxx client_secret=zz',
    );
    for (const s of ["BQD.abc-123", "AT-1", "RT-2", "AQBxx", "zz"]) expect(t).not.toContain(s);
    expect(redactText(`x ${"a".repeat(60)} y`)).toBe("x … y");
  });
  it("reads the provider's own words", () => {
    expect(providerWords('{"error":"invalid_grant","error_description":"Invalid redirect URI"}')).toBe(
      "invalid_grant: Invalid redirect URI",
    );
    expect(providerWords('{"error":{"status":403,"message":"User not registered"}}')).toBe(
      "User not registered",
    );
    expect(providerWords("<html>")).toBe("");
  });
  it("stores redacted entries, at most the last 50", () => {
    for (let i = 0; i < CONN_LOG_MAX + 5; i++)
      logConn({ service: "spotify", step: `s${i}`, ok: true, target: "https://x.example/p?code=SECRET" });
    const log = readConnLog();
    expect(log).toHaveLength(CONN_LOG_MAX);
    expect(log[0]?.step).toBe("s5");
    expect(JSON.stringify(log)).not.toContain("SECRET");
    expect(formatConnLog(log)).toContain("x.example/p?code=…");
    clearConnLog();
    expect(readConnLog()).toEqual([]);
  });
});
