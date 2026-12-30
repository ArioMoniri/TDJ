import { describe, expect, it } from "vitest";
import { appDeps } from "./deps";
import type { HostCalls, WireRequest, WireResponse } from "./host";
import { dispatch } from "./routes";
import { KEYCHAIN_KEY } from "./target";
import { nativeCommand } from "./workerFetch";

/**
 * 2026-12 "lyrics not working" (the Mac/iOS app): Musixmatch and Genius went to net_fetch, which refuses their hosts,
 * and their APIs answer no browser. They go to `lyrics_fetch` (src-tauri net.rs → lyrics_target), exact paths only,
 * with the Keychain's key in place of the page's mark; a failure of the app is "couldn't reach", never "key".
 */
describe("lyrics searches in the apps", () => {
  it("send the two exact searches to lyrics_fetch and everything else to net_fetch", () => {
    expect(
      nativeCommand("https://api.musixmatch.com/ws/1.1/matcher.lyrics.get?q_track=x&apikey=keychain%3A"),
    ).toBe("lyrics_fetch");
    expect(nativeCommand("https://api.genius.com/search?q=x")).toBe("lyrics_fetch");
    for (const u of [
      "https://api.genius.com/songs/1",
      "https://api.musixmatch.com/ws/1.1/track.search?q=x",
      "https://api.genius.com:444/search?q=x",
      "http://api.genius.com/search?q=x",
      "https://u:p@api.genius.com/search?q=x",
      "https://api.genius.com.evil.example/search",
      "https://api.deezer.com/search?q=x",
      "not a url",
    ])
      expect(nativeCommand(u), u).toBe("net_fetch");
  });

  const run = async (provider: string, answer: (r: WireRequest) => Promise<WireResponse>) => {
    const seen: WireRequest[] = [];
    const host = {
      fetch: async (r: WireRequest) => {
        seen.push(r);
        return answer(r);
      },
    } as unknown as HostCalls;
    const d = appDeps({} as never, host);
    const res = await dispatch(
      new Request("http://app.tdj.invalid/api/lyrics", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider, key: KEYCHAIN_KEY, title: "Malena", artist: "Troilo" }),
      }),
      d,
    );
    return { j: (await res.json()) as { state: string; hits?: unknown[] }, seen };
  };
  const fail = (message: string, status?: number) => async () => {
    throw { message, status };
  };

  it("sends only the Keychain mark from the page, never a key", async () => {
    const { seen } = await run("musixmatch", async () => ({ status: 200, headers: {}, body: "{}" }));
    expect(seen).toHaveLength(1);
    expect(nativeCommand(seen[0]!.url)).toBe("lyrics_fetch");
    expect(new URL(seen[0]!.url).searchParams.get("apikey")).toBe(KEYCHAIN_KEY);
    const g = await run("genius", async () => ({
      status: 200,
      headers: {},
      body: '{"response":{"hits":[]}}',
    }));
    expect(g.seen[0]!.headers?.authorization).toBe(`Bearer ${KEYCHAIN_KEY}`);
    expect(g.j.state).toBe("ok");
  });
  it("reads no connection or a timeout as couldn't reach, not as a rejected key", async () => {
    for (const p of ["musixmatch", "genius"]) {
      expect((await run(p, fail("Can't reach it.", 503))).j.state).toBe("error");
      expect((await run(p, fail("took too long", 504))).j.state).toBe("error");
      expect((await run(p, fail("The app does not contact that site.", 403))).j.state).toBe("error");
    }
  });
  it("reads no saved key, and the provider's own refusal, as the key", async () => {
    expect((await run("genius", fail("No Genius key saved.", 401))).j.state).toBe("key");
    expect((await run("genius", async () => ({ status: 401, headers: {}, body: "" }))).j.state).toBe("key");
    expect(
      (
        await run("musixmatch", async () => ({
          status: 200,
          headers: {},
          body: '{"message":{"header":{"status_code":401}}}',
        }))
      ).j.state,
    ).toBe("key");
  });
});
