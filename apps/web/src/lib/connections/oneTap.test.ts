import { beforeEach, describe, expect, it, vi } from "vitest";
import { builtInClientId } from "./builtIn";
import { type KeyValueStorage, ownClientId, readByo, saveOwnClientId, setByoStorage, writeByo } from "./byo";
import { DRIVE_SCOPE } from "./guides";
import { beginOwnLogin, finishOwnLogin, type OwnDeps, ownAccess, ownDisconnect } from "./ownOAuth";

/**
 * One-tap Dropbox and Google Drive with the Client ID a build ships with: Authorization Code + PKCE from the device,
 * a public client. Never a client secret, never a server. Fakes are put together at run time.
 */
const DROPBOX_ID = ["appkey", "fake", "12345"].join("");
const OTHER_DROPBOX_ID = ["otherkey", "fake", "123"].join("");
const GOOGLE_ID = `${"1234567890"}-${"abcdefgh".repeat(2)}.apps.googleusercontent.com`;
const BUNDLE = "com.example.tdj";

function memory(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}
const tokenJson = (extra: Record<string, unknown> = {}) =>
  new Response(JSON.stringify({ access_token: "at-1", expires_in: 14400, refresh_token: "rt-1", ...extra }), {
    status: 200,
  });

let session: ReturnType<typeof memory>;
beforeEach(() => {
  setByoStorage(memory());
  session = memory();
});

const web = (over: Partial<OwnDeps> = {}): OwnDeps & { opened: string[] } => {
  const opened: string[] = [];
  return {
    app: false,
    fetch: vi.fn(async () => tokenJson()) as unknown as typeof fetch,
    assign: (u) => void opened.push(u),
    session,
    origin: "https://tdj.example.org",
    builtIn: { dropbox: DROPBOX_ID, google: "" },
    opened,
    ...over,
  };
};
const app = (
  over: Partial<OwnDeps> = {},
): OwnDeps & { opened: string[]; calls: Array<[string, unknown]> } => {
  const opened: string[] = [];
  const calls: Array<[string, unknown]> = [];
  return {
    app: true,
    fetch: vi.fn() as unknown as typeof fetch,
    invoke: async (cmd, args) => {
      calls.push([cmd, args]);
      if (cmd === "byo_google_redirect") return `${BUNDLE}:/oauth2redirect`;
      if (cmd === "byo_oauth_exchange") return { access: "at-app", expires: 9e12 };
      return null;
    },
    openExternal: async (u) => void opened.push(u),
    session,
    builtIn: { dropbox: DROPBOX_ID, google: GOOGLE_ID },
    opened,
    calls,
    ...over,
  };
};
const bodyOf = (f: typeof fetch) =>
  new URLSearchParams(String((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]?.body));

describe("the Client IDs a build ships with", () => {
  it("are read from the build's public variables and checked by shape", () => {
    expect(builtInClientId("dropbox", { dropbox: DROPBOX_ID })).toBe(DROPBOX_ID);
    expect(builtInClientId("google", { google: GOOGLE_ID })).toBe(GOOGLE_ID);
    expect(builtInClientId("dropbox", { dropbox: "not a key" })).toBe("");
    expect(builtInClientId("google", { google: DROPBOX_ID })).toBe("");
    expect(builtInClientId("dropbox", {})).toBe("");
  });
  it("the DJ's own ID wins over the build's", () => {
    expect(ownClientId("dropbox")).toBe("");
    saveOwnClientId("dropbox", OTHER_DROPBOX_ID);
    expect(ownClientId("dropbox")).toBe(OTHER_DROPBOX_ID);
  });
});

