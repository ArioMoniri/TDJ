//! 2026-12, rooms on the DJ's own network: no T-DJ server, no account, nothing sent to anyone but the devices
//! on the same Wi-Fi. While a room is open, the DJ's app runs a small HTTP server here, bound to its LAN address
//! only and advertised over Bonjour (`_tdj-room._tcp`). Guests join by QR code: the URL carries the room code and
//! a random room key, which every API request must carry (`/k/<key>/api/rooms/...`). There are two keys:
//! - the FLOOR key (a TV, a dancer's phone): read the room, the hearts and the Floor screen; heart a song;
//! - the EDITOR key (a helper DJ): also send edits (the same ops as lib/server/rooms.ts).
//!   Nobody over the network may close the room, make a room or say what is playing: only the DJ's own app does.
//!
//! The server holds no room state: the DJ's page is the room (apps/web/src/lib/roomsLocal.ts, the same protocol and
//! state shapes as lib/server/rooms.ts, the same @tdj/core reducer). An allowed request is queued here; the page
//! takes it (`room_lan_next`, a long poll) and answers it (`room_lan_answer`). If the page does not answer in time
//! the guest gets 504 and the room shows offline for them; playback never waits on this server.
//! The bundled UI (the Floor screen, the Rooms page) is served to plain browsers without a key: it is the app's own
//! public code, no data.

use std::collections::{HashMap, VecDeque};
use std::io::Read;
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

use base64::Engine;
use serde::Serialize;

pub const SERVICE_TYPE: &str = "_tdj-room._tcp.local.";
/// a request the page has not answered by then gets 504
pub const ANSWER_TIMEOUT: Duration = Duration::from_secs(8);
/// requests per minute from one address (the clients poll every ~2 s, plus edits and hearts)
pub const RATE_PER_MIN: u32 = 300;
pub const BODY_MAX: usize = 600_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    Floor,
    Editor,
}

/// 24 random bytes, base64url (the shape lib/server/rooms.ts uses for keys)
pub fn new_key() -> String {
    let mut b = [0u8; 24];
    getrandom::getrandom(&mut b).expect("random");
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b)
}

fn same(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// whether a peer may talk to the room server at all: loopback, private, link-local and unique-local addresses
pub fn lan_peer(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v) => v.is_loopback() || v.is_private() || v.is_link_local(),
        IpAddr::V6(v) => {
            if let Some(m) = v.to_ipv4_mapped() {
                return lan_peer(IpAddr::V4(m));
            }
            let s = v.segments()[0];
            v.is_loopback() || (s & 0xffc0) == 0xfe80 || (s & 0xfe00) == 0xfc00
        }
    }
}

/// a normalized room code (the alphabet of @tdj/core's ROOM_CODE_ALPHABET, six letters)
pub fn clean_code(s: &str) -> Option<String> {
    const ALPHA: &str = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let c: String = s
        .chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect::<String>()
        .to_uppercase();
    (c.len() == 6 && c.chars().all(|x| ALPHA.contains(x))).then_some(c)
}

/// What a role may do. `sub` is the path after `/api/rooms` ("", "/CODE", "/CODE/hearts").
pub fn allowed(
    role: Role,
    method: &str,
    sub: &str,
    code: &str,
    body: &[u8],
) -> Result<(), (u16, &'static str)> {
    let parts: Vec<&str> = sub
        .trim_matches('/')
        .split('/')
        .filter(|p| !p.is_empty())
        .collect();
    match (method, parts.as_slice()) {
        ("GET", []) => Ok(()),
        ("POST", []) => Err((403, "Only the DJ's own app can open a room.")),
        (_, [c, ..]) if clean_code(c).as_deref() != Some(code) => {
            Err((404, "No room has this code. Check it and try again."))
        }
        ("GET", [_]) | ("GET", [_, "hearts"]) => Ok(()),
        ("POST", [_]) => match role {
            Role::Editor => Ok(()),
            Role::Floor => Err((
                403,
                "This link can only watch the room. Ask the DJ for the helper code.",
            )),
        },
        ("POST", [_, "hearts"]) => {
            let v: serde_json::Value = serde_json::from_slice(body).unwrap_or_default();
            if v.get("playing").is_some() {
                Err((403, "Only the DJ's booth says what is playing."))
            } else if v.get("heart").is_some_and(|h| h.is_object()) {
                Ok(())
            } else {
                Err((400, "Nothing to change."))
            }
        }
        ("DELETE", [_]) => Err((403, "Only the DJ who made this room can close it.")),
        _ => Err((404, "Not found.")),
    }
}

