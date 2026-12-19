# Landing page and beta packages (Linux, macOS) — results (15 Dec 2026)
Environment: fresh Linux x86_64 container (Ubuntu 24.04-class), no audio/MIDI hardware, no Mac. The macOS package was built by GitHub Actions, not here.
Decision records: ADR-077 (page, Linux package), ADR-078 (macOS package).
Fixtures are generated test signals (`engine/build/sm_fixture`), not music.

## Package (default build)
| Step | Command | Result |
|---|---|---|
| Dependencies | `apt-get install libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libasound2-dev patchelf libssl-dev` | ok |
| Build | `cd apps/desktop && npm ci && npx tauri build --bundles deb` (`SUBMOTIF_LICENSED_SKINS` unset, no `research-stems`) | exit 0; Rust release profile 4 m 34 s |
| Package | `dpkg-deb -f` / `-c` | `submotif` 0.1.0 amd64, **6 946 152 bytes (6.62 MiB)**, sha256 `615881e66f3d705761eaa9be16b11682192be402fe5031c210f44ecab3275b1b`; Depends `libasound2 \| libasound2t64, libwebkit2gtk-4.1-0, libgtk-3-0`; contains `/usr/bin/submotif-desktop`, `/usr/bin/submotif-analyze`, desktop entry, icons |
| No licensed skins | `grep -a -c -i` for 19 manufacturer/model strings in the shipped binary | 0 for every model name (CDJ-3000, DJM-A9/V10/S11, Xone:92/96, XONE:PX5, SL-1210, PRIME GO, DDJ-FLX10, SEVENTY, XDJ-RX3, REV7, MODEL 1, Technics, Allen & Heath, Denon, Numark); "Pioneer" 1 and "Rane" 2 are inside an embedded word list and the word "Mediterranean" |
| Release-exclusion guard | `python3 tools/sbom.py --out <tmp>` | 357 components: 352 allow, 5 review (MPL-2.0, Tauri transitive), 0 block, 23 build-only; research-only 3 excluded; **guard PASS** |
| Two-hour soak (current code) | `cd host && cargo test --release --test soak -- --ignored --nocapture` | **1 passed** (136 s): plan 14.6 s; 62 tracks, 115.9 min; render in 69.0 s (100.8× realtime), peak −0.85 dBFS, **0 clipped, 0 non-finite**, `full_render_verified`; peak RSS 370 → 568 MB; WAV 2003 MB |
| Engine tests | `cmake -S engine -B engine/build -G Ninja && cmake --build engine/build && engine/build/engine_tests` | **38 passed, 0 failed** |

Size 4.33 MiB (phase 09) → 6.62 MiB: ADR-051…067 added engine, models and UI. `scripts/stage-sidecar.sh` (PHASE09 text) does not exist;
`apps/desktop/src-tauri/build.rs` stages the analyser sidecar.

## macOS package (built in CI, inspected here)
| Step | Command / source | Result |
|---|---|---|
| Build | `cross-platform` workflow dispatched on `claude/tender-bardeen-69s3mg` with `bundle=true, tests=false` — run 49568694957 | **success** on ubuntu-24.04, windows-2022 and macos-latest (Apple silicon). macOS ran `tauri build --bundles dmg` with the default build (no licensed skins, no `research-stems`); the signing step found no Apple secrets, so the `.dmg` is unsigned |
| Artifact | `gh api repos/Bienos/SUBMOTIF/actions/artifacts/16896180507/zip` | `SUBMOTIF_0.1.0_aarch64.dmg`, **5 612 657 bytes (5.35 MiB)**, sha256 `c36b35b2e156bc68cd9f1b4fc657ab294dc762eb6e5a393840c08516438b3431` — equal to the `SHA256SUMS.txt` CI wrote and to the hash recomputed here |
| Container format | `7z l` and a read of the last 512 bytes | UDIF `koly` trailer, version 4; zlib-compressed HFS+ volume named SUBMOTIF |
| Contents | `7z x`, `file`, `Info.plist` | `SUBMOTIF.app` with `Contents/MacOS/submotif-desktop` (10.65 MB) and `submotif-analyze` (0.80 MB), both **Mach-O 64-bit arm64**; `CFBundleIdentifier` `app.submotif.desktop`, version 0.1.0, `LSMinimumSystemVersion` 10.13, category music; an `Applications` link and a volume icon |
| No licensed skins / stems | same 19-term `grep -a -c -i` as the Linux binary, plus `research-stems`, `demucs`, `htdemucs` | 0 for every model name and stem term in both executables; "Pioneer" 1 and "Rane" 2 in `submotif-desktop` only, as on Linux (embedded word list, "Mediterranean") |
| Page | `python3 -I tools/make_download_manifest.py <deb> <dmg> --built 2026-12-15`, then `--check` | manifest, page and both files agree; the page now offers both installers |

The installers are gitignored. The `.dmg` is in this session's `site/downloads/` and in the Actions artifact (14 days); neither is committed.

## Install, run, remove
- `apt-get install ./SUBMOTIF_0.1.0_amd64.deb` → installed. Container already had the runtime libraries (fresh-machine install NOT RUN).
- End-to-end smoke against the **installed** binary: `tauri-driver` + `WebKitWebDriver` under `xvfb-run -a -s "-screen 0 1600x1000x24"`, empty
  `XDG_DATA_HOME`, `EXPECT_ANALYZER=/usr/bin/submotif-analyze python3 -I apps/desktop/e2e/smoke.py /usr/bin/submotif-desktop <8 fixtures> <out>` →
  **47 passed, 0 failed** (`landing_installed_smoke.txt`; includes "packaged analyser sidecar is the one in use", full set render, 4-deck Booth,
  backup/restore, no uncaught UI errors).
