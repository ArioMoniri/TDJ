//! Crash reports for the native side, kept on the device.
//!
//! A panic anywhere in the app writes one small text file to `<app data>/crashes/` before the process ends (release
//! builds abort on panic; the hook runs first). On the next launch the page asks for them (`crash_list`), takes them
//! into its own on-device log (apps/web `lib/crash/log.ts`, where the DJ reads, copies or clears them under
//! Settings → About) and removes the files (`crash_clear`). Nothing is sent anywhere.
//!
//! What is written: the panic message, where in the source it happened, the thread, the app version and platform,
//! and a backtrace. No user data; the page redacts the text again before it stores it.
//!
//! Not covered: a crash the system delivers without a panic (a bad memory access in a system framework). Those go
//! to Apple's own crash reports, which the DJ shares with the developer from the system's settings.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

/// At most this many files are kept (the oldest go first).
const KEEP: usize = 10;
/// One report is cut at this many bytes.
const MAX_BYTES: usize = 8 * 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Report {
    /// when it happened, milliseconds since 1970
    pub at: u64,
    pub text: String,
}

pub fn dir(data_dir: &Path) -> PathBuf {
    data_dir.join("crashes")
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

/// The report's text: the first line is the message (the page shows it as the title).
pub fn format(message: &str, location: &str, thread: &str, backtrace: &str) -> String {
    let mut text = format!(
        "panicked at {location}: {message}\nT-DJ {} native · {} · thread {thread}\n{backtrace}",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS,
    );
    if text.len() > MAX_BYTES {
        let mut cut = MAX_BYTES;
        while !text.is_char_boundary(cut) {
            cut -= 1;
        }
        text.truncate(cut);
    }
    text
}

/// Writes one report and keeps the newest `KEEP`. Never panics (it runs inside the panic hook).
pub fn write(dir: &Path, at: u64, text: &str) {
    if fs::create_dir_all(dir).is_err() {
        return;
    }
    let _ = fs::write(dir.join(format!("crash-{at}.txt")), text);
    let mut all = files(dir);
    while all.len() > KEEP {
        let (_, oldest) = all.remove(0);
        let _ = fs::remove_file(oldest);
    }
}

/// The report files, oldest first.
fn files(dir: &Path) -> Vec<(u64, PathBuf)> {
    let mut out: Vec<(u64, PathBuf)> = fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let at = name
                .strip_prefix("crash-")?
                .strip_suffix(".txt")?
                .parse()
                .ok()?;
            Some((at, e.path()))
        })
        .collect();
    out.sort();
    out
}

pub fn list(dir: &Path) -> Vec<Report> {
    files(dir)
        .into_iter()
        .filter_map(|(at, path)| {
            let text = fs::read_to_string(path).ok()?;
            Some(Report { at, text })
        })
        .collect()
}

pub fn clear(dir: &Path) {
    for (_, path) in files(dir) {
        let _ = fs::remove_file(path);
    }
}

/// Installs the panic hook. The earlier hook still runs (the message keeps going to stderr).
pub fn install(data_dir: &Path) {
    let dir = dir(data_dir);
    let before = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        let message = info
            .payload()
            .downcast_ref::<&str>()
            .map(|s| (*s).to_string())
            .or_else(|| info.payload().downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "unknown panic".into());
        let location = info
            .location()
            .map(|l| format!("{}:{}:{}", l.file(), l.line(), l.column()))
            .unwrap_or_else(|| "unknown".into());
        let thread = std::thread::current()
            .name()
            .unwrap_or("unnamed")
            .to_string();
        let backtrace = std::backtrace::Backtrace::force_capture().to_string();
        write(
            &dir,
            now_ms(),
            &format(&message, &location, &thread, &backtrace),
        );
        before(info);
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_report_is_written_listed_and_cleared() {
        let tmp = tempfile::tempdir().unwrap();
        let d = dir(tmp.path());
        assert!(list(&d).is_empty());
        write(
            &d,
            1000,
            &format("boom", "src/audio.rs:10:5", "main", "0: frame"),
        );
        let all = list(&d);
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].at, 1000);
        assert!(all[0]
            .text
            .starts_with("panicked at src/audio.rs:10:5: boom\n"));
        assert!(all[0].text.contains(env!("CARGO_PKG_VERSION")));
        clear(&d);
        assert!(list(&d).is_empty());
    }

    #[test]
    fn only_the_newest_are_kept_oldest_first() {
        let tmp = tempfile::tempdir().unwrap();
        let d = dir(tmp.path());
        for at in 1..=(KEEP as u64 + 5) {
            write(&d, at, "x");
        }
        let all = list(&d);
        assert_eq!(all.len(), KEEP);
        assert_eq!(all[0].at, 6);
        assert_eq!(all[KEEP - 1].at, KEEP as u64 + 5);
    }

    #[test]
    fn a_long_report_is_cut_on_a_character_boundary() {
        let text = format(&"é".repeat(MAX_BYTES), "a.rs:1:1", "main", "");
        assert!(text.len() <= MAX_BYTES);
    }

    #[test]
    fn other_files_in_the_folder_are_left_alone() {
        let tmp = tempfile::tempdir().unwrap();
        let d = dir(tmp.path());
        write(&d, 5, "x");
        fs::write(d.join("notes.txt"), "mine").unwrap();
        clear(&d);
        assert!(d.join("notes.txt").exists());
    }

    #[test]
    fn the_hook_writes_a_report_when_a_thread_panics() {
        let tmp = tempfile::tempdir().unwrap();
        install(tmp.path());
        let _ = std::thread::Builder::new()
            .name("worker".into())
            .spawn(|| panic!("hook test"))
            .unwrap()
            .join();
        let _ = std::panic::take_hook();
        let all = list(&dir(tmp.path()));
        // other tests may panic on purpose while the hook is in place: look for this one
        let mine = all.iter().find(|r| r.text.contains("hook test")).unwrap();
        assert!(mine.text.contains("thread worker"));
    }
}