/// a request the page answers
#[derive(Debug, Clone, Serialize)]
pub struct Job {
    pub id: u64,
    pub method: String,
    /// `/api/rooms...` (the key removed)
    pub path: String,
    pub query: String,
    pub body: String,
    pub role: Role,
}

pub struct Reply {
    pub status: u16,
    pub content_type: String,
    pub body: Vec<u8>,
    pub location: Option<String>,
}
impl Reply {
    pub fn json(status: u16, body: &serde_json::Value) -> Reply {
        Reply {
            status,
            content_type: "application/json".into(),
            body: body.to_string().into_bytes(),
            location: None,
        }
    }
    fn error(status: u16, msg: &str) -> Reply {
        Reply::json(status, &serde_json::json!({ "error": msg }))
    }
}

pub type Assets = Arc<dyn Fn(&str) -> Option<(Vec<u8>, String)> + Send + Sync>;

pub struct Hub {
    pub code: String,
    floor: String,
    editor: String,
    jobs: Mutex<VecDeque<(Job, mpsc::Sender<Reply>)>>,
    cv: Condvar,
    waiting: Mutex<HashMap<u64, mpsc::Sender<Reply>>>,
    next: AtomicU64,
    rate: Mutex<HashMap<IpAddr, (Instant, u32)>>,
    stopped: AtomicBool,
    assets: Option<Assets>,
}

impl Hub {
    pub fn new(code: &str, assets: Option<Assets>) -> Hub {
        Hub::with_keys(code, new_key(), new_key(), assets)
    }
    pub fn with_keys(code: &str, floor: String, editor: String, assets: Option<Assets>) -> Hub {
        Hub {
            code: code.to_string(),
            floor,
            editor,
            jobs: Mutex::new(VecDeque::new()),
            cv: Condvar::new(),
            waiting: Mutex::new(HashMap::new()),
            next: AtomicU64::new(1),
            rate: Mutex::new(HashMap::new()),
            stopped: AtomicBool::new(false),
            assets,
        }
    }
    pub fn key(&self, role: Role) -> &str {
        match role {
            Role::Floor => &self.floor,
            Role::Editor => &self.editor,
        }
    }
    pub fn role_of(&self, key: &str) -> Option<Role> {
        if same(key, &self.editor) {
            Some(Role::Editor)
        } else if same(key, &self.floor) {
            Some(Role::Floor)
        } else {
            None
        }
    }
    fn limited(&self, ip: IpAddr) -> bool {
        let mut r = self.rate.lock().unwrap();
        let now = Instant::now();
        let e = r.entry(ip).or_insert((now, 0));
        if now.duration_since(e.0) >= Duration::from_secs(60) {
            *e = (now, 0);
        }
        e.1 += 1;
        e.1 > RATE_PER_MIN
    }

    /// the page's side: the next request (waits up to `wait`)
    pub fn next_job(&self, wait: Duration) -> Option<Job> {
        let deadline = Instant::now() + wait;
        let mut q = self.jobs.lock().unwrap();
        loop {
            if let Some((job, tx)) = q.pop_front() {
                self.waiting.lock().unwrap().insert(job.id, tx);
                return Some(job);
            }
            let now = Instant::now();
            if self.stopped.load(Ordering::SeqCst) || now >= deadline {
                return None;
            }
            q = self.cv.wait_timeout(q, deadline - now).unwrap().0;
        }
    }
    pub fn answer(&self, id: u64, status: u16, body: String) -> bool {
        match self.waiting.lock().unwrap().remove(&id) {
            Some(tx) => tx
                .send(Reply {
                    status,
                    content_type: "application/json".into(),
                    body: body.into_bytes(),
                    location: None,
                })
                .is_ok(),
            None => false,
        }
    }
    pub fn stop(&self) {
        self.stopped.store(true, Ordering::SeqCst);
        self.jobs.lock().unwrap().clear();
        self.waiting.lock().unwrap().clear();
        self.cv.notify_all();
    }
    pub fn stopped(&self) -> bool {
        self.stopped.load(Ordering::SeqCst)
    }

