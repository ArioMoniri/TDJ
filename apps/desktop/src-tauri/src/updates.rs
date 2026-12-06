//! Self-update for the Developer ID (DMG) build only: `latest.json` on the newest GitHub Release
//! (scripts/release/latest-json.mjs), signed with the Tauri updater key. The dialog shows the release notes,
//! installs, then relaunches. The automatic check never prompts while the Booth is playing; a manual one then says
//! that the music will stop and offers "Install after the night" as the default (`prompt`). Checked on launch and
//! from Settings → About → "Check for Updates" (`check_updates`) or the app menu.
//!
//! The bundle was renamed TDJ.app → T-DJ.app in 1.0.1 (`productName`). The updater unpacks the archive's one
//! top-level `*.app` into the path of the app that is running (tauri-plugin-updater drops the first path component),
//! so an installed TDJ.app is replaced in place and keeps its name; what must not change is the executable inside
//! (`mainBinaryName`: Contents/MacOS/TDJ), which `restart` relaunches through its bundle. Tests below pin both.

use tauri::AppHandle;

/// What the DJ chose in the update dialog.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Choice {
    /// install and relaunch now
    Now,
    /// install and relaunch once the night is over (offered only while music plays)
    AfterNight,
    Later,
}

/// The update dialog: its text and its buttons, the default button first.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Prompt {
    pub message: String,
    pub buttons: Vec<(&'static str, Choice)>,
}

pub const INSTALL_NOW: &str = "Install and Relaunch";
pub const INSTALL_AFTER_NIGHT: &str = "Install after the night";
pub const INSTALL_NOW_PLAYING: &str = "Install Now and Stop the Music";
pub const LATER: &str = "Later";

/// The dialog for an update that was found. While a night is playing (a manual check: the automatic one waits),
/// it says that installing relaunches T-DJ and stops the music, and the default is to install after the night.
#[cfg_attr(not(feature = "updater"), allow(dead_code))]
pub fn prompt(version: &str, current: &str, notes: &str, playing: bool) -> Prompt {
    let head = format!("T-DJ {version} is available (you have {current}).");
    let notes = trim_notes(notes);
    if playing {
        return Prompt {
            message: format!(
                "{head}\n\nA night is playing. Installing relaunches T-DJ, so the music will stop. \
                 “{INSTALL_AFTER_NIGHT}” waits until the night is over, then installs and relaunches.\n\n{notes}"
            ),
            buttons: vec![
                (INSTALL_AFTER_NIGHT, Choice::AfterNight),
                (INSTALL_NOW_PLAYING, Choice::Now),
                (LATER, Choice::Later),
            ],
        };
    }
    Prompt {
        message: format!("{head}\n\n{notes}"),
        buttons: vec![(INSTALL_NOW, Choice::Now), (LATER, Choice::Later)],
    }
}

/// The button the dialog reported: by position (the system's own Yes / No / Ok answers) or by its label; a closed
/// dialog, or anything unknown, is "Later" (never an install nobody asked for).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Pressed<'a> {
    First,
    Second,
    Dismissed,
    Label(&'a str),
}

impl Prompt {
    #[cfg_attr(not(feature = "updater"), allow(dead_code))]
    pub fn choice(&self, pressed: Pressed<'_>) -> Choice {
        let at = |i: usize| self.buttons.get(i).map(|b| b.1);
        match pressed {
            Pressed::First => at(0),
            // (two buttons: the second is "Later" anyway)
            Pressed::Second => at(1),
            Pressed::Dismissed => None,
            Pressed::Label(l) => self.buttons.iter().find(|b| b.0 == l).map(|b| b.1),
        }
        .unwrap_or(Choice::Later)
    }
}

/// How long the night must have been over before a postponed update installs (a break between two sets is no end).
#[cfg_attr(not(feature = "updater"), allow(dead_code))]
pub const QUIET_BEFORE_INSTALL_SECS: u64 = 60;

/// A night is running: the Booth holds the night (src/power.rs) or the display awake.
#[cfg(feature = "updater")]
fn playing(app: &AppHandle) -> bool {
    use tauri::Manager;
    crate::power::night_on() || app.state::<crate::AppState>().keep_awake.is_on()
}

#[cfg(feature = "updater")]
static WAITING_FOR_NIGHT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

