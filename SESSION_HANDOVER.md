# Session handover — 14 Dec 2026
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).

## 19 Dec 2026 — macOS onboarding prototype (ADR-111, proposed), branch `claude/focused-keller-lvnru0`
- Added `prototypes/macos-onboarding/` (static HTML/CSS/JS, strict CSP, no network): 18 routes covering download, DMG preview,
  first-open dialog, **pop-up sign-in over a locked app** (animated sequencer backdrop, glowing logo, show/hide password, keep-signed-in, simulated Touch ID/passkey sheet; welcome, sign in/create/verify/recover, no license, activating, active,
  limit reached, offline), **website checkout and order confirmation** (sample price, declined-payment path), license dashboard, open. Entry: `cd prototypes/macos-onboarding && python3 -m http.server 8000`. Docs: `README.md`, `DESIGN_NOTE.md`,
  `SIMULATED_VS_REAL.md`. Logo: unmodified `site/assets/logo.svg` from `claude/magical-euler-ogpuc6` (landing page on Render).
- Verified here: walkthrough in headless Chromium (26 checks) and buy-flow run (32 checks), no external request; axe-core 0 violations (18 routes, 2 modals),
  no overflow at 390 px, keyboard install, `file://` load. Scripts were ad hoc and are not in the repo.
- Not verified: Safari/Firefox, real Mac, screen readers, user testing. Not built: everything behind the mock.
- Research gap: only the NI Native Access FAQ was readable. Ableton and Serato pages returned 403 and were not worked around;
  check the URLs in `DESIGN_NOTE.md` §2 before copying any specific from them.
- Owner decisions: account vs "no compulsory account", license type/price, Mac count, swap limit, offline window, provider.

## 14 Dec 2026 — licensed units
- 38 licensed replica units (flag-gated, NOT LICENSED; rights holders in COMMERCIAL/LICENSED_SKINS.md). Engine gained beat FX
  (17 types), SPACE/DUB ECHO, send bus, master isolator/EQ, booth bus, COMP, pre-EQ cue, key shift, vinyl start/brake, mute,
  memory cues (engine tests 35/35).
- Real-app verification with the licensed build (apps/desktop/e2e/licensed_controls.py + licensed_retest.py): 344/349 targeted
  checks pass (5 n/a), 2985 controls operated, every one without a visible result re-tested on a fresh unit; 0 dead controls.
  Results: VALIDATION/RESULTS/skins/realapp_sweep.md.
- ADR-065 closed the listed engine gaps (beat FX CUE/preview, beat FX sub-parameter, submix bus, WASH OUT, slip hot
  cue, eject, trim off, saved loops in the library — migration 4) and the units use them; engine 36/36, real-app
  targeted 344/349 (5 n/a) + new-feature checks 7/7. Full sweep not re-run after that.
- ADR-066 then added active loops (loop_arm; flags per track under `activeloops.<asset>` in localStorage — the
  library has no flag field), SYNC ×½/×2, per-channel colour types, colour PITCH/WIDE FILTER, beat FX 17–25, the
  DJM-S/REV7 sub-parameters, reverb freeze, flanger polarity, limiter, attenuators, booth MID, send cue, submix
  meter, ×4 rates; units bound. Real app: targeted 344/349 (0 fail), new-feature checks 10/10.
- ADR-067: two beat FX units (target 0/1 on every beat FX control), TIMEWARP, ENIGMA JET, STRETCH, BIT CRUSH,
  REV ROLL, BEAT BREAK, HELIX speed, HELIX OUT/FILL OUT per the REV7 manual, active-loop flag in the library
  (migration 5). Real app: 344/349 (0 fail), new-feature checks 10/10.
- Not verified: behaviour against physical units; listening; hardware MIDI. Still missing: X1850 Scratch and PUMPER,
  ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH, FADER SYNTH scale, HP/LP FILTER fine fluctuation, MOBIUS falling, more than
  two effects at once (SEVENTY Multi FX, Serato multi mode), factory BEATBREAK patterns (not published).

## State
Phases 00–09 done earlier (qualified local Linux beta, ADR-044…050). Phase 10 (owner instruction of
13 Dec 2026: implement all feasible advanced functionality) is implemented A1–A10:

