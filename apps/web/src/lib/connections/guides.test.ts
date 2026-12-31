import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { tr } from "@/lib/i18n/tr";
import { engineerWord } from "@/lib/plainWords";
import {
  copiesOf,
  DOC_FILL,
  DRIVE_SCOPE,
  english,
  fill,
  GUIDES,
  type Guide,
  guide,
  guideMarkdown,
  KEYLESS_TEST,
  linksOf,
  MAIN_SERVICES,
  MORE_SERVICES,
  type PlanContext,
  planFor,
  redirects,
  rowState,
  stepsFor,
  type Txt,
} from "./guides";

const texts = (g: Guide): Txt[] => [
  g.title,
  g.gives,
  g.who,
  g.limits,
  ...g.troubleshooting,
  ...(g.field ? [g.field.label] : []),
  ...g.steps.flatMap((s) => [
    s.text,
    ...(s.links ?? []).map((l) => l.label),
    ...(s.copy ?? []).map((c) => c.label),
  ]),
];
const dj = GUIDES.filter((g) => g.audience === "dj");
const owner = GUIDES.filter((g) => g.audience === "owner");

describe("the guides: one per connector, as data", () => {
  it("has one guide per way to connect, each id once", () => {
    expect(GUIDES.map((g) => g.id).sort()).toEqual(
      [
        "ai_key",
        "app_builds",
        "dropbox",
        "dropbox_own",
        "google_drive",
        "google_drive_own",
        "pipedream",
        "server_dropbox",
        "server_google",
        "server_spotify",
        "server_youtube",
        "spotify",
        "spotify_own",
        "sync",
        "youtube_key",
      ].sort(),
    );
  });

  it("no guide is longer than five steps on either platform", () => {
    for (const g of GUIDES)
      for (const p of ["app", "web"] as const) {
        const n = stepsFor(g, p).length;
        expect(n, `${g.id} on ${p}`).toBeLessThanOrEqual(5);
      }
    for (const g of dj) expect(stepsFor(g, "web").length + stepsFor(g, "app").length).toBeGreaterThan(0);
  });

  it("a platform's steps carry nothing of the other platform", () => {
    const own = guide("spotify_own");
    const app = stepsFor(own, "app").flatMap((s) => s.copy ?? []);
    const web = stepsFor(own, "web").flatMap((s) => s.copy ?? []);
    expect(app.map((c) => c.value)).toEqual(["tdj://spotify-callback", "{bundle}"]);
    expect(web.map((c) => c.value)).toEqual(["{origin}/callback"]);
    // Dropbox in the apps has no redirect to register: the code is pasted
    expect(
      stepsFor(guide("dropbox_own"), "app")
        .flatMap((s) => s.copy ?? [])
        .map((c) => c.value),
    ).toEqual(["files.content.write", "sharing.write"]);
    expect(stepsFor(guide("dropbox"), "app").some((s) => s.action === "code")).toBe(true);
    expect(stepsFor(guide("dropbox"), "web").some((s) => s.action === "code")).toBe(false);
  });

  it("every link is an https deep link to a provider page, never a bare home page", () => {
    for (const g of GUIDES)
      for (const url of linksOf(g)) {
        const u = new URL(url);
        expect(u.protocol, url).toBe("https:");
        expect(u.pathname.length, `${url} is a home page`).toBeGreaterThan(1);
      }
    expect(linksOf(guide("spotify_own"))).toContain("https://developer.spotify.com/dashboard");
    expect(linksOf(guide("youtube_key"))).toContain("https://console.cloud.google.com/apis/credentials");
    expect(linksOf(guide("google_drive_own"))).toContain("https://console.cloud.google.com/apis/credentials");
    expect(linksOf(guide("dropbox_own"))).toContain("https://www.dropbox.com/developers/apps");
    expect(linksOf(guide("ai_key")).length).toBe(4);
  });

  it("a guide that asks for something has exactly one field, and a paste step for it", () => {
    for (const g of dj) {
      const pastes = g.steps.filter((s) => s.action === "paste").length;
      expect(pastes, g.id).toBe(g.field ? 1 : 0);
    }
    // a secret is never asked of a DJ: only public IDs and the DJ's own keys
    expect(
      dj
        .filter((g) => g.field?.secret)
        .map((g) => g.id)
        .sort(),
    ).toEqual(["ai_key", "sync", "youtube_key"]);
  });

  it("every DJ guide ends in a test; every guide says what goes wrong", () => {
    for (const g of dj) expect(g.test, g.id).toBeTruthy();
    for (const g of GUIDES) expect(g.troubleshooting.length, g.id).toBeGreaterThan(0);
    expect(KEYLESS_TEST).toEqual({ deezer: "deezer", musicbrainz: "musicbrainz", lrclib: "lrclib" });
  });

  it("a DJ's guide speaks both languages, in a DJ's words; an owner's is English", () => {
    for (const g of dj)
      for (const x of texts(g)) {
        expect(typeof x, `${g.id} uses inline English`).toBe("string");
        const k = x as keyof typeof en;
        expect(en[k], `en ${k}`).toBeTruthy();
        expect(tr[k], `tr ${k}`).toBeTruthy();
        expect(engineerWord(en[k] as string), `${k}: ${en[k]}`).toBeNull();
      }
    for (const g of owner) for (const x of texts(g)) expect(typeof x).toBe("object");
  });

  it("Google asks for drive.file only; no guide asks a DJ for a client secret", () => {
    const scopes = GUIDES.flatMap((g) => g.steps.flatMap((s) => s.copy ?? []))
      .map((c) => c.value)
      .filter((v) => v.includes("googleapis.com/auth/"));
    expect(new Set(scopes)).toEqual(new Set([DRIVE_SCOPE, "https://www.googleapis.com/auth/youtube"]));
    for (const g of dj) {
      // 2026-12: the DJ's own Google client asks for YouTube too (playlists and import in the apps)
      if (g.id !== "google_drive_own") expect(copiesOf(g, DOC_FILL).join(" ")).not.toContain("auth/youtube");
      expect(copiesOf(g, DOC_FILL).join(" ")).not.toMatch(/auth\/drive(?!\.file)/);
      expect(g.field?.kind ?? "").not.toMatch(/secret/);
    }
    // a secret appears only in an owner's environment list, by name
    for (const g of dj) expect(g.env).toBeUndefined();
    expect(
      owner
        .flatMap((g) => g.env ?? [])
        .filter((e) => e.kind === "secret")
        .map((e) => e.name),
    ).toEqual([
      "SPOTIFY_CLIENT_SECRET",
      "YOUTUBE_API_KEY",
      "GOOGLE_CLIENT_SECRET",
      "DROPBOX_APP_SECRET",
      "PIPEDREAM_CLIENT_SECRET",
    ]);
  });

  it("nothing in the module belongs to one deployment (no bundle ID, no address)", () => {
    const all = JSON.stringify(GUIDES);
    expect(all).not.toMatch(/com\.[a-z]+\.tdj/i);
    expect(all).not.toMatch(/cloudfront|amazonaws/i);
  });
});

