# Status — 13 December 2026

## Current state
Production build in progress on branch `claude/serene-wright-27agbu`. Verified on Linux x86_64 VM (no audio hardware, no Mac).

| Phase | State | Evidence |
|---|---|---|
| 00 Qualification | DONE (Linux; macOS/hardware BLOCKED) | `VALIDATION/RESULTS/PHASE00_QUALIFICATION.md`, ADR-044 |
| 01/02 Audio core + mixer | DONE for 2–4 decks, offline; device latency/hotplug BLOCKED (no hardware) | `engine/tests/engine_tests.cpp` 19/19 |
| 03 Library + analysis | DONE (slice) | `host/tests/library_analysis.rs`; analyser fixture regression 5/5 |
| 04 Passages + retrieval | DONE (baseline: exact filters + z-scored handcrafted similarity; no embeddings) | `host/src/retrieval.rs`, `host/tests/set_maker.rs` |
| 05 Transitions | DONE (2-deck: bass swap, blend, percussion-first, filter, breakdown). Loop-assisted NOT offered (seam validation not implemented) | rendered preview + measured gates in `set_maker.rs` |
| 06 Set Maker | DONE (slice): beam search, anchors, duration window, journey corridors, independent validator, CAS revisions, locks + regenerate tail, undo, full WAV render | `planner.rs` oracle tests, `set_maker.rs` |
| 07 UX | DONE (slice): Tauri app with Library/inspector/grid edit, Discover, Transition lab (render + audition), Set (brief, proposals, timeline, locks, regenerate, undo, WAV/cue/M3U export), Booth (2 decks + mixer on control registry), Learn, Settings (device, output routing, backup). Portable project export, relink UI, restore, WCAG audit NOT DONE | `VALIDATION/RESULTS/PHASE07.md`, E2E smoke 16/16, ADR-045 |
| 08 Professional | DONE (slices; hardware items BLOCKED): set/preview gain staging DONE; deck keylock DONE (time-stretch, latency-compensated, ≤0.02 cents, onsets ≤0.5 ms vs varispeed, RT-allocation-free); MIDI input + learn DONE (logic tested; no ports in VM); 4-deck Booth DONE; portable project export/import DONE (bit-identical re-render); verified backup + guarded restore DONE (DB03 slice); 2 h soak DONE (render 99× realtime, 0 clipped, 525 MB peak RSS); explicit taste profile DONE (no learning); hardware qualification BLOCKED | `VALIDATION/RESULTS/PHASE08.md`, ADR-045 §8–11, ADR-046, ADR-047, ADR-048, ADR-049 |
| 09 Release | QUALIFIED LOCAL BETA (Linux): SBOM + licence review (0 blocked, 5 MPL review), audits clean, SEC01/02/05 tests, 3 security defects fixed, .deb built/installed/smoke 31/31/uninstalled; macOS signing, hardware, legal, WCAG BLOCKED | `VALIDATION/RESULTS/PHASE09.md`, `COMMERCIAL/RELEASE_READINESS.md`, ADR-050 |
| 10 Advanced | IMPLEMENTED A1–A10 (owner instruction; verification gaps listed per item): A1 analysis v2 DONE, A2 musical models DONE, A3 multideck layering + bridge transitions DONE (implemented, listening not verified); A4 generic EQ profiles DONE; hardware-style Booth with selectable equipment models (CDJ-class player, turntable; Xone-class, DJM-class, rotary mixers), jog scratch, REVERSE, SLIP, sound-colour FX, fader curves, crunch DONE; licensed replica skins — 38 units (8 players, 19 mixers, 11 controllers; COMMERCIAL/LICENSED_SKINS.md) built behind a flag — NOT LICENSED, excluded from release builds; every enabled control verified wired in the real app (VALIDATION/RESULTS/skins/realapp_sweep.md: 2985 controls, 344/349 targeted checks, 0 dead); A5 learned preferences DONE (gated, not user-evaluated); A6 discovery modes + provider registry + MusicBrainz identity DONE; A7 research-only source separation DONE (separate tool + stems as derived layer assets in research builds, excluded from release, fixture-verified; real-music quality unverified); A8 A/B listening lessons DONE (not user-tested); A9 explanations + onboarding DONE (not user-tested); A10 Windows cross-build verified + manual-dispatch CI green on Linux, macOS and Windows (run 49147329690: build + engine/analyser/host tests); audio/MIDI hardware on Windows/macOS unverified | ROADMAP.md, ADR-051…ADR-064 |