#[cfg(feature = "updater")]
pub fn check(app: AppHandle, manual: bool) {
    use std::sync::atomic::Ordering;
    use tauri_plugin_dialog::{
        DialogExt, MessageDialogButtons, MessageDialogKind, MessageDialogResult,
    };
    use tauri_plugin_updater::UpdaterExt;
    tauri::async_runtime::spawn(async move {
        if !manual && playing(&app) {
            return; // mid-night: ask another day
        }
        let update = match app.updater() {
            Ok(u) => u.check().await,
            Err(e) => Err(e),
        };
        match update {
            Ok(Some(update)) => {
                if WAITING_FOR_NIGHT.load(Ordering::Relaxed) {
                    if manual {
                        app.dialog()
                            .message(format!(
                                "T-DJ {} installs when the night is over.",
                                update.version
                            ))
                            .kind(MessageDialogKind::Info)
                            .blocking_show();
                    }
                    return;
                }
                let notes = update.body.clone().unwrap_or_default();
                let p = prompt(
                    &update.version,
                    &update.current_version,
                    &notes,
                    playing(&app),
                );
                let label = |i: usize| p.buttons[i].0.to_string();
                let buttons = if p.buttons.len() == 3 {
                    MessageDialogButtons::YesNoCancelCustom(label(0), label(1), label(2))
                } else {
                    MessageDialogButtons::OkCancelCustom(label(0), label(1))
                };
                let result = app
                    .dialog()
                    .message(p.message.clone())
                    .title("Update T-DJ")
                    .buttons(buttons)
                    .blocking_show_with_result();
                let choice = p.choice(match &result {
                    MessageDialogResult::Yes | MessageDialogResult::Ok => Pressed::First,
                    MessageDialogResult::No => Pressed::Second,
                    MessageDialogResult::Cancel => Pressed::Dismissed,
                    MessageDialogResult::Custom(l) => Pressed::Label(l),
                });
                match choice {
                    Choice::Later => return,
                    Choice::Now => {}
                    Choice::AfterNight => {
                        // the night goes on untouched; once it has been over for a minute, install and relaunch
                        WAITING_FOR_NIGHT.store(true, Ordering::Relaxed);
                        let handle = app.clone();
                        let _ = tauri::async_runtime::spawn_blocking(move || {
                            let mut quiet = 0u64;
                            while quiet < QUIET_BEFORE_INSTALL_SECS {
                                std::thread::sleep(std::time::Duration::from_secs(5));
                                quiet = if playing(&handle) { 0 } else { quiet + 5 };
                            }
                        })
                        .await;
                        WAITING_FOR_NIGHT.store(false, Ordering::Relaxed);
                    }
                }
                match update.download_and_install(|_, _| {}, || {}).await {
                    Ok(()) => app.restart(),
                    Err(e) => {
                        app.dialog()
                            .message(format!(
                                "T-DJ couldn't install the update: {e}\n\nDownload it from the T-DJ page on GitHub instead."
                            ))
                            .kind(MessageDialogKind::Warning)
                            .blocking_show();
                    }
                }
            }
            Ok(None) if manual => {
                app.dialog()
                    .message("You have the newest T-DJ.")
                    .kind(MessageDialogKind::Info)
                    .blocking_show();
            }
            Err(e) if manual => {
                app.dialog()
                    .message(format!("T-DJ couldn't check for updates: {e}"))
                    .kind(MessageDialogKind::Warning)
                    .blocking_show();
            }
            _ => {}
        }
    });
}

#[cfg(not(feature = "updater"))]
pub fn check(_app: AppHandle, _manual: bool) {}

/// Release notes in a dialog: plain text, at most 1,200 characters, Markdown bullets kept readable.
#[cfg_attr(not(feature = "updater"), allow(dead_code))]
pub fn trim_notes(notes: &str) -> String {
    let plain: String = notes
        .lines()
        .filter(|l| !l.trim_start().starts_with("<!--"))
        .map(|l| {
            l.trim_start_matches('#')
                .trim_start()
                .replacen("* ", "• ", 1)
                .replacen("- ", "• ", 1)
        })
        .collect::<Vec<_>>()
        .join("\n");
    let plain = plain.trim();
    if plain.chars().count() <= 1200 {
        return plain.to_string();
    }
    let cut: String = plain.chars().take(1200).collect();
    format!("{}…", cut.trim_end())
}

#[cfg(test)]
mod tests {
    use super::{prompt, Choice, Pressed};