| Item | What | Verified here | Not verified |
|---|---|---|---|
| A1 | Analysis v2: groove, Bark spectra, recurrence, microtiming (analyser 0.2.0) | analyser fixtures 5/5 | real-music accuracy |
| A2 | Masking, groove fit, tension, anticipation, novelty/development in estimates + planner (ADR-051) | models tests, 2 h soak | weights on real music |
| A3 | 3–4 deck layering over solo spans + bridge layers across handovers (ADR-052, ADR-061) | multideck.rs renders | listening |
| A4 | Generic EQ profiles (ADR-053); hardware-style players + mixer, selectable models, engine scratch/reverse/slip/colour filter, hot cue pads, manual loops (ADR-062, ADR-063) | engine 30/30, smoke 46/46 (re-run after true-scale SVG units); licensed replica skins flag-gated: CDJ-3000X + 5 mixers (ADR-064) | hardware feel, MIDI jog |
| A5 | Learned preferences, Bradley–Terry, hold-out gated (ADR-054) | learning tests | real users |
| A6 | Capability registry, MusicBrainz identity, discovery modes, store links (ADR-055) | unit + opt-in live test | other providers need agreements |
| A7 | Research-only Spleeter 4-stem separation in `experimental/`, SBOM release-exclusion guard; stems as layer-only derived assets in `research-stems` builds (ADR-056, ADR-060) | reconstruction −299.8 dB, stems sensible on fixtures | quality on real music; counsel review |
| A8 | Five A/B listening lessons from the user's library: bass, phrase, filter, groove, tempo (ADR-057) | multideck.rs, smoke | learner test |
| A9 | Plain-language transition notes, accepted-set insight, getting-started (ADR-058) | smoke 40/40 | usability study |
| A10 | Windows cross-build (engine, host, tests, desktop check), manual CI matrix (ADR-059) | cross-build OK; CI run 49147329690 green on ubuntu-24.04, macos-latest, windows-2022 | Windows/macOS audio/MIDI hardware, installers, signing |

## How to verify (commands used this session)
```bash
cmake -S engine -B engine/build -G Ninja -DCMAKE_BUILD_TYPE=Release && cmake --build engine/build
engine/build/engine_tests                                  # 29/29
python3 -I engine/tests/analyzer_fixtures.py engine/build  # 5/5
cd host && cargo test -q --lib                             # 24
cargo test -q --test multideck --test set_maker --test security --test live --test library_analysis
python3 tools/sbom.py                                      # 357 components, 0 blocked, research guard PASS
# app smoke (Xvfb + tauri-driver): VALIDATION/RESULTS/PHASE07.md → 46/46 (phase07_e2e_smoke.txt)
cargo test -q --features research-stems --test stems      # research build: stems contract
# research separation: experimental/README.md → a7_separation.txt
```

## Next exact actions
1. Re-run `.github/workflows/cross-platform.yml` (Actions → cross-platform → Run workflow): Linux and macOS
   passed; Windows failed on file replacement, fixed in a5e96b1 — confirmed by run 49147329690 (all three green, ADR-059).
2. Owner/external: licences for the replica skins (COMMERCIAL/LICENSED_SKINS.md); hardware qualification, macOS signing, counsel review (incl. Spleeter weights),
   provider agreements listed in ADR-055, listening/user studies — see COMMERCIAL/RELEASE_READINESS.md.
3. Feasible software next: MIDI jog → scratch binding; grid inheritance for stems from their source (stems are sample-aligned);
   layer "partners" (two layers sharing a phrase); a breakdown-handover lesson.

### 13 Dec 2026 — licensed faces redrawn from manufacturer references
All six licensed units (CDJ-3000X; DJM-A9, DJM-V10, Xone:96, Xone:92, MODEL 1) were redrawn from official
top views / manual drawings (ADR-064 addendum). Verified: type-check, preview renders, licensed app built and
full Booth rigs screenshot-reviewed; default build smoke 46/46 (first run had one flaky failure in the Settings
taste-profile step, "filter-assisted avoided", which waits 5 s for the profile to save — unrelated to the faces,
passed on rerun; worth hardening); SBOM release-exclusion guard PASS; no product names in the default bundle.
Not verified: the licensed faces in WebKit on macOS/Windows; behaviour against real hardware; licences (none).

### 19 Dec 2026 — Set Maker research-spec build (branch `claude/laughing-bell-nwewoy`)
Implemented (see FEATURE_STATUS F19–F25, ADR-097): Keep the landing (all four editable techniques, level-matched mode, repeat guard), transfer step + unheard-pair repeat, five controlled lessons, upper-accent repeat descriptor, chapters + planner re-rank, bounded repair, drum marks + "Why this moment?", personalisation hold-out fixes, validation tooling, gated generation architecture.
Verified: `cargo test --lib` 51 passed; `set_maker` end-to-end passed (~104 s; needs `engine/build` fixtures built with cmake); `tsc` and `npm run build` pass; Tauri `cargo check` passes.
Not verified: nothing was run in the live app, no listening, no human study, no real provider. Since built: chapter editor, repair panel with steering, marks panel, learning versioning/shadow/events. Not built: real generation provider.
No PR was opened.

## 19 Dec · Hardgroove (ADR-110)
Set brief → Journey → Hardgroove applies a soft rhythm preference. The saved brief keeps the preference for regeneration. Learn → Controlled exercises isolates swing on quiet hats. The public loop and energy examples are on the Render branch. See VALIDATION/RESULTS/hardgroove.md for coverage. Existing public installers are separate builds.