    /// One request, end to end. `host` is the request's Host header (for the QR redirect).
    pub fn handle(&self, method: &str, url: &str, peer: IpAddr, host: &str, body: &[u8]) -> Reply {
        if !lan_peer(peer) {
            return Reply::error(403, "Only devices on the same network can join this room.");
        }
        if self.stopped() {
            return Reply::error(503, "This room is closed.");
        }
        if self.limited(peer) {
            return Reply::error(429, "Too many requests. Wait a minute.");
        }
        let (path, query) = url.split_once('?').unwrap_or((url, ""));
        // the QR's link: /room/<code>?k=<key> → the Floor screen or the Rooms page, with the keyed server
        if let Some(c) = path.strip_prefix("/room/") {
            let key = query
                .split('&')
                .find_map(|p| p.strip_prefix("k="))
                .unwrap_or("");
            let Some(role) = self.role_of(key) else {
                return Reply::error(
                    401,
                    "This room link is not valid any more. Scan the DJ's code again.",
                );
            };
            if clean_code(c).as_deref() != Some(self.code.as_str()) {
                return Reply::error(404, "No room has this code. Check it and try again.");
            }
            let server = format!("http://{host}/k/{key}");
            let enc = url::form_urlencoded::byte_serialize(server.as_bytes()).collect::<String>();
            let to = match role {
                Role::Floor => format!("/screen?room={}&server={enc}", self.code),
                Role::Editor => format!("/rooms?join={}&server={enc}", self.code),
            };
            return Reply {
                status: 302,
                content_type: "text/plain".into(),
                body: Vec::new(),
                location: Some(to),
            };
        }
        if let Some(rest) = path.strip_prefix("/k/") {
            let (key, api) = rest
                .split_once('/')
                .map(|(k, a)| (k, format!("/{a}")))
                .unwrap_or((rest, String::new()));
            let Some(role) = self.role_of(key) else {
                return Reply::error(
                    401,
                    "This room link is not valid any more. Scan the DJ's code again.",
                );
            };
            if method == "OPTIONS" {
                return Reply {
                    status: 204,
                    content_type: "text/plain".into(),
                    body: Vec::new(),
                    location: None,
                };
            }
            let Some(sub) = api.strip_prefix("/api/rooms") else {
                return Reply::error(404, "Not found.");
            };
            if body.len() > BODY_MAX {
                return Reply::error(413, "That is too much at once.");
            }
            if let Err((s, m)) = allowed(role, method, sub, &self.code, body) {
                return Reply::error(s, m);
            }
            let job = Job {
                id: self.next.fetch_add(1, Ordering::SeqCst),
                method: method.to_string(),
                path: format!("/api/rooms{sub}"),
                query: query.to_string(),
                body: String::from_utf8_lossy(body).into_owned(),
                role,
            };
            let (tx, rx) = mpsc::channel();
            let id = job.id;
            self.jobs.lock().unwrap().push_back((job, tx));
            self.cv.notify_all();
            return match rx.recv_timeout(ANSWER_TIMEOUT) {
                Ok(r) => r,
                Err(_) => {
                    self.waiting.lock().unwrap().remove(&id);
                    self.jobs.lock().unwrap().retain(|(j, _)| j.id != id);
                    Reply::error(
                        504,
                        "The DJ's app did not answer. The room is offline for now.",
                    )
                }
            };
        }
        if path.starts_with("/api/") {
            return Reply::error(401, "This room needs its key. Scan the DJ's code again.");
        }
        if method != "GET" {
            return Reply::error(405, "Method not allowed.");
        }
        match self.assets.as_ref().and_then(|a| a(path)) {
            Some((bytes, mime)) => Reply {
                status: 200,
                content_type: mime,
                body: bytes,
                location: None,
            },
            None => Reply::error(404, "Not found."),
        }
    }
}

