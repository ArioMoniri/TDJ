import { afterEach, describe, expect, it, vi } from "vitest";
import { isOwnYoutubePath, ownYoutubeRoute } from "./ownYoutube";

const ok = (j: unknown) =>
  new Response(JSON.stringify(j), { status: 200, headers: { "content-type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("YouTube on the device with the DJ's own Google client", () => {
  it("answers only the YouTube routes", () => {
    expect(isOwnYoutubePath("/api/google/youtube")).toBe(true);
    expect(isOwnYoutubePath("/api/google/youtube/import")).toBe(true);
    expect(isOwnYoutubePath("/api/google/drive")).toBe(false);
  });

  it("not signed in: 401, and nothing leaves the device", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const r = await ownYoutubeRoute("/api/google/youtube", "POST", JSON.stringify({ search: "Poema" }), null);
    expect(r.status).toBe(401);
    expect(f).not.toHaveBeenCalled();
  });

  it("a playlist: created, filled, every call to Google with the DJ's token only", async () => {
    const calls: Array<{ url: string; auth: string | null; method: string }> = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
      calls.push({ url, auth: new Headers(init.headers).get("authorization"), method: init.method ?? "GET" });
      if (url.includes("/youtube/v3/playlists")) return ok({ id: "PL1" });
      if (url.includes("/youtube/v3/search")) return ok({ items: [{ id: { videoId: "vid_1" } }] });
      return ok({});
    });
    const r = await ownYoutubeRoute(
      "/api/google/youtube",
      "POST",
      JSON.stringify({ queries: ["Poema Canaro"], name: "TDJ · Night", tandas: 1 }),
      "own-token",
    );
    const j = await r.json();
    expect(j).toMatchObject({ app: "youtube", id: "PL1", added: 1, created: true });
    expect(calls.every((c) => c.url.startsWith("https://www.googleapis.com/"))).toBe(true);
    expect(calls.every((c) => c.auth === "Bearer own-token")).toBe(true);
  });

  it("a token without the YouTube permission asks for it in Settings", async () => {
    vi.stubGlobal(
      "fetch",
      async () =>
        new Response(
          JSON.stringify({ error: { message: "Request had insufficient authentication scopes." } }),
          { status: 403 },
        ),
    );
    const r = await ownYoutubeRoute("/api/google/youtube/import", "GET", null, "own-token");
    expect(r.status).toBe(403);
    expect(await r.json()).toMatchObject({ error: "needs_scope", scope: "youtube" });
  });

  it("an import link that is not a playlist", async () => {
    const r = await ownYoutubeRoute(
      "/api/google/youtube/import",
      "POST",
      JSON.stringify({ link: "hello" }),
      "t",
    );
    expect(r.status).toBe(400);
  });
});
