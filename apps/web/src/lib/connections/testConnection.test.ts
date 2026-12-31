import { describe, expect, it, vi } from "vitest";
import { en } from "@/lib/i18n/en";
import { tr } from "@/lib/i18n/tr";
import { CONN_LOG_KEY } from "./connLog";
import {
  mapLyrics,
  mapResponse,
  mapSession,
  outcomeMessage,
  runTest,
  TEST_URL,
  type TestCode,
  type TestDeps,
  testLyricsKey,
} from "./testConnection";

/** fakes put together at run time: nothing here has the shape of a real key */
const FAKE_KEY = ["AI", "za", "Fake", "0".repeat(31)].join("");
const TOKEN = ["tok", "en", "-", "fake"].join("");
const body = (o: unknown) => JSON.stringify(o);
const googleError = (reason: string, message = reason) =>
  body({ error: { code: 403, message, errors: [{ reason }], status: reason } });

describe("what a provider's answer means, in plain words", () => {
  it("Spotify: signed in, expired, not on the app's list, slow down", () => {
    expect(mapResponse("spotify", 200, body({ display_name: "Ana", id: "ana1" }))).toMatchObject({
      ok: true,
      name: "Ana",
    });
    expect(mapResponse("spotify", 200, body({ id: "ana1" })).name).toBe("ana1");
    expect(mapResponse("spotify", 401, "").code).toBe("expired");
    expect(mapResponse("spotify", 403, "User not registered in the Developer Dashboard").code).toBe(
      "not_listed",
    );
    expect(mapResponse("spotify", 429, "").code).toBe("rate_limited");
    expect(mapResponse("spotify", 503, "").code).toBe("down");
    expect(mapResponse("spotify", 0, "").code).toBe("offline");
  });

  it("YouTube: says which of the key's four problems it is", () => {
    expect(mapResponse("youtube", 200, body({ items: [] })).ok).toBe(true);
    expect(mapResponse("youtube", 400, googleError("badRequest", "API key not valid.")).code).toBe(
      "invalid_key",
    );
    expect(
      mapResponse(
        "youtube",
        403,
        googleError("accessNotConfigured", "YouTube Data API v3 has not been used in project 1"),
      ).code,
    ).toBe("api_off");
    expect(mapResponse("youtube", 403, googleError("API_KEY_HTTP_REFERRER_BLOCKED")).code).toBe(
      "key_restricted",
    );
    expect(mapResponse("youtube", 403, googleError("quotaExceeded")).code).toBe("quota");
    expect(mapResponse("youtube", 403, googleError("rateLimitExceeded")).code).toBe("rate_limited");
    expect(mapResponse("youtube", 404, "").code).toBe("no_key");
  });

  it("AI: a refused key, an unknown model, no credit, an organisation's key", () => {
    expect(mapResponse("ai", 200, body({ text: "ok" }))).toMatchObject({ ok: true });
    expect(mapResponse("ai", 200, body({ text: "ok", shared: true })).variant).toBe("shared");
    expect(mapResponse("ai", 401, body({ error: "invalid x-api-key" })).code).toBe("invalid_key");
    expect(mapResponse("ai", 404, body({ error: "model: nope does not exist" })).code).toBe("model");
    expect(mapResponse("ai", 400, body({ error: "Your credit balance is too low" })).code).toBe("no_credit");
    expect(mapResponse("ai", 429, body({ error: "rate limit" })).code).toBe("rate_limited");
    expect(mapResponse("ai", 400, body({ error: "key is not scoped to a workspace" })).code).toBe(
      "organisation",
    );
    expect(mapResponse("ai", 502, "").code).toBe("down");
  });

  it("Dropbox and Google Drive: who is signed in, or why not", () => {
    expect(mapResponse("dropbox", 200, body({ name: { display_name: "Ana D" } })).name).toBe("Ana D");
    expect(mapResponse("dropbox", 401, body({ error_summary: "expired_access_token/" })).code).toBe(
      "expired",
    );
    expect(mapResponse("dropbox", 401, body({ error_summary: "missing_scope/." })).code).toBe("scope");
    expect(mapResponse("google_drive", 200, body({ user: { displayName: "Ana G" } })).name).toBe("Ana G");
    expect(mapResponse("google_drive", 401, "").code).toBe("expired");
    expect(mapResponse("google_drive", 403, googleError("insufficientPermissions")).code).toBe("scope");
    expect(mapSession(200, body({ hosted: true, user: { name: "Ana" } }))).toMatchObject({
      ok: true,
      name: "Ana",
    });
    expect(mapSession(200, body({ hosted: true, user: null })).code).toBe("not_signed_in");
  });

  it("sync and the keyless services: they answer, or they do not", () => {
    // the sync server refuses a request without a space: that refusal is the server answering
    expect(mapResponse("sync", 400, "").ok).toBe(true);
    expect(mapResponse("sync", 503, "").code).toBe("down");
    expect(mapResponse("sync", 404, "").code).toBe("no_server");
    expect(mapResponse("deezer", 200, "{}").ok).toBe(true);
    expect(mapResponse("lrclib", 0, "").code).toBe("offline");
  });

  it("every outcome has its sentence in both languages", () => {
    const codes: TestCode[] = [
      "not_signed_in",
      "no_key",
      "expired",
      "invalid_key",
      "not_listed",
      "api_off",
      "key_restricted",
      "quota",
      "rate_limited",
      "no_credit",
      "model",
      "organisation",
      "scope",
      "no_server",
      "offline",
      "down",
      "unknown",
    ];
    for (const code of codes) {
      const m = outcomeMessage("spotify", { ok: false, code, status: 403 }, "Spotify");
      expect(m.key).toBe(`guide.test.fail.${code}`);
      expect(en[m.key], m.key).toBeTruthy();
      expect(tr[m.key], m.key).toBeTruthy();
    }
    for (const t of ["spotify", "youtube", "ai", "dropbox", "google_drive", "sync", "deezer"] as const) {
      const m = outcomeMessage(t, { ok: true, code: "ok", name: "Ana" }, "X");
      expect(en[m.key], m.key).toBeTruthy();
      expect(tr[m.key], m.key).toBeTruthy();
    }
    expect(outcomeMessage("youtube", { ok: true, code: "ok", variant: "server" }, "YouTube").key).toBe(
      "guide.test.ok.youtube_server",
    );
    // a status is said, a token or a key never is
    expect(outcomeMessage("dropbox", { ok: false, code: "down", status: 502 }, "Dropbox").vars).toEqual({
      label: "Dropbox",
      status: 502,
    });
  });
});

