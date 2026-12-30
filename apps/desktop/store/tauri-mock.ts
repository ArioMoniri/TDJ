/**
 * The native side of the app, mocked for a browser on Linux: what src-tauri answers to the bundled UI's
 * `__TAURI_INTERNALS__.invoke` calls. SQLite is real (node:sqlite, the same SQL tauri-plugin-sql runs), the Keychain
 * is a map, and the network commands answer from canned Deezer/MusicBrainz data, so nothing leaves this machine.
 * Used by the store screenshots (capture.ts) and the standalone check (standalone.ts).
 */
import { DatabaseSync } from "node:sqlite";
import type { BrowserContext } from "playwright";
import { type ICloudDrive, icloudCommand, newDrive } from "./icloud-mock";

export interface MockOptions {
  platform: "macos" | "ipados";
  /** SQLite file (kept across page loads, as the app's data folder is); ":memory:" for one load */
  dbPath?: string;
  /** a TDJ server the DJ linked under Settings → Connections (store captures of Rooms): its name, and where the
   * page sends the linked-server requests (a URL the capture answers with ctx.route) */
  linked?: { server: string; apiBase: string };
  /** the iCloud Drive this device is signed in to (share one between two mocks: one account); default its own */
  icloud?: ICloudDrive;
  /** the Developer ID DMG: no iCloud (src/icloud.rs answers unsupported) */
  dmg?: boolean;
}
export interface Mock {
  calls: Array<{ cmd: string; args: Record<string, unknown> }>;
  db: DatabaseSync;
  secrets: Map<string, string>;
  /** the model requests the page handed to `model_fetch`, as it sent them (before the key goes in) */
  modelCalls: Array<{ url: string; headers: Record<string, string>; body: string }>;
}

/** src-tauri/src/net.rs → MODEL_HOSTS: the provider is the request's host */
const MODEL_HOSTS: Record<string, string> = {
  "api.anthropic.com": "anthropic",
  "api.openai.com": "openai",
  "openrouter.ai": "openrouter",
  "generativelanguage.googleapis.com": "gemini",
};

const json = (status: number, body: unknown) => ({
  status,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});

/** Deezer and MusicBrainz as the native client would get them (no real network in a check). */
function cannedFetch(url: string) {
  const u = new URL(url);
  if (u.host === "api.deezer.com") {
    if (u.pathname === "/infos") return json(200, { open: true });
    if (u.pathname.startsWith("/track/"))
      return json(200, { preview: `http://127.0.0.1:9/preview/${u.pathname.split("/")[2]}.mp3` });
    if (u.pathname === "/search") return json(200, { data: [] });
  }
  if (u.host === "musicbrainz.org") return json(200, { recordings: [] });
  return { error: { message: "The app does not contact that site.", status: 403 } };
}

