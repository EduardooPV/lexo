use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

use crate::settings::{load_settings, persist_settings, Settings};
use crate::state::AppState;
use crate::tray::refresh_tray;

/// Registers every combination it can. One that is invalid or already taken by
/// another app is reported, and does not cost the user the others.
fn register_each(
    wanted: &[(&str, &str)],
    mut register: impl FnMut(Shortcut) -> Result<(), String>,
) -> Result<(), String> {
    let mut registered: Vec<Shortcut> = Vec::new();
    let mut problems = Vec::new();
    for (label, combo) in wanted {
        let combo = combo.trim();
        if combo.is_empty() {
            continue;
        }
        let Ok(parsed) = combo.parse::<Shortcut>() else {
            problems.push(format!("{label}: '{combo}' is not a valid shortcut."));
            continue;
        };
        if registered.contains(&parsed) {
            problems.push(format!("{label}: '{combo}' is already used by Lexo."));
            continue;
        }
        match register(parsed) {
            Ok(()) => registered.push(parsed),
            Err(error) => {
                eprintln!("Could not register '{combo}': {error}");
                problems.push(format!("{label}: '{combo}' is in use by another app."));
            }
        }
    }
    if problems.is_empty() {
        Ok(())
    } else {
        Err(problems.join(" "))
    }
}

/// The outcome is also kept for the popup, which may not be listening yet when
/// the shortcuts are registered at startup.
pub(crate) fn register_global_shortcuts(
    app: &AppHandle,
    settings: &Settings,
) -> Result<(), String> {
    let shortcuts = app.global_shortcut();
    let _ = shortcuts.unregister_all();

    let result = if settings.shortcuts_paused {
        Ok(())
    } else {
        register_each(
            &[
                ("Open the translator", &settings.hotkey),
                ("Translate the selection", &settings.selection_hotkey),
                ("Translate a region", &settings.ocr_hotkey),
            ],
            |shortcut| {
                shortcuts
                    .register(shortcut)
                    .map_err(|error| error.to_string())
            },
        )
    };
    if let Ok(mut problem) = app.state::<AppState>().shortcut_problem.lock() {
        *problem = result.clone().err();
    }
    result
}

#[tauri::command]
pub fn update_shortcuts(app: AppHandle) -> Result<(), String> {
    let settings = load_settings(&app);
    register_global_shortcuts(&app, &settings)
}

#[tauri::command]
pub fn shortcut_problem(app: AppHandle) -> Option<String> {
    app.state::<AppState>()
        .shortcut_problem
        .lock()
        .ok()?
        .clone()
}

pub(crate) fn set_shortcuts_paused(app: &AppHandle, paused: bool) -> Result<(), String> {
    let settings = persist_settings(app, |settings| {
        settings.shortcuts_paused = paused;
        true
    })?;
    refresh_tray(app, paused);
    register_global_shortcuts(app, &settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn shortcut(combo: &str) -> Shortcut {
        combo.parse().unwrap()
    }

    #[test]
    fn a_taken_shortcut_is_reported_without_costing_the_others() {
        let mut registered = Vec::new();
        let result = register_each(
            &[("Open", "Alt+R"), ("Selection", "Alt+T"), ("OCR", "Alt+S")],
            |candidate| {
                if candidate == shortcut("Alt+R") {
                    return Err("taken".into());
                }
                registered.push(candidate);
                Ok(())
            },
        );
        assert_eq!(registered, [shortcut("Alt+T"), shortcut("Alt+S")]);
        assert_eq!(
            result.unwrap_err(),
            "Open: 'Alt+R' is in use by another app."
        );
    }

    #[test]
    fn reports_invalid_and_repeated_combinations_and_skips_empty_ones() {
        let mut count = 0;
        let problem = register_each(
            &[
                ("Open", "Alt+R"),
                ("Selection", "alt+r"),
                ("OCR", "nonsense"),
                ("None", " "),
            ],
            |_| {
                count += 1;
                Ok(())
            },
        )
        .unwrap_err();
        assert_eq!(count, 1);
        assert!(problem.contains("Selection: 'alt+r' is already used by Lexo."));
        assert!(problem.contains("OCR: 'nonsense' is not a valid shortcut."));
        assert!(!problem.contains("None"));
    }
}
