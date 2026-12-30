//! Secrets on the device: the DJ's model keys (BYOK) and the Spotify session, in the OS keychain (macOS Keychain,
//! iPadOS Keychain) through the `keyring` crate. The page never reads a secret back: it may only store one, ask
//! whether one exists, or delete it; the native side uses them for its own requests (`net.rs`).

use std::collections::HashMap;
use std::sync::Mutex;

/// The Keychain service every TDJ item lives under.
pub const SERVICE: &str = "com.ariomoniri.tdj";

/// Names the page may write: one model key per provider, the DJ's own Spotify Client ID and the DJ's own YouTube key
/// (byo.rs), and the two lyrics keys (lyrics_fetch). Spotify tokens and the Dropbox / Google refresh tokens are written by `net.rs` and `byo.rs` only.
pub fn page_may_write(name: &str) -> bool {
    matches!(
        name,
        "ai.anthropic"
            | "ai.openai"
            | "ai.gemini"
            | "ai.openrouter"
            | SPOTIFY_OWN_CLIENT
            | "byo.youtube"
            | "lyrics.musixmatch"
            | "lyrics.genius"
    )
}

pub const SPOTIFY_REFRESH: &str = "spotify.refresh";
/// 2026-12: the Client ID that made the refresh token above. A refresh token belongs to one Spotify app; refreshed
/// with another (the DJ's own ID saved, removed, or a build with another built-in ID) Spotify answers
/// `invalid_client` (kept as an error, never a sign-out) or hands back a token of the old app, which /v1/me refuses
/// with 403 for a DJ that app does not list. Native-only: the page can neither read nor write it.
pub const SPOTIFY_REFRESH_CLIENT: &str = "spotify.refresh_client";
/// "Use my own Spotify app" (Settings → Connections → Spotify): the DJ's own Client ID, kept on this device. Public
/// (PKCE needs no secret), so the page may read it back through `get_native_info`; the tokens stay native-only.
pub const SPOTIFY_OWN_CLIENT: &str = "spotify.client_id";

pub trait SecretStore: Send + Sync {
    fn get(&self, name: &str) -> Option<String>;
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
    fn delete(&self, name: &str) -> Result<(), String>;
}

/// The OS keychain.
pub struct Keychain;

impl SecretStore for Keychain {
    fn get(&self, name: &str) -> Option<String> {
        keyring::Entry::new(SERVICE, name).ok()?.get_password().ok()
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        keyring::Entry::new(SERVICE, name)
            .and_then(|e| e.set_password(value))
            .map_err(|_| "The key could not be saved in your Keychain.".to_string())
    }
    fn delete(&self, name: &str) -> Result<(), String> {
        match keyring::Entry::new(SERVICE, name).and_then(|e| e.delete_credential()) {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(_) => Err("The key could not be removed from your Keychain.".into()),
        }
    }
}

/// In memory: tests, and platforms without a keychain (Linux development builds).
#[derive(Default)]
pub struct Memory(Mutex<HashMap<String, String>>);

impl SecretStore for Memory {
    fn get(&self, name: &str) -> Option<String> {
        self.0.lock().unwrap().get(name).cloned()
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        self.0
            .lock()
            .unwrap()
            .insert(name.to_string(), value.to_string());
        Ok(())
    }
    fn delete(&self, name: &str) -> Result<(), String> {
        self.0.lock().unwrap().remove(name);
        Ok(())
    }
}

/// Remembers what the store answered while the app runs. macOS asks for the login keychain password on a read of
/// an item another build of the app wrote (the DMG after the App Store build, or the other way round) unless the DJ
/// chose "Always Allow"; `get_native_info` reads on every call, so without this the question came back all the
/// time. With it: at most once per item per launch. A refused or missing item stays missing until the next launch
/// or the next write.
pub struct Cached<S: SecretStore> {
    inner: S,
    seen: Mutex<HashMap<String, Option<String>>>,
}

impl<S: SecretStore> Cached<S> {
    pub fn new(inner: S) -> Self {
        Cached {
            inner,
            seen: Mutex::new(HashMap::new()),
        }
    }
}