export async function installTauriMock(ctx: BrowserContext, o: MockOptions): Promise<Mock> {
  const DRIVE = newDrive();
  const db = new DatabaseSync(o.dbPath ?? ":memory:");
  const secrets = new Map<string, string>();
  const calls: Mock["calls"] = [];
  const modelCalls: Mock["modelCalls"] = [];
  const handle = (cmd: string, args: Record<string, unknown>): unknown => {
    calls.push({ cmd, args });
    // docs/SYNC.md: the iCloud Documents folder (src/icloud.rs), one drive per iCloud account
    const ic = icloudCommand(o.icloud ?? DRIVE, cmd, args, !o.dmg);
    if (ic !== undefined) return ic;
    switch (cmd) {
      case "get_native_info":
        return {
          platform: o.platform,
          version: "0.1.0",
          bundled: true,
          linkedServer: o.linked?.server ?? null,
          apiBase: o.linked?.apiBase ?? "tdjapi://localhost",
          appStore: false,
          updater: false,
          // no Spotify app in a check: nothing signs in, nothing leaves the machine
          spotifyClientId: null,
          ownSpotifyClientId: secrets.get("spotify.client_id") ?? null,
        };
      case "plugin:sql|load":
        return args.db;
      case "plugin:sql|execute": {
        const r = db.prepare(String(args.query)).run(...((args.values as never[]) ?? []));
        return [Number(r.changes), Number(r.lastInsertRowid)];
      }
      case "plugin:sql|select":
        return db.prepare(String(args.query)).all(...((args.values as never[]) ?? []));
      case "secret_set":
        if (String(args.value)) secrets.set(String(args.name), String(args.value));
        else secrets.delete(String(args.name));
        return null;
      case "secret_has":
        return secrets.has(String(args.name));
      case "secret_delete":
        secrets.delete(String(args.name));
        return null;
      case "net_fetch":
        return cannedFetch(String((args.req as { url: string }).url));
      case "lyrics_fetch": {
        // the native lyrics search (src-tauri net.rs → lyrics_target): exact paths, the key from the "Keychain"
        const u = new URL(String((args.req as { url: string }).url));
        const provider =
          u.host === "api.musixmatch.com" && u.pathname === "/ws/1.1/matcher.lyrics.get"
            ? "musixmatch"
            : u.host === "api.genius.com" && u.pathname === "/search"
              ? "genius"
              : null;
        if (!provider) return { error: { message: "The app does not contact that site.", status: 403 } };
        if (!secrets.has(`lyrics.${provider}`)) return { error: { message: "No key saved.", status: 401 } };
        return provider === "genius"
          ? json(200, { response: { hits: [] } })
          : json(200, { message: { header: { status_code: 404 } } });
      }
      case "model_fetch": {
        // the native side of the provider layer: the page's own request, the key from the "Keychain"
        const r = args.req as { url: string; headers?: Record<string, string>; body?: string };
        const provider = MODEL_HOSTS[new URL(r.url).host];
        if (!provider) return { error: { message: "The app does not contact that site.", status: 403 } };
        modelCalls.push({ url: r.url, headers: r.headers ?? {}, body: r.body ?? "" });
        if (!secrets.has(`ai.${provider}`))
          return {
            error: {
              message: "No API key for this provider. Add one in Settings → Models.",
              status: 401,
            },
          };
        const system = String((JSON.parse(r.body || "{}") as { system?: unknown }).system ?? "");
        const text = system.startsWith("You are a connection test") ? "OK" : "A calm, well-built night.";
        // an Anthropic Messages answer (the only provider the check uses)
        return json(200, {
          id: "msg_check",
          type: "message",
          role: "assistant",
          model: "check",
          content: [{ type: "text", text }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      }
      case "spotify_access":
        return null;
      case "byo_google_redirect":
        return "com.example.tdj:/oauth2redirect";
      case "folder_list":
      case "cue_devices":
        return [];
      default:
        return null;
    }
  };
  await ctx.exposeBinding("__tdjNative", (_src, cmd: string, args: Record<string, unknown>) => {
    try {
      const v = handle(cmd, args ?? {});
      return v && typeof v === "object" && "error" in v && !Array.isArray(v)
        ? { __error: v.error }
        : { ok: v };
    } catch (e) {
      return { __error: { message: (e as Error).message, status: 500 } };
    }
  });
  // a string, not a function: tsx would add its `__name` helper to a function, which the page does not have
  await ctx.addInitScript(`(() => {
    window.__TDJ_NATIVE__ = Object.freeze({
      platform: ${JSON.stringify(o.platform)},
      bundled: true,
      linkedServer: ${JSON.stringify(o.linked?.server ?? null)},
      apiBase: ${JSON.stringify(o.linked?.apiBase ?? "tdjapi://localhost")},
      vibrancy: false,
    });
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        const r = await window.__tdjNative(cmd, args || {});
        if (r.__error) throw r.__error;
        return r.ok;
      },
    };
  })();`);
  return { calls, db, secrets, modelCalls };
}
