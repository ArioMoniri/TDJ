//! 2026-12 — sync through a folder the DJ picks (docs/SYNC.md → Sync folder). The Developer ID DMG has no iCloud
//! container (icloud.rs), and the apps no longer have a sync server; any folder that a sync service copies between
//! the DJ's computers works instead: a folder in iCloud Drive, Dropbox, Google Drive for desktop, OneDrive or
//! Syncthing. The page's sync engine writes the same sealed records it would write to iCloud, in the same layout
//! (`<folder>/T-DJ Sync/<space>/<record id>.tdjsync`), through `icloud::Folder`. The files hold ciphertext only; the
//! sync code never leaves the device, and nothing reaches T-DJ's author.
//!
//! The choice is kept in `syncfolder.json` in the app's data folder, with a security-scoped bookmark on macOS
//! (folders.rs → platform) so a sandboxed build can open it again after a relaunch.

use crate::icloud::{FileInfo, Folder};
use crate::{folders, AppState};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, State};

type Res<T> = Result<T, String>;

/// the folder T-DJ makes inside the one the DJ picked
pub const SUBDIR: &str = "T-DJ Sync";
const FILE: &str = "syncfolder.json";

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Choice {
    pub path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub bookmark: Option<String>,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Status {
    pub available: bool,
    /// the picked folder's own name (never its full path)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// "none" (no folder chosen), "missing" (gone or unreadable), "unsupported" (iPhone and iPad)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub reason: Option<&'static str>,
}

pub fn load(dir: &Path) -> Option<Choice> {
    std::fs::read_to_string(dir.join(FILE))
        .ok()
        .and_then(|s| serde_json::from_str::<Choice>(&s).ok())
        .filter(|c| !c.path.is_empty())
}
pub fn save(dir: &Path, c: &Choice) -> Res<()> {
    std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    std::fs::write(
        dir.join(FILE),
        serde_json::to_vec_pretty(c).expect("serialise"),
    )
    .map_err(|e| e.to_string())
}
pub fn clear(dir: &Path) -> Res<()> {
    match std::fs::remove_file(dir.join(FILE)) {
        Ok(()) => Ok(()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(e) => Err(e.to_string()),
    }
}

/// The records' root inside a chosen folder, when the chosen folder still exists.
pub fn root_of(c: &Choice, open: &dyn Fn(&str) -> Option<PathBuf>) -> Option<PathBuf> {
    let base = c
        .bookmark
        .as_deref()
        .and_then(open)
        .unwrap_or_else(|| PathBuf::from(&c.path));
    base.is_dir().then(|| base.join(SUBDIR))
}

pub fn status_of(c: Option<&Choice>, open: &dyn Fn(&str) -> Option<PathBuf>) -> Status {
    let Some(c) = c else {
        return Status {
            available: false,
            name: None,
            reason: Some("none"),
        };
    };
    let name = Path::new(&c.path)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned());
    match root_of(c, open) {
        Some(_) => Status {
            available: true,
            name,
            reason: None,
        },
        None => Status {
            available: false,
            name,
            reason: Some("missing"),
        },
    }
}

fn open_bookmark(b: &str) -> Option<PathBuf> {
    folders::platform::open(b)
}

fn folder(state: &AppState) -> Res<Folder> {
    let c = load(&state.data_dir).ok_or("No sync folder chosen.")?;
    root_of(&c, &open_bookmark)
        .map(Folder::new)
        .ok_or_else(|| "The sync folder is not there any more. Choose it again.".to_string())
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Res<T> + Send + 'static) -> Res<T> {
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- commands (capabilities/default.json)

#[tauri::command]
pub fn syncfolder_status(state: State<'_, AppState>) -> Status {
    if cfg!(target_os = "ios") {
        return Status {
            available: false,
            name: None,
            reason: Some("unsupported"),
        };
    }
    status_of(load(&state.data_dir).as_ref(), &open_bookmark)
}

/// Opens the folder picker; the folder chosen becomes the sync folder. None when the DJ cancels.
#[tauri::command]
pub async fn syncfolder_choose(app: AppHandle) -> Res<Option<Status>> {
    #[cfg(target_os = "ios")]
    {
        let _ = app;
        Err("A sync folder is for the Mac app. iPhone and iPad sync through iCloud.".into())
    }
    #[cfg(not(target_os = "ios"))]
    {
        use tauri_plugin_dialog::DialogExt;
        let (tx, rx) = std::sync::mpsc::channel();
        app.dialog()
            .file()
            .set_title("Choose a folder that syncs between your computers")
            .pick_folder(move |p| {
                let _ = tx.send(p);
            });
        let Some(picked) = rx.recv().ok().flatten() else {
            return Ok(None);
        };
        let path = picked.into_path().map_err(|e| e.to_string())?;
        let state = app.state::<AppState>();
        let c = Choice {
            path: path.to_string_lossy().into_owned(),
            bookmark: folders::platform::bookmark(&path),
        };
        save(&state.data_dir, &c)?;
        Ok(Some(status_of(Some(&c), &open_bookmark)))
    }
}

/// Stops using the folder. The records in it stay (other computers may still read them).
#[tauri::command]
pub fn syncfolder_clear(state: State<'_, AppState>) -> Res<()> {
    clear(&state.data_dir)
}

#[tauri::command]
pub async fn syncfolder_list(app: AppHandle, space: String) -> Res<Vec<FileInfo>> {
    blocking(move || folder(&app.state::<AppState>())?.list(&space, &|_| {})).await
}

#[tauri::command]
pub async fn syncfolder_read(app: AppHandle, space: String, name: String) -> Res<Option<String>> {
    blocking(move || folder(&app.state::<AppState>())?.read(&space, &name)).await
}

#[tauri::command]
pub async fn syncfolder_write(
    app: AppHandle,
    space: String,
    name: String,
    data: String,
) -> Res<()> {
    blocking(move || folder(&app.state::<AppState>())?.write(&space, &name, &data)).await
}

#[tauri::command]
pub async fn syncfolder_remove(app: AppHandle, space: String) -> Res<()> {
    blocking(move || folder(&app.state::<AppState>())?.remove(&space)).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const SPACE: &str = "abcdefghijklmnopqrstuvwxyzABCDEF";
    const NAME: &str = "AAAAAAAAAAAAAAAAAAAAAA.tdjsync";
    fn none(_: &str) -> Option<PathBuf> {
        None
    }

    #[test]
    fn the_choice_is_kept_and_cleared() {
        let data = tempfile::tempdir().unwrap();
        assert_eq!(load(data.path()), None);
        let c = Choice {
            path: "/Users/dj/Dropbox".into(),
            bookmark: Some("Ym9vaw==".into()),
        };
        save(data.path(), &c).unwrap();
        assert_eq!(load(data.path()), Some(c));
        clear(data.path()).unwrap();
        clear(data.path()).unwrap();
        assert_eq!(load(data.path()), None);
    }

    #[test]
    fn status_names_the_folder_never_the_path() {
        assert_eq!(status_of(None, &none).reason, Some("none"));
        let gone = Choice {
            path: "/nowhere/at/all/Dropbox".into(),
            bookmark: None,
        };
        let s = status_of(Some(&gone), &none);
        assert!(!s.available);
        assert_eq!(s.reason, Some("missing"));
        assert_eq!(s.name.as_deref(), Some("Dropbox"));
        let d = tempfile::tempdir().unwrap();
        let here = Choice {
            path: d.path().to_string_lossy().into_owned(),
            bookmark: None,
        };
        let s = status_of(Some(&here), &none);
        assert!(s.available);
        let json = serde_json::to_string(&s).unwrap();
        assert!(!json.contains(&*d.path().to_string_lossy()));
    }

    #[test]
    fn records_use_the_icloud_layout_in_a_subfolder() {
        let d = tempfile::tempdir().unwrap();
        let c = Choice {
            path: d.path().to_string_lossy().into_owned(),
            bookmark: None,
        };
        let root = root_of(&c, &none).unwrap();
        assert_eq!(root, d.path().join(SUBDIR));
        let f = Folder::new(&root);
        f.write(SPACE, NAME, "c2VhbGVk").unwrap();
        assert!(d.path().join(SUBDIR).join(SPACE).join(NAME).is_file());
        assert_eq!(f.list(SPACE, &|_| {}).unwrap().len(), 1);
        assert_eq!(f.read(SPACE, NAME).unwrap().as_deref(), Some("c2VhbGVk"));
        assert!(f.write("../escape", NAME, "x").is_err());
        f.remove(SPACE).unwrap();
        assert!(f.list(SPACE, &|_| {}).unwrap().is_empty());
    }

    #[test]
    fn a_bookmark_wins_over_the_stored_path() {
        let d = tempfile::tempdir().unwrap();
        let moved = d.path().to_path_buf();
        let c = Choice {
            path: "/old/place".into(),
            bookmark: Some("b".into()),
        };
        let open = move |_: &str| Some(moved.clone());
        assert_eq!(root_of(&c, &open), Some(d.path().join(SUBDIR)));
    }
}
