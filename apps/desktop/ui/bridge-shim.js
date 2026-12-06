// TDJ app bridge shim — loaded as the first script of every page of the bundled UI (scripts/build-ui.mjs).
// The UI runs from the app bundle (tauri://localhost) and is standalone: every `/api/*` request is answered on the
// device by the page's own adapter (apps/web/src/lib/app/adapter.ts, built with TDJ_TARGET=app). This shim only
// connects the page to the native shell: logins in the system browser, native save and print, Now Playing and the
// menu bar. Nothing here stores a key or a token.
(() => {
  if (window.__TDJ_SHIM__) return;
  window.__TDJ_SHIM__ = true;
  const invoke = (cmd, args) => window.__TAURI_INTERNALS__.invoke(cmd, args || {});
  const origFetch = window.fetch.bind(window);
  // a custom scheme's `origin` reads "null": compare scheme and host instead
  const same = (u) => u.protocol === location.protocol && u.host === location.host;

  // Logins: `<a href="/api/spotify/login">` → the system browser (location.assign(...) is caught natively).
  const LOGIN = /^\/api\/(spotify|google|dropbox)\/login$/;
  document.addEventListener(
    "click",
    (e) => {
      const a = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!a) return;
      const u = new URL(a.getAttribute("href"), location.href);
      const m = same(u) && u.pathname.match(LOGIN);
      if (m) {
        e.preventDefault();
        const next = u.searchParams.get("next") || "/settings";
        // Spotify: PKCE from the device; Google and Dropbox: through a linked TDJ server (lib/app/login.ts)
        if (window.__TDJ_APP__) window.__TDJ_APP__.login(m[1], next);
        else invoke("start_login", { provider: m[1], scope: u.searchParams.get("scope"), next });
        return;
      }
      // downloads (exports): a native save panel instead of WebKit's silent no-op on blob links
      if (a.hasAttribute("download") && /^(blob|data):/.test(u.href)) {
        e.preventDefault();
        const name = a.getAttribute("download") || "TDJ export";
        origFetch(u.href)
          .then((r) => r.arrayBuffer())
          .then((buf) => invoke("save_file", { name, bytes: Array.from(new Uint8Array(buf)) }))
          .catch((err) => console.error("save failed", err));
        return;
      }
      // links to other sites open in the system browser (or the service's app); music apps' schemes too
      if (!same(u) && (/^https?:$/.test(u.protocol) || OUT.test(u.protocol))) {
        e.preventDefault();
        invoke("open_external", { url: u.href }).catch(() => {});
      }
    },
    true,
  );

  // window.open(url) of another site (an export's "Open in YouTube", a transfer service's import page): the web
  // view opens no second window, so it goes out like a link. `window.open("")` followed by `tab.location = url`
  // (a sign-in page known only later) gets a stand-in whose location sends the URL out the same way.
  const OUT = /^(spotify|music|musics|youtube|youtubemusic|mailto):$/;
  const origOpen = window.open ? window.open.bind(window) : null;
  const goOut = (href) => {
    try {
      const u = new URL(String(href), location.href);
      if (!same(u) && (u.protocol === "https:" || OUT.test(u.protocol))) {
        invoke("open_external", { url: u.href }).catch(() => {});
        return true;
      }
    } catch {}
    return false;
  };
  window.open = (url, target, features) => {
    if (url === undefined || url === null || url === "" || url === "about:blank") {
      const loc = {};
      Object.defineProperty(loc, "href", { set: goOut, get: () => "about:blank" });
      return { location: loc, close() {}, closed: false, focus() {} };
    }
    if (goOut(url)) return null;
    return origOpen ? origOpen(url, target, features) : null;
  };

  window.print = () => invoke("print_page");

  // 2026-12 (older Macs): the UI is built for the web engine of Safari 16.4 (Tailwind 4: colour mixing, container
  // queries, :has). The app's web view is the system's WebKit, which moves with macOS / iOS updates, not with
  // Safari's: on macOS 13.0–13.2 or iOS 16.0–16.3 the page would come up unstyled or blank. Say so instead, in
  // plain styles that need none of those features, with a way to go on anyway. Plain ES2015 on purpose: this script
  // must run on the engines the page's own bundle cannot.
  const engineOk = function () {
    try {
      return (
        typeof CSS !== "undefined" &&
        CSS.supports("color", "color-mix(in srgb, red, blue)") &&
        CSS.supports("container-type", "inline-size") &&
        CSS.supports("selector(:has(a))")
      );
    } catch (e) {
      return false;
    }
  };
  window.__TDJ_ENGINE_OK__ = engineOk();
  if (!window.__TDJ_ENGINE_OK__) {
    const tr = /^tr\b/i.test(navigator.language || "");
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent || "") || navigator.maxTouchPoints > 1;
    const need = ios ? "iOS / iPadOS 16.4" : "macOS 13.3";
    const where = ios
      ? tr
        ? "Ayarlar → Genel → Yazılım Güncelleme"
        : "Settings → General → Software Update"
      : tr
        ? "Sistem Ayarları → Genel → Yazılım Güncelleme"
        : "System Settings → General → Software Update";
    const text = tr
      ? [
          "T-DJ için sistem güncellemesi gerekiyor",
          "Bu aygıtın web motoru T-DJ'in ekranlarını çizemeyecek kadar eski. T-DJ, " +
            need +
            " ya da sonrasıyla çalışır. Güncelleme ücretsizdir: " +
            where +
            ".",
          "Yine de devam et",
        ]
      : [
          "T-DJ needs a system update",
          "This device's web engine is too old to draw T-DJ's screens. T-DJ runs on " +
            need +
            " or later. The update is free: " +
            where +
            ".",
          "Continue anyway",
        ];
    const show = function () {
      if (!document.body || document.getElementById("tdj-old-engine")) return;
      const box = document.createElement("div");
      box.id = "tdj-old-engine";
      box.setAttribute("role", "alertdialog");
      box.setAttribute("aria-labelledby", "tdj-old-engine-title");
      box.style.cssText =
        "position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:#0b0a10;color:#f4f1ea;" +
        "font:16px/1.5 -apple-system,system-ui,sans-serif;padding:48px 24px;text-align:center;overflow:auto";
      const h = document.createElement("h1");
      h.id = "tdj-old-engine-title";
      h.textContent = text[0];
      h.style.cssText = "font-size:22px;font-weight:600;margin:0 auto 12px;max-width:520px";
      const p = document.createElement("p");
      p.textContent = text[1];
      p.style.cssText = "margin:0 auto 24px;max-width:520px;opacity:.85";
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = text[2];
      b.style.cssText =
        "min-height:44px;padding:0 20px;border-radius:12px;border:1px solid #6b6675;background:none;" +
        "color:inherit;font:inherit";
      b.onclick = function () {
        box.parentNode.removeChild(box);
      };
      box.appendChild(h);
      box.appendChild(p);
      box.appendChild(b);
      document.body.appendChild(box);
    };
    if (document.body) show();
    else document.addEventListener("DOMContentLoaded", show);
  }

  // Now Playing / media keys: mirror the page's Media Session to the system (macOS Control Center, iPad lock screen).
  if (navigator.mediaSession) {
    const ms = navigator.mediaSession;
    const send = () =>
      invoke("now_playing", {
        info: ms.metadata
          ? {
              title: ms.metadata.title,
              artist: ms.metadata.artist,
              album: ms.metadata.album,
              state: ms.playbackState,
            }
          : null,
      }).catch(() => {});
    const md = Object.getOwnPropertyDescriptor(MediaSession.prototype, "metadata");
    const ps = Object.getOwnPropertyDescriptor(MediaSession.prototype, "playbackState");
    if (md?.set)
      Object.defineProperty(ms, "metadata", {
        get: () => md.get.call(ms),
        set: (v) => {
          md.set.call(ms, v);
          send();
        },
      });
    if (ps?.set)
      Object.defineProperty(ms, "playbackState", {
        get: () => ps.get.call(ms),
        set: (v) => {
          ps.set.call(ms, v);
          send();
          // a paused / held night (a break, an interruption) keeps the screen on too (lib/booth/nativeAudio.ts)
          invoke("keep_awake", { on: v === "playing" || !!window.__TDJ_NIGHT_RUNS__ }).catch(() => {});
        },
      });
  }

  // Menu bar → page: the web's command registry (lib/commands.ts, r22-motion §7.3) listens for `tdj:command`.
  // Until it exists, the shim maps the navigation commands itself.
  const NAV = {
    "go.compose": "/",
    "go.booth": "/booth",
    "go.library": "/library",
    "go.database": "/database",
    "go.history": "/history",
    "go.guide": "/guide",
    "go.settings": "/settings",
  };
  // A menu accelerator consumes its key press before the page sees it, so commands the page already binds to
  // keys (Composer ⌘↩ ⌘E ⌘K, Booth Space → Esc ?) are replayed as the key the page listens for.
  const mac = /Mac/.test(navigator.platform);
  const cmd = (key) => ({ key, metaKey: mac, ctrlKey: !mac });
  const KEYS = {
    "compose.run": cmd("Enter"),
    "export.open": cmd("e"),
    "edit.palette": cmd("k"),
    "booth.toggle": { key: " " },
    "booth.next": { key: "ArrowRight" },
    "booth.stop": { key: "Escape" },
    "help.shortcuts": { key: "?" },
  };
  window.addEventListener("tdj:command", (e) => {
    const id = e.detail?.id;
    setTimeout(() => {
      if (e.defaultPrevented) return; // the page's command registry handled it
      if (NAV[id] && location.pathname !== NAV[id]) location.assign(NAV[id]);
      // File → Print Set List… on a page whose command listener has not loaded yet: the set list, then its dialog
      else if (id === "export.print") location.assign("/print?go=1");
      else if (KEYS[id]) {
        const target =
          document.activeElement && document.activeElement !== document.body
            ? document.activeElement
            : document;
        target.dispatchEvent(new KeyboardEvent("keydown", { ...KEYS[id], bubbles: true, cancelable: true }));
      }
    }, 0);
  });
})();