describe("the request itself: real, minimal, straight to the provider", () => {
  const deps = (f: ReturnType<typeof vi.fn>, over: Partial<TestDeps> = {}): TestDeps => ({
    app: false,
    fetch: f as unknown as typeof fetch,
    ...over,
  });
  const ok = (o: unknown = {}) =>
    vi.fn(async (_u: string, _i?: RequestInit) => new Response(body(o), { status: 200 }));

  it("Spotify: GET /v1/me with the token in the header, no cookies", async () => {
    const f = ok({ display_name: "Ana" });
    const o = await runTest("spotify", deps(f, { spotifyToken: () => TOKEN }));
    expect(o).toMatchObject({ ok: true, name: "Ana" });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(TEST_URL.spotify);
    expect(init.credentials).toBe("omit");
    expect((init.headers as Record<string, string>).authorization).toBe(`Bearer ${TOKEN}`);
    expect(url).not.toContain(TOKEN);
  });

  it("nothing to test with: says so and sends nothing", async () => {
    const f = ok();
    expect((await runTest("spotify", deps(f, { spotifyToken: () => null }))).code).toBe("not_signed_in");
    expect((await runTest("dropbox", deps(f, { ownAccess: async () => null }))).code).toBe("not_signed_in");
    expect(
      (
        await runTest(
          "ai",
          deps(f, {
            ai: () => ({ provider: "anthropic", key: "", model: "", workspace: "", shared: false }),
          }),
        )
      ).code,
    ).toBe("no_key");
    expect((await runTest("sync", deps(f, { syncServer: () => null }))).code).toBe("no_server");
    expect(f).not.toHaveBeenCalled();
  });

  it("YouTube: the DJ's key goes to Google only, on the cheapest call (1 unit)", async () => {
    const f = ok({ items: [] });
    const o = await runTest("youtube", deps(f, { youtubeKey: () => FAKE_KEY }));
    expect(o.ok).toBe(true);
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).host).toBe("www.googleapis.com");
    expect(new URL(url).pathname).toBe("/youtube/v3/videos");
    expect(new URL(url).searchParams.get("key")).toBe(FAKE_KEY);
    expect(init.credentials).toBe("omit");
    expect(f.mock.calls.every(([u]) => !String(u).startsWith("/api/"))).toBe(true);
  });

  it("YouTube in the apps: the native side asks with the Keychain's key; the page never has it", async () => {
    const f = ok();
    const invoke = vi.fn(async () => ({ status: 403, body: googleError("quotaExceeded") }));
    const o = await runTest("youtube", deps(f, { app: true, invoke, youtubeKey: () => "keychain" }));
    expect(o.code).toBe("quota");
    expect(invoke).toHaveBeenCalledWith("byo_youtube_search", { q: "tango" });
    expect(f).not.toHaveBeenCalled();
  });

  it("YouTube without a key of your own: the server's, when it has one", async () => {
    const o = await runTest("youtube", deps(ok({ videos: [] }), { youtubeKey: () => null }));
    expect(o).toMatchObject({ ok: true, variant: "server" });
    const none = vi.fn(async (_u: string, _i?: RequestInit) => new Response("{}", { status: 404 }));
    expect((await runTest("youtube", deps(none, { youtubeKey: () => null }))).code).toBe("no_key");
  });

  it("Dropbox and Drive: the device's own token straight to the provider; else the server's session", async () => {
    const f = ok({ name: { display_name: "Ana D" } });
    const o = await runTest("dropbox", deps(f, { ownAccess: async () => TOKEN }));
    expect(o.name).toBe("Ana D");
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(TEST_URL.dropbox);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("omit");
    const g = ok({ user: { emailAddress: "ana@example.org" } });
    expect((await runTest("google_drive", deps(g, { ownAccess: async () => TOKEN }))).name).toBe(
      "ana@example.org",
    );
    expect(String(g.mock.calls[0]?.[0])).toBe(TEST_URL.google_drive);
    const s = ok({ hosted: true, user: { name: "Ana S" } });
    const viaServer = await runTest(
      "dropbox",
      deps(s, { ownAccess: async () => null, serverSession: { dropbox: true, google: false } }),
    );
    expect(viaServer.name).toBe("Ana S");
    expect(String(s.mock.calls[0]?.[0])).toBe("/api/dropbox/me");
  });

  it("a network failure is said as one, never thrown", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit): Promise<Response> => {
      throw new TypeError("Failed to fetch");
    });
    expect((await runTest("deezer", deps(f))).code).toBe("offline");
    expect((await runTest("spotify", deps(f, { spotifyToken: () => TOKEN }))).code).toBe("offline");
  });

  it("sync asks the chosen server; MusicBrainz is asked through this app", async () => {
    const f = vi.fn(async (_u: string, _i?: RequestInit) => new Response("{}", { status: 400 }));
    expect((await runTest("sync", deps(f, { syncServer: () => "https://sync.example.org" }))).ok).toBe(true);
    expect(String(f.mock.calls[0]?.[0])).toBe("https://sync.example.org/api/sync");
    expect((await runTest("musicbrainz", deps(ok({ musicbrainz: true })))).ok).toBe(true);
    expect((await runTest("musicbrainz", deps(ok({ musicbrainz: false })))).code).toBe("down");
  });
});

