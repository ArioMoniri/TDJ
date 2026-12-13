import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 2026-12: the bring-your-own Client ID token is renewed in one place (lib/spotify.ts `freshByoToken`), by one
 * request at a time, and only Spotify's own `invalid_grant` ends the sign-in: a lost connection, a 5xx or any other
 * 400 leaves the token where it is.
 */
const mem = new Map<string, string>();
const g = globalThis as unknown as Record<string, unknown>;
g.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null,
  get length() {
    return mem.size;
  },
};

const { freshByoToken, refresh, SpotifyAuthRejected } = await import("./spotify");
const { grantGone } = await import("./providerApi");
const { useStore } = await import("./store");

const TOKEN_URL = "https://accounts.spotify.com/api/token";
const json = (status: number, v: unknown) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

/** the token endpoint answered by `answer(n)`; counts the refreshes and the refresh tokens they used */
function tokenEndpoint(answer: (n: number) => Response | Promise<Response>) {
  const used: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: RequestInfo | URL, init: RequestInit = {}) => {
      if (String(url) !== TOKEN_URL) return json(404, {});
      used.push((init.body as URLSearchParams).get("refresh_token") ?? "");
      return answer(used.length);
    }),
  );
  return used;
}
const stale = () => ({
  access: "old-access",
  refresh: "refresh-1",
  expires: Date.now() - 1000,
  scope: "playlist-modify-private ugc-image-upload",
});

beforeEach(() => {
  mem.clear();
  useStore.setState((s) => ({
    spotifyToken: stale(),
    settings: { ...s.settings, spotifyClientId: "my-client-id" },
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("what ends a grant (lib/providerApi.ts grantGone)", () => {
  it("only the token endpoint's invalid_grant", () => {
    expect(
      grantGone(400, JSON.stringify({ error: "invalid_grant", error_description: "Refresh token revoked" })),
    ).toBe(true);
    expect(grantGone(400, JSON.stringify({ error: "invalid_request" }))).toBe(false);
    expect(grantGone(400, JSON.stringify({ error: "invalid_client" }))).toBe(false);
    expect(grantGone(400, "<html>Bad Request</html>")).toBe(false);
    expect(grantGone(400, "")).toBe(false);
    expect(grantGone(500, JSON.stringify({ error: "invalid_grant" }))).toBe(false);
    expect(grantGone(503, "")).toBe(false);
    expect(grantGone(429, "")).toBe(false);
  });
});

describe("the own-Client-ID token is renewed once, and kept through a lost connection", () => {
  it("a token that is still good is handed back without a request", async () => {
    const used = tokenEndpoint(() => json(200, {}));
    const good = { ...stale(), expires: Date.now() + 3_600_000 };
    useStore.setState({ spotifyToken: good });
    expect(await freshByoToken()).toEqual({ ok: true, token: good });
    expect(used).toHaveLength(0);
  });

  it("the export and the playlist sync asking at once make one refresh, and both get its token", async () => {
    const used = tokenEndpoint(async () => {
      await new Promise((r) => setTimeout(r, 5));
      // Spotify rotates the refresh token: a second request with the old one would be refused
      return json(200, { access_token: "new-access", refresh_token: "refresh-2", expires_in: 3600 });
    });
    const [a, b] = await Promise.all([freshByoToken(), freshByoToken()]);
    expect(used).toEqual(["refresh-1"]);
    expect(a).toMatchObject({ ok: true, token: { access: "new-access", refresh: "refresh-2" } });
    expect(b).toEqual(a);
    const kept = useStore.getState().spotifyToken!;
    expect(kept).toMatchObject({ access: "new-access", refresh: "refresh-2" });
    // the granted scopes are not lost with the renewal (the playlist cover reads them)
    expect(kept.scope).toBe("playlist-modify-private ugc-image-upload");
    // the next one that is needed is a new request
    useStore.setState({ spotifyToken: { ...kept, expires: Date.now() - 1 } });
    await freshByoToken();
    expect(used).toEqual(["refresh-1", "refresh-2"]);
  });

  it("no network: the token stays and nobody is signed out", async () => {
    tokenEndpoint(() => {
      throw new TypeError("Failed to fetch");
    });
    expect(await freshByoToken()).toEqual({ ok: false, reason: "offline" });
    expect(useStore.getState().spotifyToken).toMatchObject({ refresh: "refresh-1" });
  });

  it("a 5xx, a 429 and a 400 that is not invalid_grant: the token stays", async () => {
    for (const r of [
      () => json(503, { error: "server_error" }),
      () => json(429, {}),
      () => json(400, { error: "invalid_request" }),
      () => new Response("<html>bad gateway</html>", { status: 502 }),
    ]) {
      tokenEndpoint(r);
      expect(await freshByoToken()).toEqual({ ok: false, reason: "offline" });
      expect(useStore.getState().spotifyToken).toMatchObject({ refresh: "refresh-1" });
    }
  });

  it("invalid_grant: the sign-in is over, the token is dropped", async () => {
    tokenEndpoint(() => json(400, { error: "invalid_grant", error_description: "Refresh token revoked" }));
    await expect(refresh("my-client-id", "refresh-1")).rejects.toBeInstanceOf(SpotifyAuthRejected);
    expect(await freshByoToken()).toEqual({ ok: false, reason: "rejected" });
    expect(useStore.getState().spotifyToken).toBeNull();
  });

  it("a sign-out while the refresh was on its way is not undone, and a newer sign-in is not dropped", async () => {
    tokenEndpoint(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return json(200, { access_token: "new-access", refresh_token: "refresh-2", expires_in: 3600 });
    });
    const p = freshByoToken();
    useStore.setState({ spotifyToken: null });
    await p;
    expect(useStore.getState().spotifyToken).toBeNull();

    useStore.setState({ spotifyToken: stale() });
    tokenEndpoint(async () => {
      await new Promise((r) => setTimeout(r, 5));
      return json(400, { error: "invalid_grant" });
    });
    const q = freshByoToken();
    const again = { access: "signed-in-again", refresh: "refresh-9", expires: Date.now() + 3_600_000 };
    useStore.setState({ spotifyToken: again });
    await q;
    expect(useStore.getState().spotifyToken).toEqual(again);
  });

  it("no token or no Client ID: signed out, nothing asked", async () => {
    const used = tokenEndpoint(() => json(200, {}));
    useStore.setState({ spotifyToken: null });
    expect(await freshByoToken()).toEqual({ ok: false, reason: "signed-out" });
    expect(used).toHaveLength(0);
  });
});
