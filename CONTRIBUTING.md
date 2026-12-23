# Contributing to Lexo

Thanks for considering a contribution. Lexo is a small, focused project — please keep
that in mind when proposing changes.

## Before you start

For anything beyond a small fix, open an issue first to discuss the change. This avoids
spending time on a pull request that doesn't fit the project's direction.

## Development setup

See the [Development](README.md#development) section of the README for prerequisites
and the local dev loop (`npm run dev`).

Run `npm test` from the repository root to run the Vitest suite. Run the Rust
formatting check, lint, and tests from `src-tauri/` before opening a pull request.

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
cargo test clipboard -- --ignored   # Optional: replaces and restores your clipboard
```

Pull requests that change the app are released to users as soon as they are merged into
`main`, so test the change in the running app, not only with the automated tests.

## Style

- Match the existing code style rather than introducing a new one.
- Keep changes scoped to what the issue or feature actually requires — avoid unrelated
  refactors in the same pull request.
- New commands added to the Rust backend must be registered in the
  `invoke_handler![...]` list in `src-tauri/src/lib.rs`.
- Every clickable UI element should use the `.btn` class system in `src/styles/base.css`
  rather than a new bespoke button style.

## Branch naming

Name branches `<type>/<short-description>`, using the same types as
[Conventional Commits](https://www.conventionalcommits.org/): `feat/`, `fix/`, `chore/`,
`docs/`, `refactor/`, `ci/`. For example: `fix/selection-clipboard-race`,
`feat/glossary-support`. Commit messages should follow the same convention.

## Pull requests

- Describe what changed and why, not just what.
- Reference the issue it addresses, if any.
- Keep the scope focused — one feature or fix per pull request.
- Use the pull request template — fill in the summary and checklist rather than deleting them.

## Reporting bugs

Open an issue with steps to reproduce, what you expected, and what happened instead.
Include your Windows version and, if relevant, whether you're on the Free or Pro DeepL API tier.

## Security issues

Do not open a public issue for a security vulnerability — see [SECURITY.md](SECURITY.md).
