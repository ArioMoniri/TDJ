import type { MsgKey } from "@/lib/i18n/en";
import type { Invoke } from "./byo";
import { logConn } from "./connLog";
import type { TestId } from "./guides";

/**
 * 2026-12 — "Test connection" for every guided setup (lib/connections/guides.ts): one real, minimal request to the
 * service itself, and its answer said in plain words: what is wrong and which step fixes it. The request goes from
 * this device straight to the provider (a key or a token never passes a TDJ server); a
 * sign-in the server keeps is asked of the server's own status route.
 *
 * `mapResponse` is pure (testConnection.test.ts pins every answer); `runTest` only fetches.
 */
export type TestCode =
  | "ok"
  | "not_signed_in"
  | "no_key"
  | "expired"
  | "invalid_key"
  | "not_listed"
  | "api_off"
  | "key_restricted"
  | "quota"
  | "rate_limited"
  | "no_credit"
  | "model"
  | "organisation"
  | "scope"
  | "no_server"
  | "offline"
  | "down"
  | "unknown";

export interface TestOutcome {
  ok: boolean;
  code: TestCode;
  /** the provider's HTTP status, when it answered */
  status?: number;
  /** who the service says is signed in (never a token or a key) */
  name?: string;
  /** which success sentence: the default of the test, or a variant (the server's key, the organiser's key) */
  variant?: "server" | "shared";
}

const fail = (code: TestCode, status?: number): TestOutcome => ({ ok: false, code, status });
const json = (body: string): Record<string, unknown> => {
  try {
    const j = JSON.parse(body);
    return j && typeof j === "object" ? (j as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};
const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : undefined);

/** A provider's answer to a test's request → what to tell the DJ. */
export function mapResponse(test: TestId, status: number, body: string): TestOutcome {
  const j = json(body);
  if (status === 0) return fail("offline");
  if (status >= 500) return fail("down", status);
  switch (test) {
    case "spotify": {
      if (status === 200) {
        const name = str(j.display_name) ?? str(j.id);
        return { ok: true, code: "ok", status, name };
      }
      if (status === 401) return fail("expired", status);
      // a Development Mode app admits only the people its owner listed
      if (status === 403) return fail("not_listed", status);
      if (status === 429) return fail("rate_limited", status);
      return fail("unknown", status);
    }
    case "youtube": {
      if (status === 200) return { ok: true, code: "ok", status };
      if (/quotaExceeded|dailyLimitExceeded/i.test(body)) return fail("quota", status);
      if (/rateLimitExceeded|userRateLimitExceeded/i.test(body) || status === 429)
        return fail("rate_limited", status);
      if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project|is disabled/i.test(body))
        return fail("api_off", status);
      if (/API_KEY_[A-Z_]*BLOCKED|REFERRER_BLOCKED|ipRefererBlocked|IP_ADDRESS_BLOCKED|referer/i.test(body))
        return fail("key_restricted", status);
      if (/API key not valid|keyInvalid|API_KEY_INVALID|badRequest/i.test(body) || status === 400)
        return fail("invalid_key", status);
      if (status === 401 || status === 403) return fail("invalid_key", status);
      if (status === 404) return fail("no_key", status);
      return fail("unknown", status);
    }
    case "ai": {
      const text = str(j.error) ?? "";
      if (status === 200) return { ok: true, code: "ok", status, variant: j.shared ? "shared" : undefined };
      if (/not scoped to a workspace|anthropic-workspace-id/i.test(text)) return fail("organisation", status);
      if (/credit|billing|insufficient|payment/i.test(text)) return fail("no_credit", status);
      if (
        status === 401 ||
        status === 403 ||
        /invalid x-api-key|authentication|unauthori[sz]ed|invalid api key/i.test(text)
      )
        return fail("invalid_key", status);
      if (status === 404 || /model.*not (found|exist)|does not exist/i.test(text))
        return fail("model", status);
      if (status === 429) return fail(/quota/i.test(text) ? "quota" : "rate_limited", status);
      return fail("unknown", status);
    }
    case "dropbox": {
      if (status === 200) {
        const n = j.name as { display_name?: unknown } | undefined;
        return { ok: true, code: "ok", status, name: str(n?.display_name) ?? str(j.email) };
      }
      if (status === 401) return fail(/missing_scope/i.test(body) ? "scope" : "expired", status);
      if (status === 429) return fail("rate_limited", status);
      return fail("unknown", status);
    }
    case "google_drive": {
      if (status === 200) {
        const u = j.user as { displayName?: unknown; emailAddress?: unknown } | undefined;
        return { ok: true, code: "ok", status, name: str(u?.displayName) ?? str(u?.emailAddress) };
      }
      if (status === 401) return fail("expired", status);
      if (/accessNotConfigured|SERVICE_DISABLED|has not been used in project/i.test(body))
        return fail("scope", status);
      if (status === 403) return fail(/rateLimit|quota/i.test(body) ? "rate_limited" : "scope", status);
      if (status === 429) return fail("rate_limited", status);
      return fail("unknown", status);
    }
    case "sync":
      // any answer below 500 is the sync server speaking (it refuses a request without a space, as it should)
      return status === 404 ? fail("no_server", status) : { ok: true, code: "ok", status };
    default:
      // the keyless services: they answer, or they do not
      if (status === 200) return { ok: true, code: "ok", status };
      if (status === 429) return fail("rate_limited", status);
      return fail("unknown", status);
  }
}