/// a running room server
pub struct Running {
    pub hub: Arc<Hub>,
    pub addr: SocketAddr,
    server: Arc<tiny_http::Server>,
}
impl Running {
    pub fn stop(&self) {
        self.hub.stop();
        self.server.unblock();
    }
    pub fn url(&self, role: Role) -> String {
        format!(
            "http://{}/room/{}?k={}",
            self.addr,
            self.hub.code,
            self.hub.key(role)
        )
    }
}

/// Binds `ip` (a LAN address; port 0: any free one) and serves `hub` on worker threads.
pub fn serve(hub: Arc<Hub>, ip: IpAddr, port: u16) -> std::io::Result<Running> {
    let server = tiny_http::Server::http(SocketAddr::new(ip, port))
        .map_err(|e| std::io::Error::other(e.to_string()))?;
    let addr = server
        .server_addr()
        .to_ip()
        .ok_or_else(|| std::io::Error::other("no address"))?;
    let server = Arc::new(server);
    let (s, h) = (server.clone(), hub.clone());
    std::thread::Builder::new()
        .name("tdj-room-lan".into())
        .spawn(move || {
            for mut req in s.incoming_requests() {
                if h.stopped() {
                    break;
                }
                let h = h.clone();
                std::thread::spawn(move || {
                    let mut body = Vec::new();
                    let _ = req
                        .as_reader()
                        .take(BODY_MAX as u64 + 1)
                        .read_to_end(&mut body);
                    let peer = req
                        .remote_addr()
                        .map(|a| a.ip())
                        .unwrap_or(IpAddr::from([0, 0, 0, 0]));
                    let host = req
                        .headers()
                        .iter()
                        .find(|x| x.field.equiv("host"))
                        .map(|x| x.value.as_str().to_string())
                        .unwrap_or_else(|| addr.to_string());
                    let method = req.method().as_str().to_uppercase();
                    let r = h.handle(&method, req.url(), peer, &host, &body);
                    let mut resp =
                        tiny_http::Response::from_data(r.body).with_status_code(r.status);
                    let mut head = vec![
                        ("content-type", r.content_type),
                        ("cache-control", "no-store".into()),
                        ("access-control-allow-origin", "*".into()),
                        (
                            "access-control-allow-methods",
                            "GET, POST, DELETE, OPTIONS".into(),
                        ),
                        (
                            "access-control-allow-headers",
                            "content-type, authorization".into(),
                        ),
                        ("x-content-type-options", "nosniff".into()),
                    ];
                    if let Some(l) = r.location {
                        head.push(("location", l));
                    }
                    for (k, v) in head {
                        if let Ok(hd) = tiny_http::Header::from_bytes(k.as_bytes(), v.as_bytes()) {
                            resp.add_header(hd);
                        }
                    }
                    let _ = req.respond(resp);
                });
            }
        })?;
    Ok(Running { hub, addr, server })
}

/// The address to bind: the first private IPv4 address of an interface that is up (Wi-Fi or Ethernet).
pub fn lan_ip() -> Option<IpAddr> {
    let mut found: Vec<IpAddr> = if_addrs::get_if_addrs()
        .ok()?
        .into_iter()
        .filter(|i| !i.is_loopback())
        .map(|i| i.ip())
        .filter(|ip| matches!(ip, IpAddr::V4(v) if v.is_private()))
        .collect();
    found.sort_by_key(|ip| match ip {
        IpAddr::V4(v) if v.octets()[0] == 192 => 0,
        IpAddr::V4(v) if v.octets()[0] == 10 => 1,
        _ => 2,
    });
    found.into_iter().next()
}

