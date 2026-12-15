# Landing page and Linux beta package — results (15 Dec 2026)
Environment: fresh Linux x86_64 container (Ubuntu 24.04-class), no audio/MIDI hardware, no Mac. Decision record: ADR-068.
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

## Install, run, remove
- `apt-get install ./SUBMOTIF_0.1.0_amd64.deb` → installed. Container already had the runtime libraries (fresh-machine install NOT RUN).
- End-to-end smoke against the **installed** binary: `tauri-driver` + `WebKitWebDriver` under `xvfb-run -a -s "-screen 0 1600x1000x24"`, empty
  `XDG_DATA_HOME`, `EXPECT_ANALYZER=/usr/bin/submotif-analyze python3 -I apps/desktop/e2e/smoke.py /usr/bin/submotif-desktop <8 fixtures> <out>` →
  **47 passed, 0 failed** (`landing_installed_smoke.txt`; includes "packaged analyser sidecar is the one in use", full set render, 4-deck Booth,
  backup/restore, no uncaught UI errors).
- Fixtures (`Fixture - X.wav`, `sm_fixture`): Alpha 126 bpm A-minor, Beta 127 E-minor, Gamma 128 D-minor, Delta 128 G-minor (layout intro:16,groove:48,outro:16),
  Epsilon 129 C-major, Far 150 F-minor, Zeta 127 A-minor, Eta 127 B-minor; seeds 1–8.
- `apt-get remove submotif` → `/usr/bin/submotif-*`, `/usr/lib/SUBMOTIF` and the desktop entry gone; package deregistered.

## Screenshots
`apps/desktop/e2e/landing_shots.py` against `/usr/bin/submotif-desktop`: library, transition lab (Alpha→Beta, Bass exchange rendered), set (10 ± 2 min,
accepted, 5 tracks), booth (Gamma and Beta loaded). Captured after transient notices expired; converted to WebP (1440×900).

## The page (`site/`)
Driven with Playwright/Chromium against a local static server (stopped afterwards):
- Clicking the real **Download** link delivered 6 946 152 bytes whose SHA-256 equals the value printed on the page.
- 8 requests, all same-origin; 0 console errors, page errors or CSP violations; every image loaded; 1 `h1`; no image without alt text.
- No horizontal overflow at 1440, 1024, 768, 390 and 320 px. Hero and the whole schematic fit above the fold at 1440×900.
- Playhead animation inside the SVG: x ≈ 122 → 455 → 885 px at 1.2 s / 4 s / 11 s, resting on the swap line; reduced-motion shows the resting state.
- Keyboard: skip link, brand, three nav links, both download buttons, in order, each with a 2 px outline.
- Contrast (computed): ink 15.7:1, secondary 8.9:1, muted 5.6:1 on the page and 5.0:1 on the card, button text on lime 15.5:1.
- `python3 -I tools/make_download_manifest.py <deb> --check` → page and manifest match the file.

## NOT RUN
Firefox/Safari rendering; screen-reader pass and formal WCAG audit; public hosting; install on a clean machine or another distribution;
any audio or MIDI hardware. Pixel screenshots were reviewed by eye only.
