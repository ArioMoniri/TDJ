//! `tdj://` deep links and the system-browser login hand-off (r22-apps-plan.md §4, "Auth handoff").
//!
//! Flow, nothing stored server-side:
//! 1. The web page (or the menu) calls `start_login("spotify")`: the app opens
//!    `<server>/api/spotify/login?client=app` in the **system browser** (passkeys, password managers, Google
//!    accepts it; embedded web views are refused by Google).
//! 2. The provider redirects to the server's existing https callback (already registered at Spotify, Google and
//!    Dropbox, so no new redirect URI is needed at any provider for this path).
//! 3. The callback's `client=app` branch seals the token set as it does for the cookie, wraps it in a 60-second
//!    single-use ticket and redirects to the fixed `tdj://auth/<provider>?ticket=…`.
//! 4. The app loads `<server>/api/app/redeem?provider=…&ticket=…` in its own web view, which sets the normal
//!    first-party cookie in the app's cookie jar.
//!
//! `tdj://spotify-callback` is the redirect URI of the apps' own Spotify sign-in (PKCE, a public client): the native
//! side settles it (spotify.rs) and, for a sign-in it did not see begin, hands the query to the page's `/callback`.

use std::sync::Mutex;
use std::time::{Duration, Instant};
use url::Url;

pub const SCHEME: &str = "tdj";
pub const PROVIDERS: [&str; 3] = ["spotify", "google", "dropbox"];

#[derive(Debug, PartialEq, Eq, Clone)]
pub enum DeepLink {
    /// `tdj://auth/<provider>?ticket=…[&next=/path]`
    AuthTicket {
        provider: String,
        ticket: String,
        next: String,
    },
    /// `tdj://spotify-callback?code=…&state=…` (or `?error=…`): its fields, and the query re-built from them alone.
    SpotifyCallback {
        query: String,
        callback: crate::spotify::Callback,
    },
    /// `tdj://server?url=https://…` (QR code / link on a self-hosted server's /admin page)
    Server { url: String },
    /// `tdj://open?path=/booth`
    Open { path: String },
    /// `tdj://night#n1.…`: a shared night packed in the fragment (ROADMAP §13), opened at `/night#…`
    Night { fragment: String },
    /// `file:///…/Saturday.tdjnight`: a night file opened from Finder, Files or AirDrop
    NightFile { path: std::path::PathBuf },
    /// `tdj://room?server=https://…&code=ABC234`: a room on the server of whoever made it (§12, opt-in)
    Room { server: String, code: String },
    /// `tdj://sync#tango-…`: a sync code from Settings → Sync's QR code (docs/SYNC.md), opened at
    /// `/settings#sync=…` (the fragment never reaches a server); the page asks before it joins
    Sync { code: String },
}

/// A sync code as the QR code carries it: `tango-` and 28 Crockford base32 characters in groups (any case).
fn valid_sync_code(c: &str) -> bool {
    let body: String = c
        .to_ascii_lowercase()
        .trim_start_matches("tango")
        .chars()
        .filter(|ch| *ch != '-')
        .collect();
    body.len() == 28
        && body
            .bytes()
            .all(|b| b"0123456789abcdefghjkmnpqrstvwxyz".contains(&b))
}