describe("redirect addresses", () => {
  const r = redirects({ origin: "https://tdj.example.org/", bundleId: "Com.Example.TDJ" });
  it("are computed from the address and the bundle ID alone", () => {
    expect(r).toEqual({
      spotifyApp: "tdj://spotify-callback",
      spotifyWeb: "https://tdj.example.org/callback",
      spotifyServer: "https://tdj.example.org/api/spotify/callback",
      dropboxWeb: "https://tdj.example.org/connections/callback",
      dropboxServer: "https://tdj.example.org/api/dropbox/callback",
      googleApp: "com.example.tdj:/oauth2redirect",
      googleServer: "https://tdj.example.org/api/google/callback",
    });
  });
  it("a local run keeps its port and scheme", () => {
    expect(redirects({ origin: "http://127.0.0.1:3000", bundleId: "" }).spotifyWeb).toBe(
      "http://127.0.0.1:3000/callback",
    );
  });
  it("fills the values a guide shows", () => {
    const c = { origin: "https://tdj.example.org/", bundleId: "com.example.tdj" };
    expect(fill("{origin}/connections/callback", c)).toBe(r.dropboxWeb);
    expect(fill("{bundle}", c)).toBe("com.example.tdj");
    expect(copiesOf(guide("server_spotify"), c)).toEqual([r.spotifyServer, r.spotifyWeb, r.spotifyApp]);
    expect(copiesOf(guide("server_google"), c)).toContain(r.googleServer);
    expect(copiesOf(guide("server_dropbox"), c)).toEqual(
      expect.arrayContaining([r.dropboxServer, r.dropboxWeb]),
    );
  });
});