/// Bonjour: `_tdj-room._tcp` with the room's name and code (never a key: those travel only in the QR code)
pub fn advertise(name: &str, code: &str, ip: IpAddr, port: u16) -> Option<mdns_sd::ServiceDaemon> {
    let d = mdns_sd::ServiceDaemon::new().ok()?;
    let host = format!("tdj-{}.local.", code.to_lowercase());
    let instance: String = name.chars().filter(|c| *c != '.').take(50).collect();
    let props = [("code", code), ("v", "1")];
    let info = mdns_sd::ServiceInfo::new(
        SERVICE_TYPE,
        if instance.is_empty() { code } else { &instance },
        &host,
        ip,
        port,
        &props[..],
    )
    .ok()?;
    d.register(info).ok()?;
    Some(d)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpStream;

    const CODE: &str = "ABC234";
    fn hub() -> Hub {
        Hub::with_keys(CODE, "f".repeat(32), "e".repeat(32), None)
    }
    fn lo() -> IpAddr {
        IpAddr::from([127, 0, 0, 1])
    }

    #[test]
    fn keys_are_random_and_long() {
        let (a, b) = (new_key(), new_key());
        assert_ne!(a, b);
        assert_eq!(a.len(), 32);
    }

    #[test]
    fn only_lan_peers() {
        assert!(lan_peer("192.168.1.5".parse().unwrap()));
        assert!(lan_peer("10.0.0.2".parse().unwrap()));
        assert!(lan_peer("fe80::1".parse().unwrap()));
        assert!(!lan_peer("8.8.8.8".parse().unwrap()));
        assert!(!lan_peer("2001:db8::1".parse().unwrap()));
        let r = hub().handle(
            "GET",
            "/k/eeee/api/rooms",
            "8.8.8.8".parse().unwrap(),
            "h",
            b"",
        );
        assert_eq!(r.status, 403);
    }

    #[test]
    fn every_api_request_needs_the_key() {
        let h = hub();
        assert_eq!(
            h.handle("GET", "/api/rooms/ABC234", lo(), "h", b"").status,
            401
        );
        assert_eq!(
            h.handle(
                "GET",
                "/k/wrongkeywrongkeywrongkey/api/rooms/ABC234",
                lo(),
                "h",
                b""
            )
            .status,
            401
        );
        assert_eq!(h.role_of(&"e".repeat(32)), Some(Role::Editor));
        assert_eq!(h.role_of(&"f".repeat(32)), Some(Role::Floor));
        assert_eq!(h.role_of(""), None);
    }

    #[test]
    fn floor_reads_and_hearts_but_never_edits() {
        let f = Role::Floor;
        assert!(allowed(f, "GET", "/ABC234", CODE, b"").is_ok());
        assert!(allowed(f, "GET", "/ABC234/hearts", CODE, b"").is_ok());
        assert!(allowed(
            f,
            "POST",
            "/ABC234/hearts",
            CODE,
            br#"{"heart":{"songId":"a"}}"#
        )
        .is_ok());
        assert_eq!(
            allowed(f, "POST", "/ABC234", CODE, b"{}").unwrap_err().0,
            403
        );
        assert_eq!(
            allowed(f, "POST", "/ABC234/hearts", CODE, br#"{"playing":null}"#)
                .unwrap_err()
                .0,
            403
        );
    }

    #[test]
    fn editors_edit_but_nobody_closes_creates_or_plays_over_the_network() {
        let e = Role::Editor;
        assert!(allowed(e, "POST", "/ABC234", CODE, b"{}").is_ok());
        assert_eq!(
            allowed(e, "DELETE", "/ABC234", CODE, b"").unwrap_err().0,
            403
        );
        assert_eq!(allowed(e, "POST", "", CODE, b"{}").unwrap_err().0, 403);
        assert_eq!(
            allowed(e, "POST", "/ABC234/hearts", CODE, br#"{"playing":{}}"#)
                .unwrap_err()
                .0,
            403
        );
        // another room's code is not served here
        assert_eq!(allowed(e, "GET", "/ZZZ222", CODE, b"").unwrap_err().0, 404);
    }

    #[test]
    fn rate_limited_per_address() {
        let h = hub();
        let ip: IpAddr = "192.168.1.9".parse().unwrap();
        for _ in 0..RATE_PER_MIN {
            assert_ne!(h.handle("GET", "/k/x/api/rooms", ip, "h", b"").status, 429);
        }
        assert_eq!(h.handle("GET", "/k/x/api/rooms", ip, "h", b"").status, 429);
        // another device is not affected
        assert_eq!(
            h.handle("GET", "/k/x/api/rooms", lo(), "h", b"").status,
            401
        );
    }

    #[test]
    fn qr_link_redirects_by_role() {
        let h = hub();
        let r = h.handle(
            "GET",
            &format!("/room/ABC234?k={}", "f".repeat(32)),
            lo(),
            "192.168.1.2:5000",
            b"",
        );
        assert_eq!(r.status, 302);
        let l = r.location.unwrap();
        assert!(
            l.starts_with("/screen?room=ABC234&server=http%3A%2F%2F192.168.1.2%3A5000%2Fk%2Ffff")
        );
        let r = h.handle(
            "GET",
            &format!("/room/abc234?k={}", "e".repeat(32)),
            lo(),
            "h:1",
            b"",
        );
        assert!(r.location.unwrap().starts_with("/rooms?join=ABC234"));
        assert_eq!(
            h.handle("GET", "/room/ABC234?k=nope", lo(), "h", b"")
                .status,
            401
        );
    }

    #[test]
    fn the_page_answers_and_a_silent_page_is_offline_not_stuck() {
        let h = Arc::new(hub());
        let page = h.clone();
        let t = std::thread::spawn(move || {
            let j = page.next_job(Duration::from_secs(5)).expect("a job");
            assert_eq!(j.path, "/api/rooms/ABC234");
            assert_eq!(j.query, "since=3");
            assert_eq!(j.role, Role::Floor);
            assert!(page.answer(j.id, 200, r#"{"rev":4}"#.into()));
        });
        let r = h.handle(
            "GET",
            &format!("/k/{}/api/rooms/ABC234?since=3", "f".repeat(32)),
            lo(),
            "h",
            b"",
        );
        t.join().unwrap();
        assert_eq!(r.status, 200);
        assert_eq!(r.body, br#"{"rev":4}"#);
        // stopped: nothing waits
        h.stop();
        assert!(h.next_job(Duration::from_millis(10)).is_none());
        assert_eq!(
            h.handle("GET", "/k/x/api/rooms", lo(), "h", b"").status,
            503
        );
    }

    fn http(addr: SocketAddr, raw: &str) -> String {
        let mut s = TcpStream::connect(addr).unwrap();
        s.write_all(raw.as_bytes()).unwrap();
        let mut out = String::new();
        let _ = s.read_to_string(&mut out);
        out
    }

    #[test]
    fn serves_over_http_and_syncs_state_through_the_page() {
        let assets: Assets =
            Arc::new(|p: &str| (p == "/screen").then(|| (b"<html>".to_vec(), "text/html".into())));
        let hub = Arc::new(Hub::with_keys(
            CODE,
            "f".repeat(32),
            "e".repeat(32),
            Some(assets),
        ));
        let run = serve(hub.clone(), lo(), 0).unwrap();
        // a tiny page: keeps a revision, applies POSTs, answers GETs
        let page = hub.clone();
        let t = std::thread::spawn(move || {
            let mut rev = 1;
            while let Some(j) = page.next_job(Duration::from_secs(3)) {
                if j.method == "POST" {
                    rev += 1;
                }
                page.answer(
                    j.id,
                    200,
                    format!(r#"{{"rev":{rev},"role":"{:?}"}}"#, j.role),
                );
            }
        });
        let e = "e".repeat(32);
        let body = r#"{"user":"Ana","ops":[{"type":"join"}]}"#;
        let r = http(
            run.addr,
            &format!(
                "POST /k/{e}/api/rooms/ABC234 HTTP/1.1\r\nHost: x\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ),
        );
        assert!(r.starts_with("HTTP/1.1 200"), "{r}");
        assert!(r.contains(r#""rev":2"#) && r.contains("Editor"));
        assert!(r.to_lowercase().contains("access-control-allow-origin: *"));
        let f = "f".repeat(32);
        let r = http(
            run.addr,
            &format!(
                "GET /k/{f}/api/rooms/ABC234 HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"
            ),
        );
        assert!(r.contains(r#""rev":2"#) && r.contains("Floor"), "{r}");
        let r = http(
            run.addr,
            &format!("POST /k/{f}/api/rooms/ABC234 HTTP/1.1\r\nHost: x\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{{}}"),
        );
        assert!(r.starts_with("HTTP/1.1 403"), "{r}");
        let r = http(
            run.addr,
            "GET /screen HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n",
        );
        assert!(
            r.starts_with("HTTP/1.1 200") && r.ends_with("<html>"),
            "{r}"
        );
        run.stop();
        t.join().unwrap();
    }
}

// ---------------------------------------------------------------- the app's commands

/// the open room server, if any (one at a time: the DJ's active room)
#[derive(Default)]
pub struct LanState(Mutex<Option<(Running, Option<mdns_sd::ServiceDaemon>)>>);
impl LanState {
    pub fn stop(&self) {
        if let Some((run, mdns)) = self.0.lock().unwrap().take() {
            run.stop();
            if let Some(d) = mdns {
                let _ = d.shutdown();
            }
        }
    }
    fn hub(&self) -> Option<Arc<Hub>> {
        self.0.lock().unwrap().as_ref().map(|(r, _)| r.hub.clone())
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LanInfo {
    pub code: String,
    pub address: String,
    /// the QR code for a TV or a dancer's phone (read only)
    pub floor_url: String,
    /// the QR code for a helper DJ (edits)
    pub editor_url: String,
    pub bonjour: bool,
}
fn info(run: &Running, bonjour: bool) -> LanInfo {
    LanInfo {
        code: run.hub.code.clone(),
        address: run.addr.to_string(),
        floor_url: run.url(Role::Floor),
        editor_url: run.url(Role::Editor),
        bonjour,
    }
}

fn bundled_assets(app: tauri::AppHandle) -> Assets {
    Arc::new(move |path: &str| {
        if path.contains("..") {
            return None;
        }
        let p = path.trim_end_matches('/');
        let tries = if p.is_empty() {
            vec!["index.html".to_string()]
        } else {
            vec![
                p.to_string(),
                format!("{p}.html"),
                format!("{p}/index.html"),
            ]
        };
        let r = app.asset_resolver();
        tries
            .into_iter()
            .find_map(|t| r.get(t))
            .map(|a| (a.bytes, a.mime_type))
    })
}

/// Opens the room on this network (again: the same room answers its running server).
#[tauri::command]
pub fn room_lan_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, LanState>,
    code: String,
    name: String,
) -> Result<LanInfo, String> {
    let code = clean_code(&code).ok_or("That room code is not valid.")?;
    {
        let cur = state.0.lock().unwrap();
        if let Some((run, d)) = cur.as_ref() {
            if run.hub.code == code && !run.hub.stopped() {
                return Ok(info(run, d.is_some()));
            }
        }
    }
    state.stop();
    let ip =
        lan_ip().ok_or("Join a Wi-Fi network first: the room is shared on this network only.")?;
    let hub = Arc::new(Hub::new(&code, Some(bundled_assets(app))));
    let run = serve(hub, ip, 0).map_err(|e| format!("The room could not start: {e}"))?;
    let mdns = advertise(&name, &code, ip, run.addr.port());
    let out = info(&run, mdns.is_some());
    *state.0.lock().unwrap() = Some((run, mdns));
    Ok(out)
}

#[tauri::command]
pub fn room_lan_stop(state: tauri::State<'_, LanState>) {
    state.stop();
}

/// the page takes the next guest request (null after `wait_ms`, or when no room is open)
#[tauri::command]
pub async fn room_lan_next(
    state: tauri::State<'_, LanState>,
    wait_ms: Option<u64>,
) -> Result<Option<Job>, String> {
    let Some(hub) = state.hub() else {
        return Ok(None);
    };
    let wait = Duration::from_millis(wait_ms.unwrap_or(20_000).min(25_000));
    tauri::async_runtime::spawn_blocking(move || hub.next_job(wait))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn room_lan_answer(
    state: tauri::State<'_, LanState>,
    id: u64,
    status: u16,
    body: String,
) -> bool {
    state.hub().is_some_and(|h| h.answer(id, status, body))
}