describe("Dropbox one tap on the web: PKCE begin and finish", () => {
  it("begin: the build's Client ID, S256, this site's callback, offline access, no secret", async () => {
    const d = web();
    expect(await beginOwnLogin("dropbox", d)).toBe("left");
    const u = new URL(d.opened[0] as string);
    expect(u.origin + u.pathname).toBe("https://www.dropbox.com/oauth2/authorize");
    expect(u.searchParams.get("client_id")).toBe(DROPBOX_ID);
    expect(u.searchParams.get("response_type")).toBe("code");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("code_challenge")).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(u.searchParams.get("redirect_uri")).toBe("https://tdj.example.org/connections/callback");
    expect(u.searchParams.get("token_access_type")).toBe("offline");
    expect(u.search).not.toMatch(/secret/i);
    // the verifier stays on this device and is never in the link
    const pending = JSON.parse([...session.data.values()][0] as string);
    expect(pending.verifier).toMatch(/^[A-Za-z0-9._~-]{43,128}$/);
    expect(u.search).not.toContain(pending.verifier);
  });

  it("finish: the code and the verifier go straight to Dropbox; never a client_secret", async () => {
    const d = web();
    await beginOwnLogin("dropbox", d);
    const state = new URL(d.opened[0] as string).searchParams.get("state");
    const r = await finishOwnLogin({ query: `?code=code-12345678&state=${state}` }, d);
    expect(r).toEqual({ ok: true, provider: "dropbox", next: "/settings" });
    const call = (d.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(call?.[0]).toBe("https://api.dropboxapi.com/oauth2/token");
    expect(call?.[1]?.credentials).toBe("omit");
    const body = bodyOf(d.fetch);
    expect([...body.keys()].sort()).toEqual([
      "client_id",
      "code",
      "code_verifier",
      "grant_type",
      "redirect_uri",
    ]);
    expect(body.get("client_id")).toBe(DROPBOX_ID);
    expect(body.has("client_secret")).toBe(false);
    expect(readByo().dropbox).toMatchObject({ clientId: DROPBOX_ID, connected: true, builtIn: true });
    // signed in with the build's ID: the DJ has no ID of their own
    expect(ownClientId("dropbox")).toBe("");
  });

  it("a forged state is rejected before anything is sent", async () => {
    const d = web();
    await beginOwnLogin("dropbox", d);
    const r = await finishOwnLogin({ query: "?code=code-12345678&state=forged" }, d);
    expect(r).toEqual({ ok: false, error: "state" });
    expect(d.fetch).not.toHaveBeenCalled();
    expect(readByo().dropbox).toBeUndefined();
    // a callback nobody started
    session.data.clear();
    expect(await finishOwnLogin({ query: "?code=code-12345678&state=x" }, d)).toEqual({
      ok: false,
      error: "not_started",
    });
  });

  it("a refresh sends the Client ID alone; a refused one signs out without leaving the build's ID behind", async () => {
    writeByo({
      dropbox: { clientId: DROPBOX_ID, builtIn: true, connected: true, refresh: "rt-1", expires: 1 },
    });
    const ok = web();
    expect(await ownAccess("dropbox", ok)).toBe("at-1");
    const body = bodyOf(ok.fetch);
    expect([...body.keys()].sort()).toEqual(["client_id", "grant_type", "refresh_token"]);
    writeByo({
      dropbox: { clientId: DROPBOX_ID, builtIn: true, connected: true, refresh: "rt-1", expires: 1 },
    });
    const refused = web({ fetch: vi.fn(async () => new Response("{}", { status: 400 })) as never });
    expect(await ownAccess("dropbox", refused)).toBeNull();
    expect(readByo().dropbox).toBeUndefined();
  });

  it("no Client ID in the build and none of the DJ's: nothing opens", async () => {
    const d = web({ builtIn: { dropbox: "", google: "" } });
    expect(await beginOwnLogin("dropbox", d)).toBe("no_client");
    expect(d.opened).toEqual([]);
  });

  it("the DJ's own app key is used instead of the build's", async () => {
    saveOwnClientId("dropbox", OTHER_DROPBOX_ID);
    const d = web();
    await beginOwnLogin("dropbox", d);
    expect(new URL(d.opened[0] as string).searchParams.get("client_id")).toBe(OTHER_DROPBOX_ID);
  });

  it("signing out of the build's sign-in leaves nothing; of the DJ's own app, the app key", async () => {
    writeByo({ dropbox: { clientId: DROPBOX_ID, builtIn: true, connected: true, refresh: "rt-1" } });
    await ownDisconnect("dropbox", web());
    expect(readByo().dropbox).toBeUndefined();
    writeByo({ dropbox: { clientId: OTHER_DROPBOX_ID, connected: true, refresh: "rt-1" } });
    await ownDisconnect("dropbox", web());
    expect(readByo().dropbox).toEqual({ clientId: OTHER_DROPBOX_ID });
  });
});