impl<S: SecretStore> SecretStore for Cached<S> {
    fn get(&self, name: &str) -> Option<String> {
        if let Some(v) = self.seen.lock().unwrap().get(name) {
            return v.clone();
        }
        // read outside the lock: the keychain question can stay on screen for a long time
        let v = self.inner.get(name);
        self.seen
            .lock()
            .unwrap()
            .entry(name.to_string())
            .or_insert(v)
            .clone()
    }
    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        self.inner.set(name, value)?;
        self.seen
            .lock()
            .unwrap()
            .insert(name.to_string(), Some(value.to_string()));
        Ok(())
    }
    fn delete(&self, name: &str) -> Result<(), String> {
        self.inner.delete(name)?;
        self.seen.lock().unwrap().insert(name.to_string(), None);
        Ok(())
    }
}

/// The store this build uses: the Keychain on Apple platforms, memory elsewhere (a Linux check run keeps nothing).
pub fn platform_store() -> Box<dyn SecretStore> {
    if cfg!(any(target_os = "macos", target_os = "ios")) {
        Box::new(Cached::new(Keychain))
    } else {
        Box::new(Memory::default())
    }
}

/// `secret_set` from the page: only allowed names, trimmed, empty means delete.
pub fn page_set(store: &dyn SecretStore, name: &str, value: &str) -> Result<(), String> {
    if !page_may_write(name) {
        return Err("Unknown key.".into());
    }
    let v = value.trim();
    if v.is_empty() {
        return store.delete(name);
    }
    if name == SPOTIFY_OWN_CLIENT {
        if !crate::spotify::valid_client_id(v) {
            return Err("That does not look like a Spotify Client ID.".into());
        }
        return store.set(name, v);
    }
    if v.len() > 4096 || v.chars().any(|c| c.is_control()) {
        return Err("That does not look like an API key.".into());
    }
    store.set(name, v)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[derive(Default)]
    struct Counting {
        inner: Memory,
        reads: AtomicUsize,
    }
    impl SecretStore for Counting {
        fn get(&self, name: &str) -> Option<String> {
            self.reads.fetch_add(1, Ordering::SeqCst);
            self.inner.get(name)
        }
        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            self.inner.set(name, value)
        }
        fn delete(&self, name: &str) -> Result<(), String> {
            self.inner.delete(name)
        }
    }

    #[test]
    fn the_keychain_is_asked_once_per_item_per_launch() {
        let c = Cached::new(Counting::default());
        c.inner.inner.set("spotify.refresh", "r1").unwrap();
        for _ in 0..5 {
            assert_eq!(c.get("spotify.refresh").as_deref(), Some("r1"));
            assert_eq!(c.get(SPOTIFY_OWN_CLIENT), None);
        }
        // one read for the item that exists, one for the one that does not
        assert_eq!(c.inner.reads.load(Ordering::SeqCst), 2);
        // writes and deletes are seen at once, without another read
        c.set(SPOTIFY_OWN_CLIENT, "0123456789abcdef0123456789abcdef")
            .unwrap();
        assert!(c.get(SPOTIFY_OWN_CLIENT).is_some());
        c.delete("spotify.refresh").unwrap();
        assert_eq!(c.get("spotify.refresh"), None);
        assert_eq!(c.inner.inner.get("spotify.refresh"), None);
        assert_eq!(c.inner.reads.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn the_page_writes_model_keys_only() {
        let s = Memory::default();
        assert!(page_set(&s, "ai.anthropic", " sk-ant-x ").is_ok());
        assert_eq!(s.get("ai.anthropic").as_deref(), Some("sk-ant-x"));
        assert!(page_set(&s, SPOTIFY_REFRESH, "stolen").is_err());
        assert!(page_set(&s, "ai.other", "x").is_err());
        assert!(page_set(&s, "byo.youtube", "AIza-fake").is_ok());
        assert!(page_set(&s, "byo.dropbox.refresh", "stolen").is_err());
        assert!(page_set(&s, "ai.openai", "a\nb").is_err());
        page_set(&s, "ai.anthropic", "").unwrap();
        assert!(s.get("ai.anthropic").is_none());
    }

    #[test]
    fn the_djs_own_spotify_client_id_is_kept_on_the_device() {
        let s = Memory::default();
        page_set(&s, SPOTIFY_OWN_CLIENT, " 0123456789abcdef0123456789abcdef ").unwrap();
        assert_eq!(
            s.get(SPOTIFY_OWN_CLIENT).as_deref(),
            Some("0123456789abcdef0123456789abcdef")
        );
        assert!(page_set(&s, SPOTIFY_OWN_CLIENT, "not an id!").is_err());
        page_set(&s, SPOTIFY_OWN_CLIENT, "").unwrap();
        assert!(s.get(SPOTIFY_OWN_CLIENT).is_none());
    }
}
