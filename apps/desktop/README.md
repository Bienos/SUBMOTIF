# SUBMOTIF desktop app

Tauri 2 shell (Rust, `src-tauri/`) + React 19 / TypeScript UI (`src/`). All audio, analysis,
planning and storage live in `../../host` (Rust) and `../../engine` (C++); this app only
exposes them over validated IPC commands (`src-tauri/src/lib.rs`).

## Build and run (Linux; macOS/Windows not yet qualified)

```bash
npm ci
npm run build                       # type-check is `npx tsc --noEmit`
cd src-tauri && cargo build --release --features tauri/custom-protocol
./target/release/submotif-desktop
```

Development with hot reload: `npx tauri dev` (needs `@tauri-apps/cli`).

## End-to-end smoke (`e2e/smoke.py`)

Drives the real release binary through WebDriver: import → analysis → grid fix → transition
propose/render/audition → set generate/accept/lock/regenerate/undo → full render → cue sheet →
Booth playback. Test tooling only (never shipped): `tauri-driver` (cargo) and
`WebKitWebDriver` (`webkit2gtk-driver`), run under Xvfb. Fixtures come from
`engine/build/sm_fixture`. See `VALIDATION/RESULTS/PHASE07.md (repo root)` for the exact command.

Under Xvfb, set `WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 LIBGL_ALWAYS_SOFTWARE=1`;
without them WebKitWebDriver can drop the connection mid-run (ADR-068 verification).

Native file dialogs cannot be automated, so the smoke passes folder/destination paths to the
same IPC commands the dialogs feed.