describe("which guide a service opens on (progressive)", () => {
  const none: PlanContext = {
    app: false,
    server: { spotify: false, google: false, dropbox: false },
    builtIn: { spotify: false, dropbox: false, google: false },
    own: { spotify: false, dropbox: false, google: false },
  };
  it("nothing configured: the guided setup of the DJ's own app, never a dead button", () => {
    expect(planFor("spotify", none)).toEqual({
      primary: "spotify_own",
      via: "own",
      advanced: [],
      limitation: "guide.limitation",
    });
    expect(planFor("dropbox", none)).toEqual({
      primary: "dropbox_own",
      via: "own",
      advanced: [],
      limitation: "guide.limitation",
    });
    expect(planFor("google_drive", { ...none, app: true })).toEqual({
      primary: "google_drive_own",
      via: "own",
      advanced: [],
      limitation: "guide.limitation",
    });
    // 2026-12: said as a current limitation above the steps; never when one tap exists or the DJ's own ID is set
    expect(planFor("youtube", none).limitation).toBe("guide.limitation");
    expect(planFor("spotify", { ...none, own: { ...none.own, spotify: true } }).limitation).toBeUndefined();
    expect(
      planFor("dropbox", { ...none, builtIn: { ...none.builtIn, dropbox: true } }).limitation,
    ).toBeUndefined();
  });
  it("a build with Client IDs: one tap, the own-app steps behind the disclosure", () => {
    const app = { ...none, app: true, builtIn: { spotify: true, dropbox: true, google: true } };
    expect(planFor("spotify", app)).toEqual({
      primary: "spotify",
      via: "builtin",
      advanced: ["spotify_own"],
    });
    expect(planFor("dropbox", app)).toEqual({
      primary: "dropbox",
      via: "builtin",
      advanced: ["dropbox_own"],
    });
    expect(planFor("google_drive", app)).toEqual({
      primary: "google_drive",
      via: "builtin",
      advanced: ["google_drive_own"],
    });
    // the web: Dropbox signs in from the page; Google cannot (its web clients need a secret)
    const web = { ...none, builtIn: { spotify: false, dropbox: true, google: true } };
    expect(planFor("dropbox", web).via).toBe("builtin");
    expect(planFor("google_drive", web)).toEqual({
      primary: null,
      via: null,
      advanced: [],
      note: "guide.google_drive.web_none",
    });
  });
  it("a server with its own apps signs in with them in a browser", () => {
    const web = { ...none, server: { spotify: true, google: true, dropbox: true } };
    expect(planFor("spotify", web).via).toBe("server");
    expect(planFor("dropbox", web).via).toBe("server");
    expect(planFor("google_drive", web)).toEqual({ primary: "google_drive", via: "server", advanced: [] });
  });
  it("the DJ's own ID wins: they chose it", () => {
    const c = {
      ...none,
      app: true,
      builtIn: { spotify: true, dropbox: true, google: true },
      own: { spotify: true, dropbox: true, google: true },
    };
    expect(planFor("spotify", c).primary).toBe("spotify_own");
    expect(planFor("dropbox", c).primary).toBe("dropbox_own");
    expect(planFor("google_drive", c).primary).toBe("google_drive_own");
  });
  it("keys and sync have one guide; keyless services and Apple Music have a sentence", () => {
    expect(planFor("youtube", none).primary).toBe("youtube_key");
    expect(planFor("ai", none).primary).toBe("ai_key");
    expect(planFor("sync", none).primary).toBe("sync");
    expect(planFor("deezer", none).note).toBe("guide.keyless.note");
    expect(planFor("apple_music", none).note).toBe("guide.apple_music.note");
    for (const k of [
      "guide.keyless.note",
      "guide.apple_music.note",
      "guide.google_drive.web_none",
    ] as const) {
      expect(en[k]).toBeTruthy();
      expect(tr[k]).toBeTruthy();
    }
  });
});

