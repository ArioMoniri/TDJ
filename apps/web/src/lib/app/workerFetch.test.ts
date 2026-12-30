import { describe, expect, it, vi } from "vitest";
import { appDeps } from "./deps";
import type { HostCalls } from "./host";
import { dispatch } from "./routes";
import { DeviceNetError, pageDirect, workerFetch } from "./workerFetch";

/**
 * 1.1.6 "Spotify did not let you in — Spotify said: The app does not contact that site.": the engine worker sent
 * /api/spotify/me's GET https://api.spotify.com/v1/me through the native client (net_fetch), whose allowlist has
 * Deezer, MusicBrainz, the Cover Art Archive and Discogs only; its own 403 was read as Spotify refusing the DJ.
 */
const nativeRefusal = { message: "The app does not contact that site.", status: 403 };

describe("the engine worker's fetch", () => {
  it("sends Spotify's Web API from the page, with the bearer token, never through net_fetch", async () => {
    const native = vi.fn(async () => {
      throw nativeRefusal;
    });
    const page = vi.fn(async () => new Response('{"id":"dj"}', { status: 200 }));
    const f = workerFetch(native, page as unknown as typeof fetch);
    const r = await f("https://api.spotify.com/v1/me", { headers: { authorization: "Bearer AT" } });
    expect(r.status).toBe(200);
    expect(native).not.toHaveBeenCalled();
    expect(page).toHaveBeenCalledWith("https://api.spotify.com/v1/me", {
      headers: { authorization: "Bearer AT" },
    });
  });
  it("keeps every other host on the native client", async () => {
    const native = vi.fn(async () => new Response("{}"));
    const page = vi.fn();
    await workerFetch(native, page as unknown as typeof fetch)("https://api.deezer.com/search?q=x");
    expect(native).toHaveBeenCalledOnce();
    expect(page).not.toHaveBeenCalled();
  });
  it("goes direct only for https Spotify API addresses without a port or credentials", () => {
    expect(pageDirect("https://api.spotify.com/v1/me")).toBe(true);
    expect(pageDirect("http://api.spotify.com/v1/me")).toBe(false);
    expect(pageDirect("https://api.spotify.com:8443/v1/me")).toBe(false);
    expect(pageDirect("https://u:p@api.spotify.com/v1/me")).toBe(false);
    expect(pageDirect("https://api.spotify.com.evil.example/v1/me")).toBe(false);
    expect(pageDirect("https://accounts.spotify.com/api/token")).toBe(false);
  });
});

describe("/api/spotify/me on the device", () => {
  const host = (fetchErr: unknown): HostCalls => ({
    fetch: async () => {
      throw fetchErr;
    },
    ask: async () => ({ text: "" }) as never,
    sql: async () => {
      throw new Error("no db");
    },
    spotify: {
      enabled: async () => true,
      access: async () => ({ access: "AT", expires: 4_102_444_800_000 }),
      logout: async () => {},
    },
    linked: async () => false,
    remote: async () => ({ status: 503, headers: {}, body: "" }),
  });
  const me = async (d: ReturnType<typeof appDeps>) =>
    (await dispatch(new Request("http://app.tdj.invalid/api/spotify/me"), d)).json();

  it("never calls T-DJ's own network refusal a Spotify refusal", async () => {
    const d = appDeps({} as never, host(nativeRefusal));
    const prev = globalThis.fetch;
    globalThis.fetch = workerFetch(d.fetch, prev);
    try {
      // the page fetch itself failing (offline): still ours, not Spotify's
      globalThis.fetch = workerFetch(d.fetch, (async () => {
        throw new TypeError("Load failed");
      }) as unknown as typeof fetch);
      const j = await me(d);
      expect(j.notListed).toBeUndefined();
      expect(j.unreachable).toBe(true);
      // and a native refusal of anything else surfaces as ours
      globalThis.fetch = ((u: string, i?: RequestInit) => d.fetch(u, i)) as typeof fetch;
      const k = await me(d);
      expect(k.notListed).toBeUndefined();
      expect(k.unreachable).toBe(true);
      expect(k.error).toMatch(/does not contact/);
    } finally {
      globalThis.fetch = prev;
    }
  });
  it("still reports Spotify's own Development Mode refusal as not listed", async () => {
    const d = appDeps({} as never, host(nativeRefusal));
    const prev = globalThis.fetch;
    globalThis.fetch = workerFetch(
      d.fetch,
      (async () =>
        new Response(
          '{"error":{"status":403,"message":"Check settings on developer.spotify.com/dashboard, the user may not be registered."}}',
          { status: 403 },
        )) as unknown as typeof fetch,
    );
    try {
      const j = await me(d);
      expect(j.notListed).toBe(true);
      expect(j.unreachable).toBeUndefined();
    } finally {
      globalThis.fetch = prev;
    }
  });
  it("wraps the native client's refusals as DeviceNetError", async () => {
    const d = appDeps({} as never, host(nativeRefusal));
    await expect(d.fetch("https://example.com/")).rejects.toBeInstanceOf(DeviceNetError);
  });
});