/** A server-kept sign-in's status answer (`/api/<provider>/me`): `{ hosted, user }`. */
export function mapSession(status: number, body: string): TestOutcome {
  if (status === 0) return fail("offline");
  if (status >= 500) return fail("down", status);
  const u = json(body).user as { name?: unknown } | null | undefined;
  return u ? { ok: true, code: "ok", status, name: str(u.name) } : fail("not_signed_in", status);
}

/** The sentence for an outcome: its dictionary key and what fills it. */
export function outcomeMessage(
  test: TestId,
  o: TestOutcome,
  label: string,
): { key: MsgKey; vars: Record<string, string | number> } {
  if (!o.ok)
    return {
      key: `guide.test.fail.${o.code as Exclude<TestCode, "ok">}`,
      vars: { label, status: o.status ?? 0 },
    };
  const name = o.name ?? label;
  if (test === "deezer" || test === "musicbrainz" || test === "lrclib")
    return { key: "guide.test.ok.keyless", vars: { label } };
  if (test === "youtube" && o.variant === "server") return { key: "guide.test.ok.youtube_server", vars: {} };
  if (test === "ai" && o.variant === "shared") return { key: "guide.test.ok.ai_shared", vars: {} };
  return { key: `guide.test.ok.${test}`, vars: { name, label } };
}

/* ---------- the requests ---------- */

export const TEST_URL = {
  spotify: "https://api.spotify.com/v1/me",
  /** one video's id by a key: 1 unit of the day's 10,000 (a search would cost 100) */
  youtube: "https://www.googleapis.com/youtube/v3/videos?part=id&id=jNQXAC9IVRw",
  dropbox: "https://api.dropboxapi.com/2/users/get_current_account",
  google_drive: "https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)",
  deezer: "https://api.deezer.com/infos",
  lrclib: "https://lrclib.net/api/search?q=poema",
} as const;

export interface TestDeps {
  app: boolean;
  fetch: typeof fetch;
  invoke?: Invoke;
  /** Spotify's access token on this device (the server's session, the build's or the DJ's own app) */
  spotifyToken?: () => string | null;
  /** the DJ's YouTube key: the key itself (web), `"keychain"` (apps: the native side holds it) or none */
  youtubeKey?: () => string | "keychain" | null;
  /** an access token of the device's own Dropbox / Google sign-in (lib/connections/ownOAuth.ts ownAccess) */
  ownAccess?: (provider: "dropbox" | "google") => Promise<string | null>;
  /** the sign-in is kept by the server (its own Dropbox / Google app) */
  serverSession?: { dropbox: boolean; google: boolean };
  /** the model key in use, as Settings → AI sends it */
  ai?: () => { provider: string; key: string; model: string; workspace: string; shared: boolean };
  /** the sync server's address ("" = this site; null = none) */
  syncServer?: () => string | null;
}

async function ask(
  f: typeof fetch,
  url: string,
  init: RequestInit = {},
): Promise<{ status: number; body: string }> {
  try {
    const r = await f(url, { cache: "no-store", ...init });
    return { status: r.status, body: await r.text().catch(() => "") };
  } catch {
    return { status: 0, body: "" };
  }
}
const direct = (token: string, init: RequestInit = {}): RequestInit => ({
  ...init,
  // straight to the provider: no cookies, no referrer, the token in the header only
  credentials: "omit",
  referrerPolicy: "no-referrer",
  headers: { ...(init.headers as Record<string, string> | undefined), authorization: `Bearer ${token}` },
});

/** where each test asks, for the Connection log (no key, no token: connLog redacts any query value too) */
const LOG_TARGET: Partial<Record<TestId, string>> = {
  ...TEST_URL,
  ai: "/api/ai/review",
  sync: "/api/sync",
  musicbrainz: "/api/resolve",
};
/** the Connection log's service name of a test (Google's sign-in, Drive and YouTube's key share "google"/"youtube") */
const LOG_SERVICE: Partial<Record<TestId, string>> = { google_drive: "google" };

/**
 * Runs one test and writes its step in the Connection log (lib/connections/connLog.ts, redacted, this device only).
 * Never throws: a network failure is the `offline` outcome.
 */
export async function runTest(test: TestId, d: TestDeps): Promise<TestOutcome> {
  const o = await runTestOnly(test, d);
  logConn({
    service: LOG_SERVICE[test] ?? test,
    step: "test connection",
    target: LOG_TARGET[test],
    status: o.status,
    ok: o.ok,
    layer: o.code === "offline" ? "network" : o.status !== undefined ? "provider" : "app",
    detail: o.ok ? (o.variant ? `ok (${o.variant})` : "ok") : o.code,
  });
  return o;
}