/// A night link's payload: `n1.` then base64url, at most 100 000 characters.
fn valid_night_fragment(f: &str) -> bool {
    f.starts_with("n1.")
        && f.len() <= 100_000
        && f.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

/// A room code: six of `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
fn valid_room_code(c: &str) -> bool {
    c.len() == 6
        && c.bytes()
            .all(|b| b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789".contains(&b))
}

fn valid_ticket(t: &str) -> bool {
    (16..=4096).contains(&t.len())
        && t.bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~'))
}

/// In-app path: must start with one `/`, no scheme-relative `//host`, no backslashes or control characters.
pub fn safe_path(p: &str) -> Option<String> {
    let ok = p.starts_with('/')
        && !p.starts_with("//")
        && p.len() <= 512
        && !p.chars().any(|c| c == '\\' || c.is_control());
    ok.then(|| p.to_string())
}

pub fn parse(raw: &str) -> Option<DeepLink> {
    let url = Url::parse(raw).ok()?;
    if url.scheme() == "file" {
        let path = url.to_file_path().ok()?;
        let ext = path.extension()?.to_str()?.to_ascii_lowercase();
        return (ext == "tdjnight").then_some(DeepLink::NightFile { path });
    }
    // 2026-12: `https://<any T-DJ site>/night#n1.…` (a universal link, or a link handed to the app): the night is
    // in the fragment, so it opens on the device with no server
    if url.scheme() == "https" {
        return (url.path().trim_end_matches('/') == "/night")
            .then(|| url.fragment())
            .flatten()
            .filter(|f| valid_night_fragment(f))
            .map(|f| DeepLink::Night {
                fragment: f.to_string(),
            });
    }
    if url.scheme() != SCHEME {
        return None;
    }
    let host = url.host_str().unwrap_or_default();
    let get = |k: &str| {
        url.query_pairs()
            .find(|(key, _)| key == k)
            .map(|(_, v)| v.into_owned())
    };
    match host {
        "auth" => {
            let provider = url.path().trim_start_matches('/').to_ascii_lowercase();
            if !PROVIDERS.contains(&provider.as_str()) {
                return None;
            }
            let ticket = get("ticket").filter(|t| valid_ticket(t))?;
            let next = get("next")
                .and_then(|n| safe_path(&n))
                .unwrap_or_else(|| "/settings".into());
            Some(DeepLink::AuthTicket {
                provider,
                ticket,
                next,
            })
        }
        "spotify-callback" => {
            // one value per field, bounded; control characters never reach the page
            let field =
                |k: &str| get(k).filter(|v| v.len() <= 2048 && !v.chars().any(|c| c.is_control()));
            let callback = crate::spotify::Callback {
                code: field("code"),
                state: field("state"),
                error: field("error"),
                description: field("error_description"),
            };
            if callback.code.is_none() && callback.error.is_none() {
                return None;
            }
            let mut q = url::form_urlencoded::Serializer::new(String::new());
            for (k, v) in [
                ("code", &callback.code),
                ("state", &callback.state),
                ("error", &callback.error),
                ("error_description", &callback.description),
            ] {
                if let Some(v) = v {
                    q.append_pair(k, v);
                }
            }
            Some(DeepLink::SpotifyCallback {
                query: q.finish(),
                callback,
            })
        }
        "server" => get("url").map(|url| DeepLink::Server { url }),
        "open" => get("path")
            .and_then(|p| safe_path(&p))
            .map(|path| DeepLink::Open { path }),
        "night" => url
            .fragment()
            .filter(|f| valid_night_fragment(f))
            .map(|f| DeepLink::Night {
                fragment: f.to_string(),
            }),
        "sync" => url
            .fragment()
            .filter(|f| valid_sync_code(f))
            .map(|f| DeepLink::Sync {
                code: f.to_ascii_lowercase(),
            }),
        "room" => {
            let code = get("code")
                .map(|c| c.to_ascii_uppercase())
                .filter(|c| valid_room_code(c))?;
            let server = get("server").filter(|s| {
                Url::parse(s)
                    .map(|u| matches!(u.scheme(), "https" | "http") && u.host().is_some())
                    .unwrap_or(false)
            })?;
            Some(DeepLink::Room { server, code })
        }
        _ => None,
    }
}

/// macOS and iOS can hand the app one link more than once (the deep-link plugin's event, the launch URL read at
/// start-up): the same link within a few seconds is acted on once. A Spotify code in particular is single-use, and a
/// second `/callback` load used to replace the first one's "connected" with "this sign-in was not started".
#[derive(Default)]
pub struct Recent(Mutex<Vec<(String, Instant)>>);

pub const RECENT_WINDOW: Duration = Duration::from_secs(5);

impl Recent {
    /// True the first time `raw` arrives within `RECENT_WINDOW`.
    pub fn first_time(&self, raw: &str, now: Instant) -> bool {
        let mut seen = self.0.lock().unwrap();
        seen.retain(|(_, at)| now.saturating_duration_since(*at) < RECENT_WINDOW);
        if seen.iter().any(|(r, _)| r == raw) {
            return false;
        }
        seen.push((raw.to_string(), now));
        true
    }
}

/// Where the system browser starts a login. `scope` is Google's per-feature scope (`drive` | `youtube`).
pub fn login_url(
    server: &str,
    provider: &str,
    scope: Option<&str>,
    next: Option<&str>,
) -> Option<String> {
    if !PROVIDERS.contains(&provider) {
        return None;
    }
    let mut url = Url::parse(server)
        .ok()?
        .join(&format!("/api/{provider}/login"))
        .ok()?;
    url.query_pairs_mut().append_pair("client", "app");
    if let Some(s) = scope.filter(|s| matches!(*s, "drive" | "youtube")) {
        url.query_pairs_mut().append_pair("scope", s);
    }
    if let Some(n) = next.and_then(safe_path) {
        url.query_pairs_mut().append_pair("next", &n);
    }
    Some(url.into())
}

/// The URL the web view opens with a ticket, so the server sets its first-party cookie in the app's jar.
pub fn redeem_url(server: &str, provider: &str, ticket: &str, next: &str) -> Option<String> {
    let mut url = Url::parse(server).ok()?.join("/api/app/redeem").ok()?;
    url.query_pairs_mut()
        .append_pair("provider", provider)
        .append_pair("ticket", ticket)
        .append_pair("next", next);
    Some(url.into())
}

/// Music apps' own schemes a page may open outside the app ("Open Spotify" wakes the Spotify app so the booth can
/// play on it through Spotify Connect). Opening a scheme needs no `LSApplicationQueriesSchemes`; only `canOpenURL`
/// would, and the app never asks.
pub const APP_SCHEMES: [&str; 5] = ["spotify", "music", "musics", "youtube", "youtubemusic"];

/// May this link leave the app (system browser or another app)? https, mailto and the music apps' schemes only.
pub fn external_ok(u: &Url) -> bool {
    matches!(u.scheme(), "https" | "mailto") || APP_SCHEMES.contains(&u.scheme())
}

/// On macOS the services' web links open the browser, not their apps (iOS and iPadOS hand universal links to the
/// installed app themselves): the Mac tries the app first and falls back to the link. open.spotify.com/<kind>/<id>
/// → `spotify:<kind>:<id>` (the Spotify desktop app); music.apple.com → `music://music.apple.com/…` (Music).
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub fn mac_app_url(u: &Url) -> Option<String> {
    match u.host_str()? {
        "open.spotify.com" => {
            let parts: Vec<&str> = u
                .path_segments()?
                .filter(|s| !s.is_empty() && !s.starts_with("intl-"))
                .collect();
            match parts.as_slice() {
                [kind, id]
                    if matches!(
                        *kind,
                        "track" | "playlist" | "album" | "artist" | "episode" | "show"
                    ) && (10..=40).contains(&id.len())
                        && id.bytes().all(|b| b.is_ascii_alphanumeric()) =>
                {
                    Some(format!("spotify:{kind}:{id}"))
                }
                _ => Some("spotify:".into()),
            }
        }
        "music.apple.com" => Some(format!(
            "music://music.apple.com{}{}",
            u.path(),
            u.query().map(|q| format!("?{q}")).unwrap_or_default()
        )),
        _ => None,
    }
}

/// Does `url` belong to `origin` (same scheme, host and port)? Used to keep the main window on the server and
/// send every other link to the system browser.
pub fn same_origin(url: &Url, origin: &str) -> bool {
    Url::parse(origin)
        .map(|o| o.origin() == url.origin())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    const S: &str = "https://tdj.example.org";
    const T: &str = "v1.abcdefghijklmnopqrstuvwxyz_0123456789-AB";

    #[test]
    fn parses_auth_ticket_with_default_next() {
        assert_eq!(
            parse(&format!("tdj://auth/Spotify?ticket={T}")),
            Some(DeepLink::AuthTicket {
                provider: "spotify".into(),
                ticket: T.into(),
                next: "/settings".into()
            })
        );
    }

    #[test]
    fn rejects_unknown_provider_bad_ticket_and_open_redirects() {
        assert_eq!(parse(&format!("tdj://auth/evil?ticket={T}")), None);
        assert_eq!(parse("tdj://auth/spotify?ticket=short"), None);
        assert_eq!(
            parse("tdj://auth/spotify?ticket=%3Cscript%3Ealert(1)%3C%2Fscript%3Exxxxxxxx"),
            None
        );
        let link = parse(&format!("tdj://auth/google?ticket={T}&next=//evil.example")).unwrap();
        assert!(matches!(link, DeepLink::AuthTicket { next, .. } if next == "/settings"));
        assert_eq!(parse("https://auth/spotify?ticket=x"), None);
    }

    #[test]
    fn spotify_callback_parses_code_and_state_and_keeps_only_oauth_fields() {
        let l = parse("tdj://spotify-callback?inject=1&state=xyz&code=AQB-_.~9").unwrap();
        assert_eq!(
            l,
            DeepLink::SpotifyCallback {
                query: "code=AQB-_.%7E9&state=xyz".into(),
                callback: crate::spotify::Callback {
                    code: Some("AQB-_.~9".into()),
                    state: Some("xyz".into()),
                    error: None,
                    description: None,
                },
            }
        );
        let denied = parse("tdj://spotify-callback?error=access_denied&state=xyz").unwrap();
        assert!(matches!(
            denied,
            DeepLink::SpotifyCallback { ref callback, ref query }
                if callback.error.as_deref() == Some("access_denied")
                    && callback.code.is_none()
                    && query == "state=xyz&error=access_denied"
        ));
        assert_eq!(parse("tdj://spotify-callback?state=only"), None);
        assert_eq!(parse("tdj://spotify-callback"), None);
        // a control character in a field drops the field: no code, no link
        assert_eq!(parse("tdj://spotify-callback?code=a%0Ab&state=xyz"), None);
    }

    #[test]
    fn the_same_link_twice_is_acted_on_once() {
        let r = Recent::default();
        let t = Instant::now();
        let link = "tdj://spotify-callback?code=AQB&state=xyz";
        assert!(r.first_time(link, t));
        assert!(!r.first_time(link, t + Duration::from_millis(30)));
        assert!(r.first_time("tdj://open?path=/booth", t));
        // a new sign-in later is a new link
        assert!(r.first_time(link, t + RECENT_WINDOW + Duration::from_secs(1)));
    }

    #[test]
    fn server_and_open_links() {
        assert_eq!(
            parse("tdj://server?url=https%3A%2F%2Fmy.tdj"),
            Some(DeepLink::Server {
                url: "https://my.tdj".into()
            })
        );
        assert_eq!(
            parse("tdj://open?path=/booth"),
            Some(DeepLink::Open {
                path: "/booth".into()
            })
        );
        assert_eq!(parse("tdj://open?path=https://evil"), None);
        assert_eq!(parse("tdj://open?path=/a%5Cb"), None);
    }

    #[test]
    fn a_web_night_link_opens_the_night_in_the_app() {
        // the https form a share sheet or a pasted link carries (any T-DJ site: the night is in the fragment)
        assert_eq!(
            parse("https://tdj.example/night#n1.abc-_DEF"),
            Some(DeepLink::Night {
                fragment: "n1.abc-_DEF".into()
            })
        );
        assert_eq!(parse("https://tdj.example/other#n1.abc"), None);
        assert_eq!(parse("http://tdj.example/night#n1.abc"), None);
        assert_eq!(parse("https://tdj.example/night#%3Cx%3E"), None);
        assert_eq!(parse("https://tdj.example/night?s=abc"), None);
    }

    #[test]
    fn night_and_room_links() {
        assert_eq!(
            parse("tdj://night#n1.abc-_DEF"),
            Some(DeepLink::Night {
                fragment: "n1.abc-_DEF".into()
            })
        );
        assert_eq!(parse("tdj://night#%3Cscript%3E"), None);
        assert_eq!(parse("tdj://night"), None);
        assert_eq!(
            parse("tdj://room?server=https%3A%2F%2Fmy.tdj&code=abc234"),
            Some(DeepLink::Room {
                server: "https://my.tdj".into(),
                code: "ABC234".into()
            })
        );
        assert_eq!(
            parse("tdj://room?server=javascript%3Aalert(1)&code=ABC234"),
            None
        );
        assert_eq!(
            parse("tdj://room?server=https%3A%2F%2Fmy.tdj&code=ABC10"),
            None
        );
        assert!(matches!(
            parse("file:///Users/dj/Saturday.tdjnight"),
            Some(DeepLink::NightFile { .. })
        ));
        assert_eq!(parse("file:///Users/dj/notes.txt"), None);
    }

    #[test]
    fn sync_code_links() {
        let code = "tango-0123-4567-89ab-cdef-ghjk-mnpq-rstv";
        assert_eq!(
            parse(&format!("tdj://sync#{code}")),
            Some(DeepLink::Sync { code: code.into() })
        );
        assert_eq!(
            parse("tdj://sync#TANGO-0123-4567-89AB-CDEF-GHJK-MNPQ-RSTV"),
            Some(DeepLink::Sync { code: code.into() })
        );
        assert_eq!(parse("tdj://sync#tango-0123"), None);
        assert_eq!(parse("tdj://sync#%3Cscript%3E"), None);
        assert_eq!(parse("tdj://sync"), None);
    }

    #[test]
    fn builds_login_and_redeem_urls() {
        assert_eq!(
            login_url(S, "spotify", None, Some("/booth")).unwrap(),
            format!("{S}/api/spotify/login?client=app&next=%2Fbooth")
        );
        assert_eq!(
            login_url(S, "google", Some("drive"), None).unwrap(),
            format!("{S}/api/google/login?client=app&scope=drive")
        );
        assert_eq!(
            login_url(S, "google", Some("evil"), Some("//evil")).unwrap(),
            format!("{S}/api/google/login?client=app")
        );
        assert_eq!(login_url(S, "github", None, None), None);
        assert_eq!(
            redeem_url(S, "dropbox", T, "/settings").unwrap(),
            format!("{S}/api/app/redeem?provider=dropbox&ticket={T}&next=%2Fsettings")
        );
    }

    #[test]
    fn music_links_leave_the_app_and_open_the_mac_apps() {
        let u = |s: &str| Url::parse(s).unwrap();
        for ok in [
            "https://open.spotify.com/track/x",
            "mailto:a@b.c",
            "spotify:",
            "music://music.apple.com/x",
        ] {
            assert!(external_ok(&u(ok)), "{ok}");
        }
        for no in [
            "http://x.y",
            "javascript:alert(1)",
            "file:///etc/passwd",
            "tdj://open?path=/",
        ] {
            assert!(!external_ok(&u(no)), "{no}");
        }
        assert_eq!(
            mac_app_url(&u(
                "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=1"
            ))
            .as_deref(),
            Some("spotify:track:4uLU6hMCjMI75M1A2tKUQC")
        );
        assert_eq!(
            mac_app_url(&u(
                "https://open.spotify.com/intl-de/playlist/37i9dQZF1DX0XUsuxWHRQd"
            ))
            .as_deref(),
            Some("spotify:playlist:37i9dQZF1DX0XUsuxWHRQd")
        );
        assert_eq!(
            mac_app_url(&u("https://open.spotify.com/search/pugliese")).as_deref(),
            Some("spotify:")
        );
        assert_eq!(
            mac_app_url(&u("https://music.apple.com/us/album/x/123?i=4")).as_deref(),
            Some("music://music.apple.com/us/album/x/123?i=4")
        );
        assert_eq!(
            mac_app_url(&u("https://www.youtube.com/playlist?list=PL1")),
            None
        );
    }

    #[test]
    fn same_origin_checks_scheme_host_port() {
        assert!(same_origin(
            &Url::parse(&format!("{S}/booth?x")).unwrap(),
            S
        ));
        assert!(!same_origin(
            &Url::parse("https://accounts.spotify.com/").unwrap(),
            S
        ));
        assert!(!same_origin(
            &Url::parse("http://tdj.example.org/").unwrap(),
            S
        ));
    }
}
