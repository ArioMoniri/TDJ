//! IPC commands the page may call (`window.__TAURI_INTERNALS__.invoke(name, args)`). Every one is listed in
//! build.rs (app manifest) and granted per window in capabilities/*.json; nothing else is reachable from a page.

use crate::{agents, folders, links, net, secrets, settings, spotify, system, AppState};
use serde::Serialize;
use tauri::{AppHandle, Manager, State, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

type Res<T> = Result<T, String>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeInfo {
    pub platform: &'static str,
    pub version: &'static str,
    /// the TDJ server the DJ linked (Settings → Connections), when the link is on; none by default
    pub linked_server: Option<String>,
    /// the Spotify Client ID this build ships with (public; PKCE needs no secret)
    pub spotify_client_id: Option<&'static str>,
    /// the DJ's own Spotify Client ID ("Use my own Spotify app"), kept in the Keychain on this device; it wins
    pub own_spotify_client_id: Option<String>,
    pub bundled: bool,
    pub app_store: bool,
    pub updater: bool,
}

pub fn platform() -> &'static str {
    if cfg!(target_os = "ios") {
        "ipados"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(windows) {
        "windows"
    } else {
        "linux"
    }
}

#[tauri::command]
pub fn get_native_info(state: State<'_, AppState>) -> NativeInfo {
    NativeInfo {
        platform: platform(),
        version: env!("CARGO_PKG_VERSION"),
        linked_server: state.bridge.server(),
        spotify_client_id: crate::SPOTIFY_CLIENT_ID.filter(|c| !c.is_empty()),
        own_spotify_client_id: state.secrets.get(secrets::SPOTIFY_OWN_CLIENT),
        bundled: state.bundled,
        app_store: crate::APP_STORE_BUILD,
        updater: cfg!(feature = "updater"),
    }
}

// ---------------------------------------------------------------- crash reports (crash.rs)

/// The native panic reports from earlier runs, oldest first. The page takes them into its own on-device log.
#[tauri::command]
pub fn crash_list(state: State<'_, AppState>) -> Vec<crate::crash::Report> {
    crate::crash::list(&crate::crash::dir(&state.data_dir))
}

#[tauri::command]
pub fn crash_clear(state: State<'_, AppState>) {
    crate::crash::clear(&crate::crash::dir(&state.data_dir));
}

/// Settings → Connections → "Link a TDJ server" (opt-in): returns the normalised origin, or a sentence to show
/// under the field.
#[tauri::command]
pub async fn set_server(app: AppHandle, url: String) -> Res<String> {
    let origin = settings::normalize_server(&url).map_err(|e| e.to_string())?;
    crate::check_server(&origin).await?;
    crate::apply_server(&app, &origin).map_err(|e| e.to_string())?;
    Ok(origin)
}

/// Settings → Connections → "Unlink this server": the app is standalone again.
#[tauri::command]
pub fn unlink_server(app: AppHandle) -> Res<()> {
    crate::unlink_server(&app).map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- Keychain (model keys)

#[tauri::command]
pub fn secret_set(state: State<'_, AppState>, name: String, value: String) -> Res<()> {
    let before = own_client(&state, &name);
    secrets::page_set(state.secrets.as_ref(), &name, &value)?;
    forget_spotify_if_app_changed(&state, &name, before);
    Ok(())
}

fn own_client(state: &AppState, name: &str) -> Option<String> {
    (name == secrets::SPOTIFY_OWN_CLIENT)
        .then(|| state.secrets.get(secrets::SPOTIFY_OWN_CLIENT))
        .flatten()
}

/// 2026-12: another Spotify app (the DJ saved or removed their own Client ID) ends the session the previous app
/// made. Its access token kept answering for up to an hour, and Spotify refuses it for a DJ that app does not list,
/// so "Spotify did not let you in" stayed on screen although the DJ's own app was set up correctly.
fn forget_spotify_if_app_changed(state: &AppState, name: &str, before: Option<String>) {
    if name != secrets::SPOTIFY_OWN_CLIENT
        || before == state.secrets.get(secrets::SPOTIFY_OWN_CLIENT)
    {
        return;
    }
    *state.spotify.lock().unwrap() = None;
    *state.spotify_pending.lock().unwrap() = None;
    let _ = state.secrets.delete(secrets::SPOTIFY_REFRESH);
    let _ = state.secrets.delete(secrets::SPOTIFY_REFRESH_CLIENT);
}

/// Whether a key is saved; the page never reads one back.
#[tauri::command]
pub fn secret_has(state: State<'_, AppState>, name: String) -> bool {
    secrets::page_may_write(&name) && state.secrets.get(&name).is_some()
}

#[tauri::command]
pub fn secret_delete(state: State<'_, AppState>, name: String) -> Res<()> {
    if !secrets::page_may_write(&name) {
        return Err("Unknown key.".into());
    }
    let before = own_client(&state, &name);
    state.secrets.delete(&name)?;
    forget_spotify_if_app_changed(&state, &name, before);
    Ok(())
}

// ---------------------------------------------------------------- network (no TDJ server involved)

/// Deezer and MusicBrainz lookups for the on-device routes (api.deezer.com sends no CORS headers).
#[tauri::command]
pub async fn net_fetch(
    state: State<'_, AppState>,
    req: net::WireRequest,
) -> Result<net::WireResponse, net::NetError> {
    net::fetch(&state.http, req).await
}

/// One request of the provider layer (apps/web/src/lib/ai/providers.ts) to a model provider: the provider is the
/// request's host, and the DJ's key for that provider comes from the Keychain in place of the page's mark.
#[tauri::command]
pub async fn model_fetch(
    state: State<'_, AppState>,
    req: net::WireRequest,
) -> Result<net::WireResponse, net::NetError> {
    let method = req.method.as_deref().unwrap_or("POST").to_ascii_uppercase();
    let (_, provider) = net::model_target(&req.url, &method)?;
    let Some(key) = state
        .secrets
        .get(&net::key_name(provider))
        .filter(|k| !k.is_empty())
    else {
        return Err(net::NetError::new(
            "No API key for this provider. Add one in Settings → Models.",
            401,
        ));
    };
    net::model_fetch(&state.http, req, provider, &key).await
}

/// One lyrics search the DJ started (apps/web/src/lib/api/lyrics.ts): Musixmatch's matcher or Genius's search, with
/// the DJ's key for that source from the Keychain in place of the page's mark.
#[tauri::command]
pub async fn lyrics_fetch(
    state: State<'_, AppState>,
    req: net::WireRequest,
) -> Result<net::WireResponse, net::NetError> {
    let method = req.method.as_deref().unwrap_or("GET").to_ascii_uppercase();
    let (_, provider) = net::lyrics_target(&req.url, &method)?;
    let Some(key) = state
        .secrets
        .get(&net::lyrics_key_name(provider))
        .filter(|k| !k.is_empty())
    else {
        return Err(net::NetError::new(
            format!(
                "No {} key saved. Add one in Settings → Connections → Lyrics.",
                net::lyrics_label(provider)
            ),
            401,
        ));
    };
    net::lyrics_fetch(&state.http, req, provider, &key).await
}

// ---------------------------------------------------------------- local ACP agents (the Mac app)

/// Starts the agent command the DJ entered (Settings → Models → Keys and agents); returns its id.
#[tauri::command]
pub fn acp_spawn(state: State<'_, AppState>, command: String, args: Vec<String>) -> Res<u32> {
    state.agents.spawn(&command, &args)
}
/// One protocol line to the agent.
#[tauri::command]
pub fn acp_write(state: State<'_, AppState>, id: u32, data: String) -> Res<()> {
    state.agents.write(id, &data)
}
/// What the agent printed since the last read, and whether it stopped.
#[tauri::command]
pub fn acp_read(state: State<'_, AppState>, id: u32) -> Res<agents::Read> {
    state.agents.read(id)
}
#[tauri::command]
pub fn acp_kill(state: State<'_, AppState>, id: u32) {
    state.agents.kill(id)
}

// ---------------------------------------------------------------- Spotify (PKCE, tokens in the Keychain)

/// The start of a sign-in (lib/app/login.ts → `appLogin`): the page's verifier and state wait here for
/// `tdj://spotify-callback`, which the native side then finishes on its own (spotify.rs, lib.rs `handle_link`).
#[tauri::command]
pub fn spotify_begin(
    st: State<'_, AppState>,
    client_id: String,
    state: String,
    verifier: String,
    next: Option<String>,
) -> Res<()> {
    let p = spotify::Pending::new(
        &client_id,
        &state,
        &verifier,
        next.as_deref(),
        std::time::Instant::now(),
    )?;
    *st.spotify_pending.lock().unwrap() = Some(p);
    Ok(())
}

/// The code exchange: the refresh token goes to the Keychain, the short-lived access token stays in memory and is
/// handed to the page. Used by the deep link (native sign-in) and by `spotify_token` (the page's fallback).
pub async fn spotify_exchange(
    state: &AppState,
    client_id: &str,
    form: String,
) -> Result<net::SpotifyAccess, net::NetError> {
    net::check_exchange_form(&form, client_id)?;
    let j = net::spotify_token_request(&state.http, form).await?;
    let t = net::parse_token(&j, net::now_ms())?;
    if let Some(r) = &t.refresh {
        state
            .secrets
            .set(secrets::SPOTIFY_REFRESH, r)
            .map_err(|m| net::NetError::new(m, 500))?;
        let _ = state
            .secrets
            .set(secrets::SPOTIFY_REFRESH_CLIENT, client_id);
    }
    *state.spotify.lock().unwrap() = Some(t.access.clone());
    Ok(t.access)
}

/// The end of a sign-in the page finished itself (`/callback`, when the app restarted after it began): the page's
/// checked code-exchange form → tokens.
#[tauri::command]
pub async fn spotify_token(
    state: State<'_, AppState>,
    client_id: String,
    form: String,
) -> Result<net::SpotifyAccess, net::NetError> {
    spotify_exchange(&state, &client_id, form).await
}

/// A valid access token, refreshed from the Keychain when needed; none when the DJ is not signed in.
#[tauri::command]
pub async fn spotify_access(
    state: State<'_, AppState>,
    client_id: String,
) -> Result<Option<net::SpotifyAccess>, net::NetError> {
    let http = state.http.clone();
    let refresh_client = client_id.clone();
    spotify_access_once(
        &state.spotify,
        &state.spotify_refreshing,
        state.secrets.as_ref(),
        &client_id,
        net::now_ms,
        |refresh| async move {
            net::spotify_refresh_request(&http, net::refresh_form(&refresh_client, &refresh)).await
        },
    )
    .await
}

/// 2026-12: the session's access token, with at most one refresh on its way. Callers that arrive while one runs
/// wait for it and take its token (Spotify rotates the refresh token: a second request with the same one is
/// refused, which used to sign the DJ out). The Keychain's token is deleted only when Spotify says the grant is
/// gone (`RefreshError::Gone`); a lost connection, a 5xx or a generic 400 is an error for this call and nothing
/// more. `request` makes the refresh with the stored token.
///
/// The session belongs to the Client ID that made it (`SPOTIFY_REFRESH_CLIENT`): asked for with another one, it is
/// ended (signed out), never refreshed or handed out, so the DJ signs in again with the app they now use. A session
/// from a build before 1.1.5 carries no Client ID; it is kept and gets the caller's on its next good refresh.
pub async fn spotify_access_once<F, Fut>(
    cache: &std::sync::Mutex<Option<net::SpotifyAccess>>,
    gate: &tauri::async_runtime::Mutex<()>,
    secrets: &dyn secrets::SecretStore,
    client_id: &str,
    now_ms: fn() -> u64,
    request: F,
) -> Result<Option<net::SpotifyAccess>, net::NetError>
where
    F: FnOnce(String) -> Fut,
    Fut: std::future::Future<Output = Result<serde_json::Value, net::RefreshError>>,
{
    if !spotify::session_belongs(
        secrets.get(secrets::SPOTIFY_REFRESH_CLIENT).as_deref(),
        client_id,
    ) {
        *cache.lock().unwrap() = None;
        let _ = secrets.delete(secrets::SPOTIFY_REFRESH);
        let _ = secrets.delete(secrets::SPOTIFY_REFRESH_CLIENT);
        return Ok(None);
    }
    let held = || {
        let cached = cache.lock().unwrap().clone();
        cached.filter(|a| a.expires > now_ms() + 60_000)
    };
    if let Some(a) = held() {
        return Ok(Some(a));
    }
    let _one = gate.lock().await;
    // the caller before us may have refreshed while we waited
    if let Some(a) = held() {
        return Ok(Some(a));
    }
    let Some(refresh) = secrets.get(secrets::SPOTIFY_REFRESH) else {
        return Ok(None);
    };
    let answer = request(refresh.clone()).await;
    // a sign-out or a new sign-in while the request was on its way wins: nothing of this answer is kept
    if secrets.get(secrets::SPOTIFY_REFRESH).as_deref() != Some(refresh.as_str()) {
        return Ok(held());
    }
    match answer {
        Ok(j) => {
            let t = net::parse_token(&j, now_ms())?;
            if let Some(r) = t.refresh.as_deref().filter(|r| *r != refresh) {
                let _ = secrets.set(secrets::SPOTIFY_REFRESH, r);
            }
            let _ = secrets.set(secrets::SPOTIFY_REFRESH_CLIENT, client_id);
            *cache.lock().unwrap() = Some(t.access.clone());
            Ok(Some(t.access))
        }
        // the grant is gone (revoked, or another Client ID): signed out, not an error
        Err(net::RefreshError::Gone) => {
            let _ = secrets.delete(secrets::SPOTIFY_REFRESH);
            let _ = secrets.delete(secrets::SPOTIFY_REFRESH_CLIENT);
            *cache.lock().unwrap() = None;
            Ok(None)
        }
        Err(net::RefreshError::Kept(e)) => Err(e),
    }
}

#[tauri::command]
pub fn spotify_logout(state: State<'_, AppState>) -> Res<()> {
    *state.spotify.lock().unwrap() = None;
    *state.spotify_pending.lock().unwrap() = None;
    let _ = state.secrets.delete(secrets::SPOTIFY_REFRESH_CLIENT);
    state.secrets.delete(secrets::SPOTIFY_REFRESH)
}

#[tauri::command]
pub fn start_login(
    app: AppHandle,
    provider: String,
    scope: Option<String>,
    next: Option<String>,
) -> Res<()> {
    if !links::PROVIDERS.contains(&provider.as_str()) {
        return Err("Unknown service.".into());
    }
    crate::login(&app, provider, scope, next);
    Ok(())
}

/// Forget this device's sessions with the server (Settings → "Sign out everywhere on this Mac").
#[tauri::command]
pub fn forget_sessions(state: State<'_, AppState>) {
    state.bridge.forget_session();
}

#[tauri::command]
pub fn open_external(app: AppHandle, url: String) -> Res<()> {
    let u = url::Url::parse(&url).map_err(|_| "Not a link.")?;
    if !links::external_ok(&u) {
        return Err("Only https links open outside the app.".into());
    }
    crate::open_outside(&app, &u)
}

/// Exports: a native save panel (macOS) / the Files app picker (iPadOS) instead of WebKit's silent no-op.
#[tauri::command]
pub async fn save_file(app: AppHandle, name: String, bytes: Vec<u8>) -> Res<Option<String>> {
    let safe: String = name
        .chars()
        .filter(|c| !matches!(c, '/' | '\\' | ':' | '\0'))
        .take(120)
        .collect();
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog()
        .file()
        .set_file_name(if safe.is_empty() {
            "TDJ export".into()
        } else {
            safe
        })
        .save_file(move |p| {
            let _ = tx.send(p);
        });
    let Some(path) = rx.recv().ok().flatten() else {
        return Ok(None);
    };
    let path = path.into_path().map_err(|e| e.to_string())?;
    std::fs::write(&path, bytes).map_err(|e| e.to_string())?;
    Ok(Some(path.to_string_lossy().into()))
}

/// What a page gets when it asks an iPhone or iPad for the print dialog: where printing is, not a promise.
#[cfg_attr(desktop, allow(dead_code))]
pub const PRINT_ON_MOBILE: &str =
    "This iPhone or iPad has no print dialog in the app. Use Export → Print / Save as PDF: it opens the share sheet, where Print is.";

#[tauri::command]
pub fn print_page(window: WebviewWindow) -> Res<()> {
    #[cfg(desktop)]
    return window.print().map_err(|e| e.to_string());
    // iPhone and iPad: the web view has no print dialog. The page never calls this there: Export → Print / Save as
    // PDF hands the set list to the share sheet as a file, whose actions include Print (apps/web/src/app/print).
    // TODO(ios): UIPrintInteractionController in the Swift plugin for a one-tap print.
    #[cfg(mobile)]
    {
        let _ = window;
        Err(PRINT_ON_MOBILE.into())
    }
}

#[tauri::command]
pub fn keep_awake(app: AppHandle, state: State<'_, AppState>, on: bool) -> bool {
    let on = on && !state.settings.lock().unwrap().keep_awake_disabled;
    #[cfg(target_os = "ios")]
    {
        let _ = app.run_on_main_thread(move || crate::apple::set_idle_timer_disabled(on));
    }
    #[cfg(not(target_os = "ios"))]
    let _ = &app;
    state.keep_awake.set(on)
}

#[tauri::command]
pub fn now_playing(app: AppHandle, info: Option<system::NowPlaying>) {
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    {
        let info = info.unwrap_or_default();
        let _ = app.run_on_main_thread(move || crate::apple::now_playing(&info));
    }
    #[cfg(not(any(target_os = "macos", target_os = "ios")))]
    let _ = (app, info);
}

// ---------------------------------------------------------------- folders

#[tauri::command]
pub async fn folder_add(app: AppHandle) -> Res<Option<folders::Folder>> {
    #[cfg(target_os = "ios")]
    {
        let _ = app;
        // TODO(mac): Swift document-picker plugin (folders.rs); the page keeps its file-input fallback.
        Err("Folder access on iPhone and iPad comes next; use “Choose files” for now.".into())
    }
    #[cfg(not(target_os = "ios"))]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        app.dialog()
            .file()
            .set_title("Choose your music folder")
            .pick_folder(move |p| {
                let _ = tx.send(p);
            });
        let Some(picked) = rx.recv().ok().flatten() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        let state = app.state::<AppState>();
        let bookmark = folders::platform::bookmark(&path);
        let mut store = state.folders.lock().unwrap();
        let f = store.add(&path, bookmark);
        store.save(&state.data_dir).map_err(|e| e.to_string())?;
        Ok(Some(f))
    }
}

#[tauri::command]
pub fn folder_list(state: State<'_, AppState>) -> Vec<folders::Folder> {
    state.folders.lock().unwrap().folders.clone()
}

#[tauri::command]
pub fn folder_remove(state: State<'_, AppState>, id: String) -> Res<bool> {
    let mut store = state.folders.lock().unwrap();
    let removed = store.remove(&id);
    store.save(&state.data_dir).map_err(|e| e.to_string())?;
    Ok(removed)
}

fn folder_root(state: &AppState, id: &str) -> Res<std::path::PathBuf> {
    let store = state.folders.lock().unwrap();
    let f = store.get(id).ok_or("That folder is no longer linked.")?;
    if let Some(p) = f.bookmark.as_deref().and_then(folders::platform::open) {
        return Ok(p);
    }
    Ok(std::path::PathBuf::from(&f.path))
}

#[tauri::command]
pub async fn folder_files(state: State<'_, AppState>, id: String) -> Res<Vec<folders::AudioFile>> {
    let root = folder_root(&state, &id)?;
    folders::list_audio(&root)
        .map_err(|_| "TDJ can't read that folder any more. Link it again.".to_string())
}

/// Raw bytes (binary IPC response, no JSON/base64 detour) for `decodeAudioData`.
#[tauri::command]
pub async fn folder_read(
    state: State<'_, AppState>,
    id: String,
    rel: String,
) -> Res<tauri::ipc::Response> {
    let root = folder_root(&state, &id)?;
    let path = folders::resolve_inside(&root, &rel).ok_or("Not a music file in that folder.")?;
    std::fs::read(path)
        .map(tauri::ipc::Response::new)
        .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- headphone cue

#[tauri::command]
pub fn cue_devices() -> Vec<system::OutputDevice> {
    system::output_devices()
}

/// `source` = `folder:<id>/<rel>` or an https preview URL; `device` = an id from `cue_devices`.
#[tauri::command]
pub fn cue_play(
    app: AppHandle,
    source: String,
    device: Option<String>,
    volume: Option<f32>,
) -> Res<()> {
    let state = app.state::<AppState>();
    let src = system::cue_source(&source, |id, rel| {
        folder_root(&state, id)
            .ok()
            .and_then(|root| folders::resolve_inside(&root, rel))
    })
    .ok_or("That song can't be cued.")?;
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    {
        let vol = volume.unwrap_or(1.0);
        app.run_on_main_thread(move || {
            crate::apple::cue_play(&src, device.as_deref(), vol);
        })
        .map_err(|e| e.to_string())
    }
    #[cfg(not(any(target_os = "macos", target_os = "ios")))]
    {
        let _ = (src, device, volume);
        Err("Headphone cue needs the Mac, iPhone or iPad app.".into())
    }
}

#[tauri::command]
pub fn cue_stop(app: AppHandle) {
    #[cfg(any(target_os = "macos", target_os = "ios"))]
    let _ = app.run_on_main_thread(crate::apple::cue_stop);
    #[cfg(not(any(target_os = "macos", target_os = "ios")))]
    let _ = app;
}

#[tauri::command]
pub fn check_updates(app: AppHandle) {
    crate::updates::check(app, true);
}

/// 2026-11: the dancers' Floor screen in its own window (`path`: the page's own `/screen…`), full screen on a
/// monitor other than the Booth's when there is one; the Booth's window stays where it is and keeps the focus.
/// "placed" (on another monitor), "window" (one monitor: a window to drag), "focused" (already open).
#[tauri::command]
pub fn floor_window(app: AppHandle, path: String) -> Res<String> {
    #[cfg(desktop)]
    {
        use tauri::{WebviewUrl, WebviewWindowBuilder};
        const FLOOR: &str = "floor";
        if let Some(w) = app.get_webview_window(FLOOR) {
            let _ = w.show();
            return Ok("focused".into());
        }
        if !path.starts_with("/screen") {
            return Err("not the floor screen".into());
        }
        let main = app
            .get_webview_window(crate::MAIN)
            .ok_or_else(|| "no main window".to_string())?;
        let url = main
            .url()
            .map_err(|e| e.to_string())?
            .join(&path)
            .map_err(|e| e.to_string())?;
        let here = main
            .current_monitor()
            .ok()
            .flatten()
            .map(|m| m.name().cloned());
        let target = main
            .available_monitors()
            .unwrap_or_default()
            .into_iter()
            .find(|m| Some(m.name().cloned()) != here);
        let mut b = WebviewWindowBuilder::new(&app, FLOOR, WebviewUrl::External(url))
            .title("T-DJ · Floor screen")
            .inner_size(1280.0, 720.0)
            .focused(false);
        if let Some(m) = &target {
            let s = m.scale_factor();
            let p = m.position();
            b = b.position(p.x as f64 / s, p.y as f64 / s).fullscreen(true);
        }
        b.build().map_err(|e| e.to_string())?;
        let _ = main.set_focus();
        return Ok(if target.is_some() { "placed" } else { "window" }.into());
    }
    #[cfg(mobile)]
    {
        let _ = (app, path);
        Err("On iPhone and iPad, show the Floor screen with AirPlay screen mirroring, or open the room's screen link on another device.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::secrets::{Memory, SecretStore, SPOTIFY_REFRESH, SPOTIFY_REFRESH_CLIENT};
    use serde_json::{json, Value};
    use std::future::Future;
    use std::pin::Pin;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};
    use std::task::{Context, Poll};
    use tauri::async_runtime::{block_on, spawn, Mutex as Gate};

    /// gives the other task a turn (a request that takes a moment)
    struct Turn(u8);
    impl Future for Turn {
        type Output = ();
        fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
            if self.0 == 0 {
                return Poll::Ready(());
            }
            self.0 -= 1;
            cx.waker().wake_by_ref();
            Poll::Pending
        }
    }

    struct Session {
        cache: Mutex<Option<net::SpotifyAccess>>,
        gate: Gate<()>,
        secrets: Memory,
        requests: AtomicUsize,
    }
    fn session(refresh: Option<&str>) -> Arc<Session> {
        let secrets = Memory::default();
        if let Some(r) = refresh {
            secrets.set(SPOTIFY_REFRESH, r).unwrap();
        }
        Arc::new(Session {
            cache: Mutex::new(None),
            gate: Gate::new(()),
            secrets,
            requests: AtomicUsize::new(0),
        })
    }
    fn now() -> u64 {
        1_000_000
    }
    const CLIENT: &str = "0123456789abcdef0123456789abcdef";
    const OTHER: &str = "fedcba9876543210fedcba9876543210";

    #[test]
    fn a_session_another_client_id_made_is_ended_not_refreshed() {
        // 2026-12 (the owner, 1.1.4: "Spotify still refuses me"): the Keychain kept the built-in app's session
        // after the DJ's own Client ID was saved (or the build's ID changed); it was refreshed with the new ID
        let s = session(Some("refresh-1"));
        s.secrets.set(SPOTIFY_REFRESH_CLIENT, OTHER).unwrap();
        *s.cache.lock().unwrap() = Some(net::SpotifyAccess {
            access: "old-app".into(),
            expires: now() + 600_000,
            scopes: vec![],
        });
        assert_eq!(block_on(access(s.clone(), rotated)), Ok(None));
        assert_eq!(s.requests.load(Ordering::SeqCst), 0);
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH), None);
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH_CLIENT), None);
        assert_eq!(*s.cache.lock().unwrap(), None);
    }

    #[test]
    fn a_session_without_its_client_id_is_kept_and_learns_it() {
        // a session from 1.1.4 or older: no Client ID next to it
        let s = session(Some("refresh-1"));
        let a = block_on(access(s.clone(), rotated)).unwrap().unwrap();
        assert_eq!(a.access, "access-2");
        assert_eq!(
            s.secrets.get(SPOTIFY_REFRESH_CLIENT).as_deref(),
            Some(CLIENT)
        );
        // and the same Client ID keeps using it
        s.secrets.set(SPOTIFY_REFRESH_CLIENT, CLIENT).unwrap();
        assert!(block_on(access(s.clone(), rotated)).unwrap().is_some());
    }
    /// one call of `spotify_access_once` whose refresh answers `answer` (given the refresh token it was sent)
    async fn access(
        s: Arc<Session>,
        answer: fn(&str) -> Result<Value, net::RefreshError>,
    ) -> Result<Option<net::SpotifyAccess>, net::NetError> {
        let counted = s.clone();
        spotify_access_once(
            &s.cache,
            &s.gate,
            &s.secrets,
            CLIENT,
            now,
            |refresh| async move {
                counted.requests.fetch_add(1, Ordering::SeqCst);
                Turn(8).await;
                answer(&refresh)
            },
        )
        .await
    }
    fn rotated(refresh: &str) -> Result<Value, net::RefreshError> {
        // Spotify rotates the refresh token: the old one is refused from now on
        if refresh != "refresh-1" {
            return Err(net::RefreshError::Gone);
        }
        Ok(json!({ "access_token": "access-2", "refresh_token": "refresh-2", "expires_in": 3600 }))
    }

    #[test]
    fn two_callers_at_once_make_one_refresh_and_both_get_its_token() {
        let s = session(Some("refresh-1"));
        let (a, b) = block_on(async {
            let a = spawn(access(s.clone(), rotated));
            let b = spawn(access(s.clone(), rotated));
            (a.await.unwrap(), b.await.unwrap())
        });
        assert_eq!(s.requests.load(Ordering::SeqCst), 1);
        assert_eq!(a.unwrap().unwrap().access, "access-2");
        assert_eq!(b.unwrap().unwrap().access, "access-2");
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH).as_deref(), Some("refresh-2"));
        // and the next call needs no request at all
        let c = block_on(access(s.clone(), rotated)).unwrap().unwrap();
        assert_eq!(c.access, "access-2");
        assert_eq!(s.requests.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_lost_connection_or_a_generic_400_keeps_the_keychain_token() {
        for answer in [
            (|_: &str| {
                Err(net::RefreshError::Kept(net::NetError::new(
                    "Can't reach Spotify.",
                    503,
                )))
            }) as fn(&str) -> Result<Value, net::RefreshError>,
            |_: &str| {
                Err(net::refresh_refusal(
                    400,
                    &json!({ "error": "invalid_request" }),
                ))
            },
            |_: &str| Err(net::refresh_refusal(400, &Value::Null)),
            |_: &str| Err(net::refresh_refusal(500, &Value::Null)),
            |_: &str| Err(net::refresh_refusal(429, &Value::Null)),
        ] {
            let s = session(Some("refresh-1"));
            let e = block_on(access(s.clone(), answer)).unwrap_err();
            assert_ne!(e.status, 401);
            assert_eq!(s.secrets.get(SPOTIFY_REFRESH).as_deref(), Some("refresh-1"));
            // the next call asks again, and a working network signs nobody in anew
            let a = block_on(access(s.clone(), rotated)).unwrap().unwrap();
            assert_eq!(a.access, "access-2");
        }
    }

    #[test]
    fn only_invalid_grant_signs_the_dj_out() {
        let s = session(Some("refresh-1"));
        let gone = |_: &str| {
            Err(net::refresh_refusal(
                400,
                &json!({ "error": "invalid_grant" }),
            ))
        };
        assert_eq!(block_on(access(s.clone(), gone)), Ok(None));
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH), None);
        // not signed in: no request
        assert_eq!(block_on(access(s.clone(), rotated)), Ok(None));
        assert_eq!(s.requests.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn a_sign_out_or_a_new_sign_in_during_the_refresh_wins() {
        // signed out while the request was on its way: its token is not kept
        let s = session(Some("refresh-1"));
        let at = &*s;
        let got = block_on(spotify_access_once(
            &s.cache,
            &s.gate,
            &s.secrets,
            CLIENT,
            now,
            |refresh| async move {
                at.secrets.delete(SPOTIFY_REFRESH).unwrap();
                rotated(&refresh)
            },
        ));
        assert_eq!(got, Ok(None));
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH), None);
        assert_eq!(*s.cache.lock().unwrap(), None);

        // signed in again while a refusal was on its way: the new session is not deleted
        let s = session(Some("refresh-1"));
        let at = &*s;
        let got = block_on(spotify_access_once(
            &s.cache,
            &s.gate,
            &s.secrets,
            CLIENT,
            now,
            |_| async move {
                at.secrets.set(SPOTIFY_REFRESH, "refresh-9").unwrap();
                Err(net::RefreshError::Gone)
            },
        ));
        assert_eq!(got, Ok(None));
        assert_eq!(s.secrets.get(SPOTIFY_REFRESH).as_deref(), Some("refresh-9"));
    }

    #[test]
    fn a_token_that_is_still_good_needs_no_request() {
        let s = session(Some("refresh-1"));
        let good = net::SpotifyAccess {
            access: "access-1".into(),
            expires: now() + 600_000,
            scopes: vec![],
        };
        *s.cache.lock().unwrap() = Some(good.clone());
        assert_eq!(block_on(access(s.clone(), rotated)), Ok(Some(good)));
        assert_eq!(s.requests.load(Ordering::SeqCst), 0);
        // inside its last minute it is renewed
        s.cache.lock().unwrap().as_mut().unwrap().expires = now() + 30_000;
        let a = block_on(access(s.clone(), rotated)).unwrap().unwrap();
        assert_eq!(a.access, "access-2");
    }
}