async function runTestOnly(test: TestId, d: TestDeps): Promise<TestOutcome> {
  switch (test) {
    case "spotify": {
      const token = d.spotifyToken?.() ?? null;
      if (!token) return fail("not_signed_in");
      const r = await ask(d.fetch, TEST_URL.spotify, direct(token));
      return mapResponse("spotify", r.status, r.body);
    }
    case "youtube": {
      const key = d.youtubeKey?.() ?? null;
      if (key === "keychain") {
        // the apps: the key never comes back to the page; the native side asks YouTube with it
        try {
          const w = (await d.invoke?.("byo_youtube_search", { q: "tango" })) as
            | { status: number; body: string }
            | undefined;
          return w ? mapResponse("youtube", w.status, w.body) : fail("no_key");
        } catch (e) {
          return (e as { status?: number })?.status === 401 ? fail("no_key") : fail("offline");
        }
      }
      if (key) {
        const r = await ask(d.fetch, `${TEST_URL.youtube}&key=${encodeURIComponent(key)}`, {
          credentials: "omit",
          referrerPolicy: "strict-origin",
        });
        return mapResponse("youtube", r.status, r.body);
      }
      // no key of the DJ's: the server's key, when it has one
      const r = await ask(d.fetch, "/api/youtube/search?q=tango");
      const o = mapResponse("youtube", r.status, r.body);
      return o.ok ? { ...o, variant: "server" } : r.status === 404 || r.status === 401 ? fail("no_key") : o;
    }
    case "ai": {
      const ai = d.ai?.();
      if (!ai || (!ai.key && !ai.shared)) return fail("no_key");
      const r = await ask(d.fetch, "/api/ai/review", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-ai-provider": ai.provider,
          "x-ai-key": ai.key,
          "x-ai-model": ai.model,
          "x-ai-workspace": ai.workspace,
        },
        body: JSON.stringify({ test: true }),
      });
      return mapResponse("ai", r.status, r.body);
    }
    case "dropbox":
    case "google_drive": {
      const provider = test === "dropbox" ? "dropbox" : "google";
      const token = (await d.ownAccess?.(provider)) ?? null;
      if (token) {
        const r =
          test === "dropbox"
            ? await ask(
                d.fetch,
                TEST_URL.dropbox,
                direct(token, {
                  method: "POST",
                  headers: { "content-type": "application/json" },
                  body: "null",
                }),
              )
            : await ask(d.fetch, TEST_URL.google_drive, direct(token));
        return mapResponse(test, r.status, r.body);
      }
      if (d.serverSession?.[provider]) {
        const r = await ask(d.fetch, `/api/${provider}/me`);
        return mapSession(r.status, r.body);
      }
      return fail("not_signed_in");
    }
    case "sync": {
      const base = d.syncServer?.() ?? null;
      if (base === null) return fail("no_server");
      const r = await ask(d.fetch, `${base}/api/sync`, { credentials: "omit" });
      return mapResponse("sync", r.status, r.body);
    }
    case "musicbrainz": {
      const r = await ask(d.fetch, "/api/resolve");
      if (r.status === 200 && json(r.body).musicbrainz !== true) return fail("down", 503);
      return mapResponse("musicbrainz", r.status, r.body);
    }
    default: {
      const r = await ask(d.fetch, TEST_URL[test], { credentials: "omit" });
      return mapResponse(test, r.status, r.body);
    }
  }
}

/* ---------- the lyrics keys (Settings → Connections → Lyrics) ---------- */

/** The answer of POST /api/lyrics (lib/api/lyrics.ts) to the test search → what to tell the DJ. */
export function mapLyrics(status: number, body: string): TestOutcome {
  if (status === 0) return fail("offline");
  if (status >= 500) return fail("down", status);
  const state = json(body).state;
  // "none": the key works, the test song simply has no match there
  if (status === 200 && (state === "ok" || state === "none")) return { ok: true, code: "ok", status };
  if (state === "key") return fail("invalid_key", status);
  if (state === "error") return fail("offline", status);
  return fail("unknown", status);
}

/**
 * "Test connection" of a lyrics key: one search for a well-known tango with the DJ's key, as a real search makes it
 * (the key travels with that one request only; in the apps the native side puts the Keychain's key in). Logged in
 * the Connection log as "lyrics". Never throws.
 */
export async function testLyricsKey(
  provider: "musixmatch" | "genius",
  key: string,
  f: typeof fetch,
): Promise<TestOutcome> {
  if (!key) return fail("no_key");
  const r = await ask(f, "/api/lyrics", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ provider, key, title: "La Cumparsita", artist: "Juan D'Arienzo" }),
  });
  const o = mapLyrics(r.status, r.body);
  logConn({
    service: "lyrics",
    step: `test connection (${provider})`,
    target: "/api/lyrics",
    status: o.status,
    ok: o.ok,
    layer: o.code === "offline" ? "network" : "provider",
    detail: o.ok ? "ok" : o.code,
  });
  return o;
}