    /// 2026-12: a manual check during a night offered "Install and Relaunch" with no word about the music.
    #[test]
    fn while_a_night_plays_the_prompt_says_the_music_stops_and_defaults_to_after_the_night() {
        let p = prompt("1.2.0", "1.0.1", "- Faster", true);
        assert!(p.message.contains("the music will stop"), "{}", p.message);
        assert!(p
            .message
            .contains("T-DJ 1.2.0 is available (you have 1.0.1)."));
        assert!(p.message.contains("• Faster"));
        // the default (first) button never stops the night
        assert_eq!(
            p.buttons[0],
            ("Install after the night", Choice::AfterNight)
        );
        assert_eq!(p.buttons.len(), 3);
        // the button that installs now says what it costs; none is the plain "Install and Relaunch"
        let now: Vec<_> = p.buttons.iter().filter(|b| b.1 == Choice::Now).collect();
        assert_eq!(now.len(), 1);
        assert!(now[0].0.contains("Stop the Music"));
        assert!(p.buttons.iter().all(|b| b.0 != super::INSTALL_NOW));
        assert_eq!(p.buttons[2].1, Choice::Later);
    }

    #[test]
    fn with_no_night_playing_the_prompt_is_the_plain_one() {
        let p = prompt("1.2.0", "1.0.1", "- Faster", false);
        assert!(!p.message.contains("music"));
        assert_eq!(
            p.buttons,
            vec![
                ("Install and Relaunch", Choice::Now),
                ("Later", Choice::Later)
            ]
        );
    }

    #[test]
    fn the_pressed_button_is_read_by_position_or_label_and_a_closed_dialog_installs_nothing() {
        let night = prompt("1.2.0", "1.0.1", "", true);
        assert_eq!(night.choice(Pressed::First), Choice::AfterNight);
        assert_eq!(night.choice(Pressed::Second), Choice::Now);
        assert_eq!(night.choice(Pressed::Dismissed), Choice::Later);
        assert_eq!(
            night.choice(Pressed::Label("Install after the night")),
            Choice::AfterNight
        );
        assert_eq!(
            night.choice(Pressed::Label("Install Now and Stop the Music")),
            Choice::Now
        );
        assert_eq!(night.choice(Pressed::Label("Later")), Choice::Later);
        assert_eq!(night.choice(Pressed::Label("?")), Choice::Later);
        let plain = prompt("1.2.0", "1.0.1", "", false);
        assert_eq!(plain.choice(Pressed::First), Choice::Now);
        assert_eq!(plain.choice(Pressed::Second), Choice::Later);
        assert_eq!(plain.choice(Pressed::Dismissed), Choice::Later);
        assert_eq!(
            plain.choice(Pressed::Label("Install and Relaunch")),
            Choice::Now
        );
    }

    #[test]
    fn notes_are_trimmed_and_plain() {
        assert_eq!(
            super::trim_notes("## What's new\n- Pre-listen\n* Faster"),
            "What's new\n• Pre-listen\n• Faster"
        );
        let long = "x".repeat(5000);
        assert_eq!(super::trim_notes(&long).chars().count(), 1201);
    }

    /// The updater replaces the running bundle in place (an installed TDJ.app stays TDJ.app with T-DJ inside) and
    /// relaunches its executable: the executable's name and the bundle ID must never change between versions.
    #[test]
    fn an_installed_tdj_app_is_replaced_in_place() {
        let conf: serde_json::Value =
            serde_json::from_str(include_str!("../tauri.conf.json")).unwrap();
        assert_eq!(conf["productName"], "T-DJ");
        assert_eq!(
            conf["mainBinaryName"], "TDJ",
            "1.0.0 shipped Contents/MacOS/TDJ: keep it, or installed copies relaunch nothing"
        );
        assert_eq!(conf["identifier"], "com.ariomoniri.tdj");
        // the committed config never names an updater endpoint or key: only the DMG build adds them
        // (scripts/release/mac-build.sh → --features updater + plugins.updater), so store builds cannot update
        assert!(conf["plugins"].get("updater").is_none());
        let script = include_str!("../../../../scripts/release/mac-build.sh");
        assert!(script.contains("--features updater"));
        assert!(script.contains("releases/latest/download/latest.json"));
        // the Mac App Store and iOS builds are built without the feature
        for line in script
            .lines()
            .filter(|l| l.contains("tauri build") || l.contains("tauri ios build"))
        {
            if line.contains("mas.json") || line.contains("ios build") {
                assert!(!line.contains("updater"), "{line}");
            }
        }
    }
}