describe("the list: one status per row", () => {
  it("Connected, Needs setup or Optional", () => {
    expect(rowState("spotify", { connected: true })).toBe("connected");
    expect(rowState("spotify", { connected: false })).toBe("needs_setup");
    for (const s of ["youtube", "google_drive", "dropbox", "ai", "sync"] as const)
      expect(rowState(s, { connected: false })).toBe("optional");
    expect(rowState("dropbox", { connected: false, checking: true })).toBe("checking");
    expect(rowState("deezer", { connected: false })).toBe("connected");
    expect(rowState("apple_music", { connected: true })).toBe("soon");
  });
  it("is short: six rows, the rest folded", () => {
    expect(MAIN_SERVICES).toEqual(["spotify", "youtube", "google_drive", "dropbox", "ai", "sync"]);
    expect(MORE_SERVICES).toEqual(["deezer", "musicbrainz", "lrclib", "apple_music"]);
    for (const s of [...MAIN_SERVICES, ...MORE_SERVICES]) {
      expect(en[`guide.sub.${s}` as keyof typeof en], s).toBeTruthy();
      expect(tr[`guide.sub.${s}` as keyof typeof en], s).toBeTruthy();
    }
    for (const s of [
      "connected",
      "rejected",
      "unreachable",
      "untested",
      "needs_setup",
      "optional",
      "checking",
      "soon",
    ]) {
      expect(en[`guide.state.${s}` as keyof typeof en]).toBeTruthy();
      expect(tr[`guide.state.${s}` as keyof typeof en]).toBeTruthy();
    }
  });
  it("2026-12 (DJ round 2): the status is the last test's answer, never Connected over a rejected key", () => {
    expect(rowState("youtube", { connected: true, keyed: true, test: "rejected" })).toBe("rejected");
    expect(rowState("ai", { connected: true, keyed: true, test: "unreachable" })).toBe("unreachable");
    expect(rowState("ai", { connected: true, keyed: true })).toBe("untested");
    expect(rowState("ai", { connected: true, keyed: true, test: "connected" })).toBe("connected");
    expect(rowState("dropbox", { connected: true, test: "rejected" })).toBe("rejected");
    // a sign-in never tested is connected; nothing saved is never "rejected"
    expect(rowState("dropbox", { connected: true })).toBe("connected");
    expect(rowState("youtube", { connected: false, keyed: true, test: "rejected" })).toBe("optional");
  });
});

describe("rendering for the docs", () => {
  it("numbers the steps, links the pages and shows the values to paste", () => {
    const md = guideMarkdown(guide("spotify_own"), en);
    expect(md).toContain("1. Press Create app.");
    expect(md).toContain("[Open the Spotify dashboard](https://developer.spotify.com/dashboard)");
    expect(md).toContain("Redirect URI (the apps): `tdj://spotify-callback`");
    expect(md).toContain("Redirect URI (the web app): `https://your-app.example/callback`");
    expect(md).toContain("`<bundle id>`");
    expect(md).toContain("If it does not work:");
    expect(english({ en: "plain" }, en)).toBe("plain");
  });
});
