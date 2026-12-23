<p align="center">
  <img src="./src-tauri/icons/128x128.png" alt="" width="96" />
</p>

<h1 align="center">Lexo</h1>

<p align="center">
  A Windows translator that lives in the system tray and translates text from any app with a global hotkey.
</p>

<p align="center">
  <a href="https://github.com/EduardooPV/lexo/releases/latest"><img src="https://img.shields.io/github/v/release/EduardooPV/lexo?style=flat-square" alt="Latest release" /></a>
  <a href="https://github.com/EduardooPV/lexo/actions/workflows/build.yml"><img src="https://img.shields.io/github/actions/workflow/status/EduardooPV/lexo/build.yml?branch=main&style=flat-square" alt="Build status" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/EduardooPV/lexo?style=flat-square" alt="MIT license" /></a>
</p>

<p align="center">
  <a href="#installation">Installation</a> ·
  <a href="#getting-started">Getting started</a> ·
  <a href="#shortcuts">Shortcuts</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#development">Development</a> ·
  <a href="#contributing">Contributing</a>
</p>

https://github.com/user-attachments/assets/6274bf59-a5e6-40f6-883b-4eace1fb39b8

https://github.com/user-attachments/assets/c490ebe1-7e29-4074-b444-5d663b5d007e

## Features

- **Translate a selection** in any app and read the result in a small bubble next to the cursor.
- **Translate a region of the screen**: drag a box over an image, a video or a scanned PDF. The text is read by the OCR built into Windows.
- **More than 100 target languages** with automatic source detection. The default pair is Brazilian Portuguese and American English; change it in Settings or pick a target for a single translation.
- **Formality** preference for the languages that support it.
- **Writing suggestions** *(off by default)*: points out spelling and grammar mistakes in what you typed and offers the corrected sentence.
- **History** with search, pinned entries, copy, and JSON or CSV export.
- **Quota tracking**: monthly usage in Settings, a notification at 80%, and a confirmation before translating more than 5,000 characters.
- **Text-to-speech and voice input**, where the system webview provides them.
- **Themes**: 11 presets or your own colors, plus font, opacity and zoom.

## Installation

Download `x64-setup.exe` (or the `.msi`) from the [latest release](https://github.com/EduardooPV/lexo/releases/latest). Lexo runs on 64-bit Windows 10 and 11.

The installers are not code-signed, so SmartScreen warns you the first time: click **More info** → **Run anyway**. On PCs with [Smart App Control](https://support.microsoft.com/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003) turned on, Windows may block Lexo without offering that option.

Lexo checks for a new version when it starts and only installs it when you click **Update**.

## Getting started

Lexo translates through your own [DeepL API](https://www.deepl.com/pro-api) key. The free plan covers 500,000 characters a month.

1. Open Lexo. The welcome screen links to the DeepL sign-up page.
2. Paste your API key and click **Connect**.
3. Type or paste some text and press **Enter**.
4. In any other app, select text and press **Alt+T**.

Lexo stays in the system tray when you close its window. It can also start with Windows: the welcome screen asks, and you can change it in **Settings**.

## Shortcuts

These work from any app:

| Default         | Action                                               |
|-----------------|------------------------------------------------------|
| **Alt+R**       | Open or close the translator                         |
| **Alt+T**       | Translate the selected text                          |
| **Alt+S**       | Translate a region of the screen                     |

These work while the translator window is focused:

| Default                          | Action                                             |
|----------------------------------|----------------------------------------------------|
| **Enter** / **Shift+Enter**      | Translate / insert a line break                    |
| **Ctrl +** / **Ctrl −** / **Ctrl 0** | Zoom in / zoom out / reset                     |
| **Esc**                          | Go back to the translator, then close the window   |

You can record new combinations for the global shortcuts in the **Shortcuts** panel. If another app already uses one, Lexo tells you when it opens. To turn the global shortcuts off for a while, choose **Pause shortcuts** in the tray menu.

## Privacy

Lexo has no telemetry and no server of its own. It connects to:

| Service | When | What is sent |
|---------|------|--------------|
| [DeepL](https://www.deepl.com/privacy) | When you translate, and to check your quota | The text and your API key |
| [LanguageTool](https://languagetool.org/legal/privacy) | Only if you turn on writing suggestions | Text translated in the main window |
| GitHub | When Lexo starts | A request for the latest version |

Voice input and some voices are provided by the system webview, which may use an online service from its vendor.

**Your API key** is kept in Windows Credential Manager. If it is not available, Lexo warns you and stores it in `settings.json`.

**Your translations** are stored unencrypted on your computer, in `%APPDATA%\com.luizveltroni.tradutor`:

- `history.json` holds pinned entries and the last 200 others. **Clear** in the History panel removes everything except the pinned entries.
- `cache.json` holds the last 400 translations, so repeating one does not use your quota. Clearing the history empties it too, and deleting one entry removes that text from it.

If you turn the history off in Settings, nothing new is saved to either file and `cache.json` is deleted. Entries already in the history stay until you clear them.

## Development

Lexo is a [Tauri 2](https://tauri.app) app: a Rust backend and a frontend in plain HTML, CSS and JavaScript, with no build step.

### Prerequisites

- [Rust](https://rustup.rs) (stable)
- Windows 10 or 11
- Node.js 20.19+, 22.13+ or 24+
- The Visual Studio C++ Build Tools (see the [Tauri prerequisites](https://tauri.app/start/prerequisites/#windows))

### Run it

```bash
git clone https://github.com/EduardooPV/lexo.git
cd lexo
npm ci
npm run dev
```

A development build uses the same settings, history and API key as an installed Lexo. Quit the installed app first, because only one instance can run at a time.

To build an installer:

```bash
npm run build -- --no-sign
```

Without `--no-sign`, the build ends with an error, because update packages are signed with a private key that only the release workflow has.

### Test it

```bash
# From the repository root
npm test

# From src-tauri/
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
```

### Project structure

```text
src/                  Frontend, one HTML page per window
├── index.html        Translator window ("popup")
├── mini.html         Bubble shown next to the cursor
├── overlay.html      Screen region picker
├── scripts/          popup/ has one module per feature; shared/ is used by every window
└── styles/
src-tauri/            Backend and Tauri configuration
└── src/lib.rs        Entry point: plugins, commands, tray and window events
tests/                Frontend tests (Vitest + jsdom); Rust tests live next to the code
.github/workflows/    Tests for pull requests; build and release for main
```

### Releases

A push to `main` runs the tests, builds the installers, publishes a release with the next patch version and commits the version bump. A push that only changes documentation is skipped. To release a specific version, run the **Build Lexo** workflow by hand.

## Contributing

Bug reports, ideas and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before you start, and open an issue first for anything larger than a small fix. This project follows a [Code of Conduct](CODE_OF_CONDUCT.md).

To report a vulnerability, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

[MIT](LICENSE)