describe("Dropbox one tap in the apps: the code is pasted", () => {
  it("begin has no redirect (Dropbox shows the code); finish hands the code to the native exchange", async () => {
    const d = app();
    expect(await beginOwnLogin("dropbox", d)).toBe("paste");
    const u = new URL(d.opened[0] as string);
    expect(u.searchParams.get("client_id")).toBe(DROPBOX_ID);
    expect(u.searchParams.has("redirect_uri")).toBe(false);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    const r = await finishOwnLogin({ code: " pasted-code-1234 " }, d);
    expect(r.ok).toBe(true);
    const [cmd, args] = d.calls.find(([c]) => c === "byo_oauth_exchange") as [string, { form: string }];
    expect(cmd).toBe("byo_oauth_exchange");
    const form = new URLSearchParams(args.form);
    expect(form.get("code")).toBe("pasted-code-1234");
    expect(form.has("client_secret")).toBe(false);
    expect(form.has("redirect_uri")).toBe(false);
    // the refresh token stays in the Keychain: the page keeps none
    expect(readByo().dropbox?.refresh).toBeUndefined();
    expect(d.fetch).not.toHaveBeenCalled();
  });
});

describe("Google Drive one tap in the apps: PKCE begin and finish", () => {
  it("begin: the build's iOS client, drive.file only, the app's own redirect, no secret", async () => {
    const d = app();
    expect(await beginOwnLogin("google", d)).toBe("wait");
    const u = new URL(d.opened[0] as string);
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("client_id")).toBe(GOOGLE_ID);
    expect(u.searchParams.get("scope")).toBe(DRIVE_SCOPE);
    expect(u.searchParams.get("redirect_uri")).toBe(`${BUNDLE}:/oauth2redirect`);
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.search).not.toMatch(/secret/i);
  });

  it("finish: a forged state is rejected; the right one is exchanged natively without a secret", async () => {
    const d = app();
    await beginOwnLogin("google", d);
    const state = new URL(d.opened[0] as string).searchParams.get("state");
    expect(await finishOwnLogin({ query: "?code=4%2F0Acode-1234&state=forged" }, d)).toEqual({
      ok: false,
      error: "state",
    });
    expect(d.calls.some(([c]) => c === "byo_oauth_exchange")).toBe(false);
    const r = await finishOwnLogin({ query: `?code=4%2F0Acode-1234&state=${state}` }, d);
    expect(r).toEqual({ ok: true, provider: "google", next: "/settings" });
    const [, args] = d.calls.find(([c]) => c === "byo_oauth_exchange") as [
      string,
      { form: string; clientId: string; provider: string },
    ];
    expect(args.provider).toBe("google");
    expect(args.clientId).toBe(GOOGLE_ID);
    const form = new URLSearchParams(args.form);
    expect([...form.keys()].sort()).toEqual([
      "client_id",
      "code",
      "code_verifier",
      "grant_type",
      "redirect_uri",
    ]);
    expect(form.has("client_secret")).toBe(false);
    expect(readByo().google).toMatchObject({ clientId: GOOGLE_ID, connected: true, builtIn: true });
  });

  it("YouTube is asked for only when the DJ allows it, and remembered after the sign-in", async () => {
    const d = app();
    expect(await beginOwnLogin("google", d, "/settings", { youtube: true })).toBe("wait");
    const u = new URL(d.opened[0] as string);
    expect(u.searchParams.get("scope")).toBe(`${DRIVE_SCOPE} https://www.googleapis.com/auth/youtube`);
    const state = u.searchParams.get("state");
    await finishOwnLogin({ query: `?code=4%2F0Acode-1234&state=${state}` }, d);
    expect(readByo().google).toMatchObject({ connected: true, youtube: true });
  });

  it("a refusal at Google does not sign in", async () => {
    const d = app();
    await beginOwnLogin("google", d);
    const state = new URL(d.opened[0] as string).searchParams.get("state");
    expect(await finishOwnLogin({ query: `?error=access_denied&state=${state}` }, d)).toEqual({
      ok: false,
      provider: "google",
      error: "denied",
    });
    expect(readByo().google).toBeUndefined();
  });

  it("the web has no Google one tap: Google's web clients need a secret a browser cannot keep", async () => {
    const d = web({ builtIn: { dropbox: DROPBOX_ID, google: GOOGLE_ID } });
    expect(await beginOwnLogin("google", d)).toBe("no_client");
    expect(d.opened).toEqual([]);
  });
});
