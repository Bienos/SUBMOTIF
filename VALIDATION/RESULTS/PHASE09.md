# Phase 09 results — release qualification (13 Dec 2026)
Environment: Linux x86_64 VM (Ubuntu 24.04-class, WebKitGTK 4.1), no audio/MIDI hardware, no Mac,
no signing identity. Decision: **qualified local beta (Linux)** — see COMMERCIAL/RELEASE_READINESS.md.

## Inventory and audits
| Command | Result |
|---|---|
| `python3 tools/sbom.py` | 296 shipped components (Linux + macOS graphs, npm UI, vendored C/C++): 291 allowed, 5 review (MPL-2.0: cssparser, cssparser-macros, dtoa-short, option-ext, selectors — Tauri transitive), 0 blocked; 22 build-only crates; 19 packages without licence text listed in SBOM/LICENCE_REVIEW.md |
| `npm audit --omit=dev` / `npm audit` (apps/desktop) | found 0 vulnerabilities |
| `cargo audit` (app lockfile, 426 crates; host, 120) | 0 vulnerabilities, 0 warnings (RustSec DB, 1641 advisories) |

## Security tests
`cd host && cargo test --release --test security` → 4 passed:
- SEC01 hostile files: noise .wav/.mp3/.flac and unicode-named noise → failed "unsupported or unreadable";
  empty file → refused at import; zero-frame WAV → "no audio frames"; WAV header claiming 4 GB with 21 ms
  of data → "only 0.02 s of audio" (**fixed this phase**, was accepted as a track); truncated WAV → decodes
  what exists; symlink out of the folder, symlink loop and hidden folder not followed; nothing outside the
  chosen folder recorded; good file still analyses; decode length cap refuses; whole run < 1 s.
- SEC01 3 000 mutated portable-project files: all rejected, no panic, no partial import; 17 MiB refused.
- SEC02: non-finite/out-of-range/unknown controls and transport values refused; 20 000 random MIDI byte
  strings parsed without panic; engine healthy afterwards. Output paths (`util::path_tests`): relative,
  wrong extension, missing folder, symlink, `..` traversal and anything inside the data folder refused.
  **Defect fixed:** `backup` to the live `library.sqlite` would have deleted it.
- SEC05: an older app refuses a newer library (`unsupported`); upgrades keep a pre-migration copy (path
  exercised once a second migration exists).
Review (no test needed): no HTML injection sinks, no dynamic SQL, capabilities = core + open/save dialogs,
CSP script-src 'self', analyser launched without a shell, no network/telemetry/log files/secrets.

## Package, install, run, uninstall (Linux)
`npx tauri build --bundles deb` (full LTO release; sidecar staged by `scripts/stage-sidecar.sh`) →
`SUBMOTIF_0.1.0_amd64.deb`, 4.33 MiB, sha256 `7d07bb36f82a5b0e2f7dea57d84e47c96f20748491b132d549db0dee914d56be`;
Depends: `libasound2 | libasound2t64, libwebkit2gtk-4.1-0, libgtk-3-0`; contents /usr/bin/submotif-desktop,
/usr/bin/submotif-analyze, desktop entry, icons, Tauri asset GStreamer plugin.
`apt-get install ./SUBMOTIF_0.1.0_amd64.deb` → installed; E2E smoke against /usr/bin/submotif-desktop
with `EXPECT_ANALYZER=/usr/bin/submotif-analyze`: **31 passed, 0 failed** (`phase09_installed_smoke.txt`),
including "packaged analyser sidecar is the one in use".
`apt-get remove submotif` → package, binaries, desktop entry and /usr/lib/SUBMOTIF removed; the user's
library folder is kept (delete `~/.local/share/app.submotif.desktop` to remove all data).
Caveat: this container already had the runtime libraries; a fresh-machine install was NOT RUN.

## NOT RUN / BLOCKED
macOS build, Developer ID signing, notarisation, clean-Mac install/upgrade (no Mac/identity); installer
signature verification (unsigned .deb); fresh-VM install; WCAG audit; hardware gates; counsel review of
licences/rights/trademark; Signalsmith upstream version check (upstream repository outside this session's
permitted scope); AppImage/RPM bundles (not attempted).