- Fixtures (`Fixture - X.wav`, `sm_fixture`): Alpha 126 bpm A-minor, Beta 127 E-minor, Gamma 128 D-minor, Delta 128 G-minor (layout intro:16,groove:48,outro:16),
  Epsilon 129 C-major, Far 150 F-minor, Zeta 127 A-minor, Eta 127 B-minor; seeds 1–8.
- `apt-get remove submotif` → `/usr/bin/submotif-*`, `/usr/lib/SUBMOTIF` and the desktop entry gone; package deregistered.

## Windows package (built in CI, inspected here; ADR-080)
| Step | Command / source | Result |
|---|---|---|
| Build | `cross-platform` workflow dispatched on `claude/serene-goldberg-hn8xqf` with `bundle=true, tests=false, only=windows-2022` — run 49572055234 | **success**: `tauri build --bundles nsis` (default build, no licensed skins, no `research-stems`), checksums, upload and the 7z content step all passed |
| Artifact | `gh api repos/Bienos/SUBMOTIF/actions/artifacts/16895459947/zip` | `SUBMOTIF_0.1.0_x64-setup.exe`, **4 230 564 bytes (4.03 MiB)**, sha256 `85838e7b0dca86fa3d9efc9f3b7f10d258c0a845f245b05921bea6a2f82871dd`, equal to the CI's `SHA256SUMS.txt` |
| Contents | `7z l` | NSIS-3 Unicode installer; `submotif-desktop.exe` 11 799 040 bytes and `submotif-analyze.exe` 1 022 464 bytes |
| Architecture | PE header read of both executables | machine `0x8664` (x86-64) |
| Signature | certificate-table size in the installer's PE header | 0 — not signed |
| No licensed skins / stems | same `grep -a -c -i` terms as the other packages | 0 for every model name and stem term in both executables; "Pioneer" 1 and "Rane" 2 in `submotif-desktop.exe` only (embedded word list) |
| Tests on Windows | `cross-platform` run 49568863885, `tests=true` | engine, analyser fixture and host tests green on windows-2022 and macos-latest (and Linux) |
| Page | `python3 -I tools/make_download_manifest.py <exe> --built 2026-12-15`; Chromium at 1440 and 390 px | three cards; no horizontal overflow; 0 external requests; 0 console errors; clicking the Windows download delivers a file with the printed SHA-256. `--check` reports only the Linux `.deb` as absent from this container (gitignored build output) |
| Generator refusals | stand-in files in a scratch copy | a wrongly named `.exe` and a PE without the NSIS signature are refused |

Defect found and fixed: the PowerShell check command was clipped in its box at desktop width; `Get-FileHash` prints SHA-256 by default, so `-Algorithm SHA256` was dropped.
Not run: installing, running, uninstalling on any Windows machine; SmartScreen wording; the WebView2 bootstrapper; the `%APPDATA%\app.submotif.desktop` data folder; Windows audio and MIDI; Windows on ARM; signing.
The `.exe` is gitignored; it is in this session's `site/downloads/` and in the Actions artifact (14 days).

## Screenshots
`apps/desktop/e2e/landing_shots.py` against `/usr/bin/submotif-desktop`: library, transition lab (Alpha→Beta, Bass exchange rendered), set (10 ± 2 min,
accepted, 5 tracks), booth (Gamma and Beta loaded). Captured after transient notices expired; converted to WebP (1440×900).

## The page (`site/`)
Driven with Playwright/Chromium against a local static server (stopped afterwards):
- Clicking each real **Download** link delivered the file whose SHA-256 equals the value printed on the page: `.deb` 6 946 152 bytes, `.dmg` 5 612 657 bytes.
- 8 requests, all same-origin (0 external); 0 console errors, page errors or CSP violations; every image loaded; 1 `h1`; no image without alt text.
- No horizontal overflow at 1440, 1024, 768, 390 and 320 px. Hero and the whole schematic fit above the fold at 1440×900.
- Playhead animation inside the SVG: x ≈ 122 → 455 → 885 px at 1.2 s / 4 s / 11 s, resting on the swap line; reduced-motion shows the resting state.
- Keyboard: skip link, brand, three nav links, both download buttons, in order, each with a 2 px outline.
- Contrast (computed): ink 15.7:1, secondary 8.9:1, muted 5.6:1 on the page and 5.0:1 on the card, button text on lime 15.5:1.
- `python3 -I tools/make_download_manifest.py --check` → page, manifest and both files agree.
- Two-card layout (Linux, macOS) reviewed by eye on desktop and a 390 px phone; the hero note, status ledger and "Other systems" row mention macOS and Windows correctly.

## NOT RUN
Running the macOS app on any Mac (WKWebView rendering, Core Audio, MIDI), the Gatekeeper steps as worded on the page, Apple signing and notarisation (no secrets configured), Intel Macs;
Firefox/Safari rendering; screen-reader pass and formal WCAG audit; public hosting; install on a clean machine or another distribution;
any audio or MIDI hardware. Pixel screenshots were reviewed by eye only.