Engine fix this session: denormal flush-to-zero guard in `Engine::process` (offline set render 66 s → 6 s for 8.4 min; also protects live callback from CPU spikes).

Landing page (15 Dec 2026, ADR-077/069/071): static site in `site/`, in English and Polish (`site/pl/`, switch in the header), offering three beta installers listed in `site/downloads.json` with their sha256: the Linux x86_64 `.deb` (rebuilt from current code, 6.62 MiB), the macOS Apple-silicon `.dmg` (5.35 MiB, run 49568694957) and the Windows x64 NSIS `.exe` (4.04 MiB, run 49577806511). The Mac and Windows installers are built by the `cross-platform` workflow, unsigned (no notarisation on Mac), and have never been run on those systems.
Landing page redesign (ADR-079): handover explorer drawn from the app's own recipe definitions (`tools/landing_graphics.py`, `--check` detects drift), key / beat-alignment / low-end-clash demonstrations, journeys-and-locks demo, FAQ. Chromium-tested (37 interaction checks, no overflow 320–1440 px, CSP clean); no audio demo; not deployed. Details in `VALIDATION/RESULTS/landing_page.md`.
Landing page realism pass (ADR-087, 19 Dec 2026): generated three-band track waveforms and an invented example library across the hero decks, feature tiles, transition deck view with mixer, and a set-planner table with locks and versions; loop maker with transport, key, volume, meter, per-part mixer and effects; footer with terms, privacy, security and open-source licence pages (EN/PL, `tools/landing_legal.py --check`). Implemented, not fully verified: headless Chromium only; legal texts are unreviewed drafts with the operator details missing.
Landing DJ booth (ADR-109, 19 Dec 2026): second view of the loop-maker section with two decks of synthesised hard techno (four styles researched from
Chlär, Yanamaste, Dax J, Alarico and Phil Berg's published production traits, R45; thirty-two original tracks, crate filter by style), sync, loops, hot cues, isolator EQ, filter,
three crossfader curves, beat FX and a 16-bar auto bass swap. Each track's main section measured against 16 CC netlabel tracks of its style
(`tools/booth_render.js`, `jam_compare.py`). Implemented, not fully verified: headless Chromium only, not listened to on speakers here, not tried in
Safari/Firefox or on phones.
Live at https://submotif.onrender.com (Render, auto-deploys `site/` from this branch); submotif.vercel.app redirects there.
Landing techno sketch (ADR-084, 19 Dec 2026): playable Web Audio groovebox in `#jam` (vibes, light pad, parts, Drop, 16-step grid). Implemented, not fully verified: runs and switches phases in headless Chromium; not yet listened to on speakers, not tried in Safari or on a phone.
Sound rebuilt (ADR-085): each part redesigned after techno production practice (tuned 909-style kick, kick-reverb rumble and rolling bass, grooved hats with ride/crash, 909-style clap, new Perc lane, 303-style acid voice with real slides, dub chord into a tempo-synced ping-pong delay), the light pad no longer filters the drums, phrase fills, a 4-bar build. Fixed a zero-length delay that rang on every stab. Measured offline (`tools/jam_render.js`, `VALIDATION/RESULTS/jam_sound.md`); still not listened to on speakers, not tried in Safari/Firefox or on a phone.
Seven styles (ADR-086, research R44): Warehouse, Hypnotic, Dub, Acid, Detroit, Peak time, Hard, each with its own kit (kick tuning/drive, rumble, bass voice, clap or snare, bit-crush, synth voice, echo); straight timing except Detroit; 6-bit hats; styles within 1 dB of each other. Implemented, measured offline and run in headless Chromium; not listened to on speakers.
Measured against 18 real techno tracks (ADR-088, `tools/jam_compare.py`): the hiss (white-noise hats, bright reverb) is gone; every style now sits inside the real tracks' range on band balance, high-end character and bass in the gaps. Not yet confirmed by ear.
Per-style comparison with 33 real tracks (ADR-089): shorter hats, punchier kick, real stereo width, even 16ths, brighter Hard; each style within 0-3 measures of its own references. Not yet confirmed by ear.
Landing page restructure (ADR-083, 19 Dec 2026): scenario-led copy (what you can do / what makes it different / three moves) with abstract animated visuals, hero canvas, OS-aware download cards with folded install steps; screenshots removed from the page. Checked in headless Chromium (desktop Mac/Windows UA, iPhone viewport): no console errors, no horizontal overflow, OS detection, `landing_graphics.py --check` and `make_download_manifest.py --check` pass. Not checked on real Safari/Firefox or on a phone.
Installed-package smoke 47/47, engine 38/38, `.deb` removes cleanly, release-exclusion guard PASS, no licensed skins in the package (`VALIDATION/RESULTS/landing_page.md`).
CI `cross-platform` on the work branch: bundle run 49568694957, test run 49568863885 and bundle run 49577806511 (adds the Windows installer) all green on ubuntu-24.04, macos-latest and windows-2022 (step-level; no per-test counts readable).
macOS package inspected from the CI artifact: valid UDIF, `SUBMOTIF.app` with arm64 app and analyser executables, bundle id/version correct, no licensed-skin or stem strings.
Windows installer inspected from the CI artifact: NSIS self-extractor holding x86-64 app and analyser executables, no licensed-skin or stem strings; it downloads WebView2 if missing (Tauri default, not seen in the installer).
Implemented, not fully verified: the macOS and Windows apps have never been run on a Mac or a PC (WKWebView / WebView2, Core Audio / WASAPI, MIDI, the Gatekeeper and SmartScreen steps as worded, install and uninstall, signing; Mac signing needs an Apple Developer ID and six repo secrets, Windows signing needs a code-signing certificate); Intel Macs and Windows on Arm are not offered; the Polish text has not been read by a native speaker; page only driven in Chromium, not deployed anywhere, no fresh-machine install. Installers are not committed (gitignored); publishing is the owner's decision.

## Blocked (does not block development)
Real audio device routing/latency/hotplug and MIDI ports (no hardware), macOS build/sign (no Mac), listening tests (SM16, MA07 DJ ratings), authorised music corpus, legal/licence approval, held-out analysis accuracy.

## Known issues
- Set gain staging is loudness/true-peak trim plus analysed overlap headroom (ADR-045 §8–9), no limiter; clipping remains possible with unusual material and is reported (time + track) by the render gate.
- Single WAV export is limited to ≈6 h 12 min (RIFF 4 GiB); refused up front.
- Transition estimates rarely separate recipes (identical scores for bass swap/blend/filter at the same junction); the rendered, measured preview is the discriminator.
- Keylock priming costs ≈2.3 ms of callback time per deck start/jump (VM); use ≥256-frame buffers until measured on hardware. Sets/previews stay varispeed. Loop-assisted recipe not offered.
- App icons are the Tauri template placeholders: replace before any release.
- Vendored Signalsmith Stretch: recorded as 1.4.0 (a670068) but header constant reads 1.3.2 — reconcile in phase 09 SBOM.
- Missing-file relink UI not built. Backups cover the database only; waveform blobs missing after a restore on another machine degrade to "re-analyse".

## Next action
Close release blockers that need the owner or hardware (COMMERCIAL/RELEASE_READINESS.md "Open items"):
macOS build + Developer ID signing/notarisation on a Mac, audio interface / MIDI controller qualification,
key lock listening test, counsel review (MPL components, missing licence texts, rights wording, name),
real icons, WCAG audit. Phase 10 (optional advanced work) only after those or by explicit choice.

## 19 Dec 2026 · Hardgroove
The Set Maker journey and the sixth controlled exercise are implemented. The web demo has a separate synth and an illustrative energy planner. See ADR-110 and VALIDATION/RESULTS/hardgroove.md.
