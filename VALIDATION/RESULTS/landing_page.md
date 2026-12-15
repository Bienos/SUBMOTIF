# Landing page and beta packages (Linux, macOS, Windows; English and Polish) — results (15 Dec 2026)
Environment: fresh Linux x86_64 container (Ubuntu 24.04-class), no audio/MIDI hardware, no Mac. The macOS package was built by GitHub Actions, not here.
Decision records: ADR-077 (page, Linux package), ADR-078 (macOS package), ADR-079 (redesign), ADR-080 (Windows package, Polish page).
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

| Full tests, same workflow and branch | `bundle=false, tests=true` — run 49568863885 | **success** on ubuntu-24.04, macos-latest and windows-2022: engine tests, analyser fixture tests, host tests and the no-bundle desktop build all passed on each; the SBOM and release-exclusion guard step passed on Linux (it is skipped on the other two by design); the optional soak was skipped. Step-level results only: the job logs could not be read here (HTTP 404), so there are no per-test counts from CI |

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

## Page redesign: handover explorer, demonstrations, journeys (15 Dec 2026, ADR-079)
Static page only (`site/index.html` 58 KiB, `graphics.css` 23 KiB, `graphics.js` 24 KiB); nothing deployed. Driven with Playwright/Chromium against a local static server (stopped afterwards).
- `python3 -I tools/landing_graphics.py --check` → regions agree with `host/src`. `python3 -I tools/make_download_manifest.py --check` → page, manifest and both files agree.
- Recipe curves were checked numerically against the Rust automation (`host/src/transitions.rs`). Shared-low-end area in the drawing (0 = never together, 1 = full overlap of both basses
  for the whole handover): bass exchange 0.004, percussion first 0.004, extended blend 0.104, filter-assisted 0.117 (its bass overlap peaks at 0.69, so the notice says the basses overlap
  briefly), breakdown 0, plain crossfade 0.373. These are properties of the drawn model, not measurements of audio.
- 37 scripted interaction checks passed, 0 failed: explorer autoplays once when scrolled into view and pauses, scrub drives the readout and `--p` (50% → "8.0 of 16 bars"), exactly one panel
  visible per tab and under arrow keys; key wheel gives Relative (8A/8B), Distant (8A/3A, high-risk bar), Diagonal (8A/9B), Same, Adjacent (8A/7A), cell click selects the key; beat alignment
  0 → "0 ms", large mismatch → worst case with the hot meter; clash score 0.97 → 0.27 when B's bass is cut and back to 0.97 when restored; journeys: locked tracks keep their positions on regenerate,
  unlocked ones move, Regenerate disabled when everything or nothing is locked, switching journey redraws the corridor, ArrowRight moves the radio; lightbox opens, loads the image, closes with Escape
  and the Close button; nav marks "Where it stands" and nothing for Download and Questions; 0 external requests; 0 console errors.
- 0 px horizontal overflow at 320, 390, 768, 1024 and 1440 px. Clicking each Download link still delivered the file matching the SHA-256 printed on the page (`.deb` 6 946 152 bytes, `.dmg` 5 612 657 bytes).
- The CSP is enforced: a test-injected `<style>` was refused by the browser. Reduced motion: no autoplay, Replay and tab switches jump to the end state, regenerate applies at once, no CSS animations or transitions running.
  JavaScript disabled: recipe tabs still switch (CSS only), demos are hidden and show a no-JavaScript note.
- Contrast (computed) of the new text and chart colours on the chart background: ink 15.1:1, secondary 8.6:1, muted 5.3:1, clash red 8.0:1, deck blue 9.8:1, deck amber 12.2:1.
- Reviewed by eye on desktop (1440 and 1280) and a 390 px phone: explorer in rest, mid-sweep and crossfade states, keyboard focus ring on a tab, the three demonstrations, journeys, trust diagrams, FAQ.
- Found and fixed during review: the timing and clash charts had their words inside the SVG (too small on phones; moved to HTML), the timing graph was too flat to read (rescaled to 0–45 ms), the explorer
  dropped a drawn value after a percussion-first ramp (generator bug), the nav kept "Where it stands" lit over the Download section.
NOT RUN: Firefox, Safari and WKWebView rendering; a real phone's touch behaviour; a screen-reader pass; any user test of whether the explanations work for DJs. The demonstrations make no sound by design.

## Windows installer and Polish page (15 Dec 2026, ADR-080)
Driven with Playwright/Chromium against a local static server (stopped afterwards). The Windows installer was built by GitHub Actions and inspected here; it was never run.