describe("2026-12 (DJ round 2): every test is a step in the Connection log, redacted", () => {
  const mem = new Map<string, string>();
  const ls = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => mem.set(k, v),
    removeItem: (k: string) => mem.delete(k),
  };
  it("logs a failed YouTube test without the key", async () => {
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    mem.clear();
    const f = vi.fn(
      async () => new Response(googleError("API_KEY_INVALID", "API key not valid"), { status: 400 }),
    );
    const o = await runTest("youtube", {
      app: false,
      fetch: f as unknown as typeof fetch,
      youtubeKey: () => FAKE_KEY,
    });
    expect(o.code).toBe("invalid_key");
    const log = mem.get(CONN_LOG_KEY) ?? "";
    expect(log).toContain('"service":"youtube"');
    expect(log).toContain("invalid_key");
    expect(log).toContain('"ok":false');
    expect(log).not.toContain(FAKE_KEY);
  });
  it("lyrics keys: the test search's answer in plain words, logged as lyrics", async () => {
    expect(mapLyrics(200, body({ state: "ok" })).ok).toBe(true);
    expect(mapLyrics(200, body({ state: "none" })).ok).toBe(true);
    expect(mapLyrics(200, body({ state: "key" })).code).toBe("invalid_key");
    expect(mapLyrics(200, body({ state: "error" })).code).toBe("offline");
    expect(mapLyrics(0, "").code).toBe("offline");
    (globalThis as { localStorage?: unknown }).localStorage = ls;
    mem.clear();
    const f = vi.fn(async () => new Response(body({ state: "key" }), { status: 200 }));
    const o = await testLyricsKey("musixmatch", "fake-lyrics-key-0000", f as unknown as typeof fetch);
    expect(o.code).toBe("invalid_key");
    expect(mem.get(CONN_LOG_KEY) ?? "").toContain('"service":"lyrics"');
    expect(mem.get(CONN_LOG_KEY) ?? "").not.toContain("fake-lyrics-key-0000");
    expect((await testLyricsKey("genius", "", f as unknown as typeof fetch)).code).toBe("no_key");
    expect(f).toHaveBeenCalledTimes(1);
  });
});
