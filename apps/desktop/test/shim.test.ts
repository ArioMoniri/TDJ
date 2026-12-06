import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

/** The bridge shim run against a minimal window: what leaves the app, and how. */
function load() {
  const calls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
  const listeners: Record<string, Array<(e: unknown) => void>> = {};
  const opened: string[] = [];
  const window: Record<string, unknown> = {
    __TAURI_INTERNALS__: {
      invoke: (cmd: string, args: Record<string, unknown>) => {
        calls.push({ cmd, args });
        return Promise.resolve(null);
      },
    },
    fetch: () => Promise.resolve(),
    open: (u: string) => {
      opened.push(u);
      return null;
    },
    addEventListener: () => {},
  };
  const document = {
    addEventListener: (ev: string, f: (e: unknown) => void) => {
      listeners[ev] = [...(listeners[ev] ?? []), f];
    },
  };
  const location = new URL("tauri://localhost/booth");
  runInNewContext(readFileSync(new URL("../ui/bridge-shim.js", import.meta.url), "utf8"), {
    window,
    document,
    location,
    navigator: { platform: "MacIntel" },
    URL,
    Element: class {},
    KeyboardEvent: class {},
    setTimeout,
    console,
  });
  return { window: window as { open: (u?: string) => unknown }, calls, opened };
}

describe("bridge shim: links that leave the app", () => {
  it("window.open of another site goes to the native opener, never a second web view", () => {
    const s = load();
    expect(s.window.open("https://www.youtube.com/playlist?list=PL1")).toBeNull();
    expect(s.window.open("spotify:")).toBeNull();
    expect(s.calls.map((c) => c.args.url)).toEqual(["https://www.youtube.com/playlist?list=PL1", "spotify:"]);
    expect(s.opened).toEqual([]);
  });

  it("window.open('') then tab.location.href = url (a sign-in page known later) still goes out", () => {
    const s = load();
    const tab = s.window.open("") as { location: { href: string } };
    tab.location.href = "https://pipedream.com/_static/connect.html?token=x";
    expect(s.calls).toEqual([
      { cmd: "open_external", args: { url: "https://pipedream.com/_static/connect.html?token=x" } },
    ]);
  });

  it("the app's own pages and javascript: links never go to the opener", () => {
    const s = load();
    s.window.open("javascript:alert(1)");
    s.window.open("/settings");
    expect(s.calls).toEqual([]);
    expect(s.opened).toEqual(["javascript:alert(1)", "/settings"]);
  });
});

/**
 * 2026-12 (older Macs): on a web engine older than the one the UI is built for (Safari 16.4: macOS 13.0–13.2,
 * iOS 16.0–16.3) the app says what to update instead of opening a blank or unstyled window.
 */
function loadEngine(o: {
  supports?: (a: string, b?: string) => boolean;
  language?: string;
  userAgent?: string;
}) {
  type El = {
    tag: string;
    id?: string;
    textContent?: string;
    style: { cssText: string };
    children: El[];
    parentNode?: El;
    onclick?: () => void;
    setAttribute: () => void;
    appendChild: (c: El) => void;
    removeChild: (c: El) => void;
  };
  const el = (tag: string): El => {
    const e: El = {
      tag,
      style: { cssText: "" },
      children: [],
      setAttribute: () => {},
      appendChild: (c) => {
        c.parentNode = e;
        e.children.push(c);
      },
      removeChild: (c) => {
        e.children = e.children.filter((x) => x !== c);
      },
    };
    return e;
  };
  const body = el("body");
  const window: Record<string, unknown> = {
    __TAURI_INTERNALS__: { invoke: () => Promise.resolve(null) },
    fetch: () => Promise.resolve(),
    addEventListener: () => {},
  };
  runInNewContext(readFileSync(new URL("../ui/bridge-shim.js", import.meta.url), "utf8"), {
    window,
    document: {
      body,
      addEventListener: () => {},
      createElement: el,
      getElementById: (id: string) => body.children.find((c) => c.id === id) ?? null,
    },
    location: new URL("tauri://localhost/"),
    navigator: {
      platform: "MacIntel",
      language: o.language ?? "en-GB",
      userAgent: o.userAgent ?? "Macintosh",
    },
    ...(o.supports ? { CSS: { supports: o.supports } } : {}),
    URL,
    Element: class {},
    KeyboardEvent: class {},
    setTimeout,
    console,
  });
  return { window, body };
}

describe("bridge shim: a web engine too old for the UI", () => {
  it("a current engine opens the app with nothing in the way", () => {
    const s = loadEngine({ supports: () => true });
    expect(s.window.__TDJ_ENGINE_OK__).toBe(true);
    expect(s.body.children).toEqual([]);
  });

  it("macOS 13.0 (Safari 16.1: no color-mix) says which macOS it needs, and lets the DJ go on", () => {
    const s = loadEngine({ supports: (a, b) => !(a === "color" && /color-mix/.test(b ?? "")) });
    expect(s.window.__TDJ_ENGINE_OK__).toBe(false);
    const [box] = s.body.children;
    expect(box?.id).toBe("tdj-old-engine");
    const words = box!.children.map((c) => c.textContent).join(" ");
    expect(words).toContain("macOS 13.3");
    expect(words).toContain("System Settings → General → Software Update");
    // plain styles only: nothing the old engine cannot draw
    expect(box!.style.cssText).not.toMatch(/color-mix|var\(|@container|:has/);
    const button = box!.children.find((c) => c.tag === "button")!;
    expect(button.style.cssText).toContain("min-height:44px");
    button.onclick!();
    expect(s.body.children).toEqual([]);
  });

  it("an engine without CSS.supports at all, an iPhone, and Turkish", () => {
    const s = loadEngine({
      language: "tr-TR",
      userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 16_1 like Mac OS X)",
    });
    const words = s.body.children[0]!.children.map((c) => c.textContent).join(" ");
    expect(words).toContain("iOS / iPadOS 16.4");
    expect(words).toContain("Ayarlar → Genel → Yazılım Güncelleme");
    expect(words).toContain("Yine de devam et");
  });
});
