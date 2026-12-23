use tauri::AppHandle;
use tauri_plugin_autostart::ManagerExt;

#[tauri::command]
pub fn set_autostart(app: AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    if enabled {
        manager.enable().map_err(|e| e.to_string())
    } else {
        manager.disable().map_err(|e| e.to_string())
    }
}

#[tauri::command]
pub fn get_autostart(app: AppHandle) -> bool {
    app.autolaunch().is_enabled().unwrap_or(false)
}

/// An update can move the executable, so a registration the user asked for is
/// written again. Development builds must not take over the installed app's.
pub(crate) fn refresh_autostart(app: &AppHandle) {
    let manager = app.autolaunch();
    if !cfg!(debug_assertions) && manager.is_enabled().unwrap_or(false) {
        let _ = manager.enable();
    }
}
