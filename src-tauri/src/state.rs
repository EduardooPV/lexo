use std::{
    path::PathBuf,
    sync::{Mutex, RwLock},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager};

use crate::cache::{Cache, CacheEntry};
use crate::history::HistoryEntry;
use crate::language_migration::migrate_history_and_cache;
use crate::paths::{config_dir, read_json, remove_if_present};
use crate::persist::Writer;
use crate::secrets::KeyringStore;
use crate::settings::{
    load_from_disk, migrate_language_preferences, needs_language_migration, Settings,
};

pub(crate) struct AppState {
    pub(crate) history: Mutex<Vec<HistoryEntry>>,
    pub(crate) cache: Mutex<Cache>,
    pub(crate) pending_update: Mutex<Option<tauri_plugin_updater::Update>>,
    /// Why a global shortcut is not working, when one is not.
    pub(crate) shortcut_problem: Mutex<Option<String>>,
    pub(crate) settings: RwLock<Settings>,
    pub(crate) settings_io: Mutex<()>,
    pub(crate) http: reqwest::Client,
    pub(crate) last_warmup: Mutex<Option<Instant>>,
    pub(crate) last_usage_check: Mutex<Option<Instant>>,
    pub(crate) last_usage_applied: Mutex<Option<Instant>>,
    pub(crate) dir: PathBuf,
    pub(crate) writer: Writer,
}

pub(crate) fn load_state(app: &AppHandle) {
    let dir = config_dir(app);
    let settings_file = dir.join("settings.json");
    let mut settings = load_from_disk(&settings_file, &KeyringStore);
    if needs_language_migration(&settings) {
        if let Err(error) = migrate_history_and_cache(&dir) {
            eprintln!("Could not migrate Lexo history and cache: {error}");
        } else {
            let _ = migrate_language_preferences(&settings_file, &mut settings);
        }
    }
    let cache_file = dir.join("cache.json");
    let cache = if settings.keep_history {
        Cache::from(read_json::<Vec<CacheEntry>>(&cache_file))
    } else {
        // Earlier versions kept writing it with the history turned off.
        let _ = remove_if_present(&cache_file);
        Cache::default()
    };
    let state = AppState {
        history: Mutex::new(read_json(&dir.join("history.json"))),
        cache: Mutex::new(cache),
        pending_update: Mutex::default(),
        shortcut_problem: Mutex::default(),
        settings: RwLock::new(settings),
        settings_io: Mutex::default(),
        http: reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .pool_idle_timeout(Duration::from_secs(90))
            .tcp_keepalive(Duration::from_secs(30))
            .build()
            .unwrap_or_default(),
        last_warmup: Mutex::default(),
        last_usage_check: Mutex::default(),
        last_usage_applied: Mutex::default(),
        dir,
        writer: Writer::start(app.clone()),
    };
    app.manage(state);
}