| Step | Command / source | Result |
|---|---|---|
| Build | `cross-platform` dispatched on `claude/tender-bardeen-69s3mg` with `bundle=true, tests=false` — run 49577806511 | **success** on windows-2022, ubuntu-24.04 and macos-latest. Windows ran `npx tauri build --bundles nsis`, default build (no licensed skins, no `research-stems`); the macOS and Linux jobs of this run also passed |
| Artifact | `gh api repos/bienos/SUBMOTIF/actions/artifacts/16898408945/zip` (`submotif-beta-Windows`, 4 213 414 bytes) | `SUBMOTIF_0.1.0_x64-setup.exe`, **4 231 130 bytes (4.04 MiB)**, sha256 `f8185545941c9e843159ac2ea01761fa1a87898cb554e93b248bbded2cb52db1` — equal to the `SHA256SUMS.txt` CI wrote and to the hash recomputed here |
| Container format | `file`, `7z l`, `7z x` into an empty directory | PE32 GUI, "Nullsoft Installer self-extracting archive"; holds `submotif-desktop.exe` (PE32+ GUI x86-64, 11 799 040 bytes), `submotif-analyze.exe` (PE32+ console x86-64, 1 022 464 bytes) and the NSIS plugin DLLs |
| No licensed skins / stems | same 19-term `grep -a -c -i` as the other packages, plus `research-stems`, `demucs`, `htdemucs` | 0 for every model name and stem term in both executables; "Pioneer" 1 and "Rane" 2 in `submotif-desktop.exe` only (embedded word list), as on Linux and macOS |
| WebView2 | Tauri default read in `tauri-utils` 2.11.1 `config.rs` | `webviewInstallMode` defaults to `downloadBootstrapper`; the page says the installer downloads WebView2 when it is missing. The bootstrapper strings could not be seen in the installer's compressed data, so this rests on the default, not on inspection |
| Manifest | `python3 -I tools/make_download_manifest.py <deb> <dmg> <exe> --built 2026-12-15`, then `--check` | "pages, manifest and files agree" for all three installers on both pages. The tool refuses an `.exe` without the `MZ` header and the `Nullsoft` marker, or with another name |

The `.dmg` on the page is still the one from run 49568694957 (sha256 `c36b35b2…`); run 49577806511's macOS job also succeeded and its artifact was not downloaded. All three installers are version 0.1.0.

### Polish page and language switch
- `python3 -I tools/landing_graphics.py --check` → regions agree with `host/src` in en and pl, and "English and Polish pages have the same structure" (same ids, same tag counts).
- The same 37 scripted interaction checks pass on both pages (English, then Polish: Polish relation names, decimal comma, "Takt 8,0 z 16", "Pauza"). 0 external requests, 0 console errors on each.
- 0 px page and header overflow at 320, 390, 768, 1024 and 1440 px on both pages. Each `.deb`, `.dmg` and `.exe` link delivers the file whose SHA-256 equals the value printed on the page, on both pages. 10 requests, all same-origin; 5 images, all loaded, none without alt text, one `h1`, correct `lang` on each page.
- Language switch: a real mouse click on the other-language link, with the page scrolled to each of the section ids `explore`, `checks`, `status`, `download` and `faq` (and at the top), lands on the same section of the other page in both directions (EN→PL and PL→EN, 12 cases) with `lang` changed. An earlier "wrong section" result came from Playwright's `locator.click()` scrolling the page before the click event; it is a test artefact.
- No JavaScript: recipe tabs still switch on both pages, demos are replaced by a note in the page's language, copy buttons stay hidden. Reduced motion: nothing runs, the replay button says "Replay" / "Jeszcze raz", scrolling is not smooth. Keyboard: the skip link, brand, nav, both switch links each take focus in order with a 2 px outline.
- Downloads section changed from a two-column to a three-column layout (one column under 720 px, two from 720 px with the third card full width, three from 1100 px): the three Download buttons line up, the SHA-256 shows in two lines of 32 characters, and the commands wrap at spaces instead of scrolling. Reviewed by eye at 1440, 1024 and 390 px, English and Polish.
- Reviewed by eye on desktop and a 390 px phone: Polish hero, explorer with the Polish recipe names, the three download cards, Windows card text.
NOT RUN: the Windows installer on any Windows machine (install, SmartScreen steps as worded, WebView2 download, uninstall, audio, MIDI, per-user data folder `%APPDATA%\app.submotif.desktop`), code signing; Edge/Firefox/Safari rendering; a native-speaker read of the Polish text (written by Claude); screen-reader pass in either language.
