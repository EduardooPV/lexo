use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;

use crate::clipboard;
use crate::windows::{show_mini, MiniPayload};

/// How long to wait for a simulated copy to actually reach the clipboard. A
/// plain edit box answers in a few milliseconds, but Chromium- and Qt-based
/// apps (Calibre's viewer among them) route the copy through another process
/// first and can take the better part of a second on a busy machine.
const COPY_TIMEOUT: Duration = Duration::from_millis(800);
/// The second attempt only has to cover apps that ignored the first one.
const FALLBACK_TIMEOUT: Duration = Duration::from_millis(400);
const CLIPBOARD_POLL: Duration = Duration::from_millis(25);
/// How long to give the user to let go of the hotkey's own modifiers.
const MODIFIER_TIMEOUT: Duration = Duration::from_millis(500);

/// Held during a capture, so a second one cannot save the first one's copy as
/// if it were the user's clipboard.
static CAPTURING: Mutex<()> = Mutex::new(());

struct Captured {
    cursor: Option<(i32, i32)>,
    text: String,
}

fn press_combo(enigo: &mut enigo::Enigo, key: enigo::Key) {
    use enigo::{Direction, Key, Keyboard};
    let _ = enigo.key(Key::Control, Direction::Press);
    std::thread::sleep(Duration::from_millis(25));
    let _ = enigo.key(key, Direction::Click);
    std::thread::sleep(Duration::from_millis(25));
    let _ = enigo.key(Key::Control, Direction::Release);
}

/// Whether any modifier is physically held right now.
fn modifiers_down() -> bool {
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_CONTROL, VK_LWIN, VK_MENU, VK_RWIN, VK_SHIFT,
    };
    // Bit 15 is "down right now"; bit 0 is "was pressed since the last call",
    // which would still be set for a key the user has already released.
    unsafe {
        [VK_MENU, VK_CONTROL, VK_SHIFT, VK_LWIN, VK_RWIN]
            .iter()
            .any(|key| GetAsyncKeyState(*key as i32) as u16 & 0x8000 != 0)
    }
}

/// The hotkey that got us here is a modifier combo (Alt+T by default) and the
/// copy is simulated milliseconds later, while those modifiers are usually
/// still held down. The app being copied from then sees Ctrl+Alt+C instead of
/// Ctrl+C, and anything that matches its shortcuts exactly — Chromium- and
/// Qt-based apps, so Calibre's viewer too — does nothing at all. Wait for the
/// keys to come up on their own, then force them up so a plain Ctrl+C lands.
fn release_modifiers(enigo: &mut enigo::Enigo) {
    use enigo::{Direction, Key, Keyboard};

    let deadline = Instant::now() + MODIFIER_TIMEOUT;
    while modifiers_down() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(15));
    }

    // Only forced when they really are still down: a key-up for a key the app
    // never saw pressed is how you make it open its menu bar instead.
    if !modifiers_down() {
        return;
    }
    for key in [Key::Alt, Key::Shift, Key::Control, Key::Meta] {
        let _ = enigo.key(key, Direction::Release);
    }
    std::thread::sleep(Duration::from_millis(40));
}

/// Calls `read` until it answers or the timeout passes.
fn poll_for<F>(timeout: Duration, mut read: F) -> Option<String>
where
    F: FnMut() -> Option<String>,
{
    let deadline = Instant::now() + timeout;
    loop {
        if let Some(value) = read() {
            return Some(value);
        }
        if Instant::now() >= deadline {
            return None;
        }
        std::thread::sleep(CLIPBOARD_POLL);
    }
}

/// Waits for the copy to land: a clipboard that changed since `before` and has
/// text on it. A read can fail while the other app still owns the clipboard, so
/// a failure only means "not yet".
fn await_copy(app: &AppHandle, before: u32, timeout: Duration) -> Option<String> {
    poll_for(timeout, || {
        if clipboard::sequence() == before {
            return None;
        }
        let text = app.clipboard().read_text().ok()?;
        (!text.is_empty()).then_some(text)
    })
}

fn capture_selection(app: &AppHandle, enigo: &mut enigo::Enigo) -> Captured {
    use enigo::{Key, Mouse};

    // Read before the waiting starts: the bubble belongs where the cursor was
    // when the hotkey fired, not where it drifted to afterwards.
    let cursor = enigo.location().ok();
    release_modifiers(enigo);

    let original = clipboard::save();
    let before = clipboard::sequence();

    // Ctrl+Insert is the older copy binding, and some apps still answer only
    // to that one.
    let text = [(Key::C, COPY_TIMEOUT), (Key::Insert, FALLBACK_TIMEOUT)]
        .into_iter()
        .find_map(|(key, timeout)| {
            press_combo(enigo, key);
            await_copy(app, before, timeout)
        })
        .unwrap_or_default();

    // With nothing selected the clipboard was never touched.
    if clipboard::sequence() != before {
        if let Some(original) = original {
            clipboard::restore(&original);
        }
    }

    Captured { cursor, text }
}

fn new_enigo() -> Option<enigo::Enigo> {
    enigo::Enigo::new(&enigo::Settings::default()).ok()
}

pub(crate) fn cursor_position() -> Option<(i32, i32)> {
    use enigo::Mouse;
    new_enigo()?.location().ok()
}

pub(crate) fn translate_selection(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let Ok(_capturing) = CAPTURING.try_lock() else {
            return;
        };
        let Some(mut enigo) = new_enigo() else {
            return;
        };
        let captured = capture_selection(&app, &mut enigo);

        show_mini(
            &app,
            captured.cursor.map(|(x, y)| (x + 16, y + 26)),
            MiniPayload {
                text: captured.text,
                origin: "selection".to_string(),
                error: None,
            },
        );
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    mod poll_for {
        use super::*;

        #[test]
        fn keeps_reading_until_the_copy_lands() {
            let attempts = Cell::new(0);
            let found = poll_for(Duration::from_secs(2), || {
                attempts.set(attempts.get() + 1);
                (attempts.get() >= 3).then(|| "o texto copiado".to_string())
            });

            assert_eq!(found.as_deref(), Some("o texto copiado"));
            assert_eq!(attempts.get(), 3);
        }

        #[test]
        fn takes_the_first_answer_without_waiting() {
            let started = Instant::now();
            let found = poll_for(Duration::from_secs(2), || Some("pronto".to_string()));

            assert_eq!(found.as_deref(), Some("pronto"));
            assert!(started.elapsed() < CLIPBOARD_POLL);
        }

        #[test]
        fn retries_before_giving_up_on_the_deadline() {
            let attempts = Cell::new(0);
            let started = Instant::now();
            let found = poll_for(Duration::from_millis(120), || {
                attempts.set(attempts.get() + 1);
                None
            });

            assert!(found.is_none());
            assert!(attempts.get() > 1, "a single read is not a wait");
            assert!(started.elapsed() >= Duration::from_millis(120));
        }
    }
}
