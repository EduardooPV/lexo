//! Saves and restores the clipboard around a simulated copy. The clipboard
//! plugin only handles one text or image at a time, so this talks to Win32.

use std::{ptr, time::Duration};

use windows_sys::Win32::{
    Foundation::GlobalFree,
    System::{
        DataExchange::{
            CloseClipboard, EmptyClipboard, EnumClipboardFormats, GetClipboardData,
            GetClipboardSequenceNumber, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
        },
        Memory::{GlobalAlloc, GlobalLock, GlobalSize, GlobalUnlock, GMEM_MOVEABLE},
    },
};

const CF_DIB: u32 = 8;
const CF_UNICODETEXT: u32 = 13;
const CF_HDROP: u32 = 15;
const CF_DIBV5: u32 = 17;
/// Text, images and files as the common apps write them. Everything else is
/// private to one app, and asking for it can stall on that app.
const NAMED_FORMATS: &[&str] = &[
    "HTML Format",
    "Rich Text Format",
    "PNG",
    "Preferred DropEffect",
];

pub(crate) struct Snapshot(Vec<(u32, Vec<u8>)>);

/// Changes every time any app writes to the clipboard.
pub(crate) fn sequence() -> u32 {
    unsafe { GetClipboardSequenceNumber() }
}

struct OpenedClipboard;

impl OpenedClipboard {
    /// Another app can hold the clipboard for a moment, so one refusal is not final.
    fn open() -> Option<Self> {
        for _ in 0..10 {
            if unsafe { OpenClipboard(ptr::null_mut()) } != 0 {
                return Some(Self);
            }
            std::thread::sleep(Duration::from_millis(10));
        }
        None
    }
}

impl Drop for OpenedClipboard {
    fn drop(&mut self) {
        unsafe { CloseClipboard() };
    }
}

fn is_image(format: u32) -> bool {
    matches!(format, CF_DIB | CF_DIBV5)
}

fn supported_formats() -> Vec<u32> {
    let mut formats = vec![CF_UNICODETEXT, CF_HDROP, CF_DIB, CF_DIBV5];
    formats.extend(NAMED_FORMATS.iter().map(|name| {
        let wide: Vec<u16> = name.encode_utf16().chain([0]).collect();
        unsafe { RegisterClipboardFormatW(wide.as_ptr()) }
    }));
    formats
}

/// The clipboard must be open.
unsafe fn read(format: u32) -> Option<Vec<u8>> {
    let handle = GetClipboardData(format);
    if handle.is_null() {
        return None;
    }
    let data = GlobalLock(handle);
    if data.is_null() {
        return None;
    }
    let bytes = std::slice::from_raw_parts(data.cast::<u8>(), GlobalSize(handle)).to_vec();
    GlobalUnlock(handle);
    Some(bytes)
}

/// The clipboard must be open and emptied.
unsafe fn write(format: u32, bytes: &[u8]) {
    let handle = GlobalAlloc(GMEM_MOVEABLE, bytes.len().max(1));
    if handle.is_null() {
        return;
    }
    let data = GlobalLock(handle);
    if !data.is_null() {
        ptr::copy_nonoverlapping(bytes.as_ptr(), data.cast::<u8>(), bytes.len());
        GlobalUnlock(handle);
        // On success the clipboard owns the memory.
        if !SetClipboardData(format, handle).is_null() {
            return;
        }
    }
    GlobalFree(handle);
}

/// `None` when the clipboard could not be opened, which is not the same as empty.
pub(crate) fn save() -> Option<Snapshot> {
    let _open = OpenedClipboard::open()?;
    let supported = supported_formats();
    let mut saved: Vec<(u32, Vec<u8>)> = Vec::new();
    let mut format = 0;
    loop {
        format = unsafe { EnumClipboardFormats(format) };
        if format == 0 {
            return Some(Snapshot(saved));
        }
        // Windows derives one bitmap format from the other and lists the
        // original first, so the first one is enough.
        let duplicate = is_image(format) && saved.iter().any(|(kept, _)| is_image(*kept));
        if supported.contains(&format) && !duplicate {
            if let Some(bytes) = unsafe { read(format) } {
                saved.push((format, bytes));
            }
        }
    }
}

pub(crate) fn restore(snapshot: &Snapshot) {
    let Some(_open) = OpenedClipboard::open() else {
        return;
    };
    unsafe {
        EmptyClipboard();
        for (format, bytes) in &snapshot.0 {
            write(*format, bytes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn text(value: &str) -> (u32, Vec<u8>) {
        let bytes = value.encode_utf16().chain([0]).flat_map(u16::to_le_bytes);
        (CF_UNICODETEXT, bytes.collect())
    }

    /// A 1×1 32-bit bitmap: a BITMAPINFOHEADER followed by one pixel.
    fn bitmap() -> (u32, Vec<u8>) {
        let mut bytes = Vec::new();
        for value in [40u32, 1, 1, 1 | (32 << 16), 0, 4, 0, 0, 0, 0, 0xFF12_3456] {
            bytes.extend(value.to_le_bytes());
        }
        (CF_DIB, bytes)
    }

    fn holds(snapshot: &Snapshot, (format, bytes): &(u32, Vec<u8>)) -> bool {
        // GlobalSize can round the block up.
        snapshot
            .0
            .iter()
            .any(|(kept, data)| kept == format && data.starts_with(bytes))
    }

    /// Uses the real clipboard, so it does not run alongside your own copying.
    /// CI runs it with `cargo test clipboard -- --ignored`.
    #[test]
    #[ignore = "replaces the contents of the system clipboard"]
    fn brings_back_text_and_images_after_another_app_copies() {
        let yours = save().unwrap();

        for original in [text("olá"), bitmap()] {
            restore(&Snapshot(vec![original.clone()]));
            let saved = save().unwrap();
            assert!(holds(&saved, &original));

            let before = sequence();
            restore(&Snapshot(vec![text("selection")]));
            assert_ne!(sequence(), before);

            restore(&saved);
            let restored = save().unwrap();
            assert!(holds(&restored, &original));
            assert!(!holds(&restored, &text("selection")));
        }

        restore(&yours);
    }
}
