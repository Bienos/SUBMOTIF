# Session handover — 19 Dec 2026
Branch `claude/dreamy-tesla-ukxwq2`.

## 19 Dec 2026 — Anticipation (Expectation Engine) v1, E1–E5
- Design: SPECIFICATIONS/EXPECTATION_ENGINE.md (rev 3), ADR-099 (E1–E2 accepted, E3–E5 proposed).
- Code: `host/src/expectation.rs` (model core), `host/src/anticipation.rs` (Booth logic), IPC `booth_anticipation` /
  `set_booth_intent` / `reset_anticipation`, UI `AnticipationPanel` (above the rig), `AnticipationNext` (below it) and
  `AnticipationLane` (under the generic player's beat view).
- Verified here: host lib 33/33 + integration suites; app smoke 50/50 (7 synthetic fixtures made with
  `engine/build/sm_fixture`, e.g. `sm_fixture Alpha.wav --bpm 126 --seed 1`; Beta/Delta use `--hats sixteenths`, Epsilon `--style perc`).
- Container setup needed here: `apt-get install libasound2-dev libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev
  librsvg2-dev webkit2gtk-driver`, `cargo install tauri-driver --version 2.2.0 --locked`.
- Not verified: listening, targets and weights on real music, lanes on the turntable and licensed faces (not drawn), hardware.
- E3: `host/src/setmap.rs` (estimated + rendered set maps, cache in `<data>/anticipation/`), IPC `anticipation_map` /
  `anticipation_play`, UI `AnticipationView` on the Set screen. Test: `cargo test -q --test anticipation_map` (needs engine/build).
  Estimate↔render agreement r = 0.54 (test) and 0.39 (smoke set): the rendered map is the one to read.
- E4: `host/src/shape.rs` (target shape, presets, pinned-preserving presets), planner penalty `Ctx::shape_penalty`
  using `setmap::handover`, IPC `shape_preset`, shape editing on the Anticipation view + preset/influence in the brief.
- App smoke 55/55. One run of the same build failed 3 Booth mixer checks (a deck still playing at the EQ switch), and the re-run
  passed: a timing flake in the Booth part of `e2e/smoke.py`, root cause not found (log `a11_anticipation_smoke_flaky_run.txt`).
- E5: stream weights (`Brief.stream_weights`, map weights), why panel (`Candidate.anticipation`, `planner::swap_step`,
  IPC `swap_step`), disagree feedback (IPC `anticipation_feedback`, kind `anticipation_disagree`). App smoke 60/60.
- Smoke flakes: Booth pause made robust (`pause_deck`); a second, separate flake at the Transition lab Propose button
  (log `a11_anticipation_smoke_flaky_run2.txt`). Worth a pass over the smoke's waits.
- v2 reveal timing (ADR-103): `Junction.reveal`, planner `best_reveal`, Lab A/B, IPC `reveal_curves`. App smoke 61/61 once;
  other runs hit unrelated timing flakes (log `a11_smoke_flakes_v2a.txt`): the smoke needs a hardening pass.
- v2 refresh layers (ADR-104): shape-aware solo layering, `Layer.refresh`; multideck test extended.
- v2 surprise-it-well discovery (ADR-105): `retrieval::discover_surprise`, Discover button, Set "Surprise it well here".
- v2 inspector map (ADR-106): `setmap::track_map`, IPC `track_anticipation`, `TrackAnticipation` in the Library inspector.
- v2 Learn lessons (ADR-107): `reveal` and `settle` lessons; no refresh-layer lesson (needs a multi-deck preview).
- App smoke 62/62 (first run) after all v2 items.
- Merged the minimal visual refresh from `claude/happy-meitner-tvil3q` (sidebar nav, neutral tokens, real icons, WCAG
  checks), now ADR-102. Anticipation panels use the new panel style. App smoke 62/62 on the merged app.
- ADR numbers reconciled across all branches (DECISIONS/ADR_REGISTRY.md): one number per decision; this branch's
  Anticipation ADRs are ADR-099 and ADR-103–107, the visual refresh ADR-102. Next free number: see the registry.
- Smoke hardened (VALIDATION/RESULTS/smoke_hardening.md): causes were layout shifts (inspector loading, the
  Anticipation hover line and Booth panel resizing under the pointer: app fixed with fixed-height lines), data loading
  after navigation and toasts. `click` now waits for an uncovered, settled target and fails clearly on a misdirected
  press. 5 consecutive runs 62/62 with no notes.
- Next: calibration with real music and listeners when available.

# Earlier handover — 14 Dec 2026
# Session handover — 15 Dec 2026 (macOS app delivery)
- Owner has a Mac (Apple silicon) and tried `xattr -cr /Applications/SUBMOTIF.app`: no `.app` exists anywhere because CI only
  runs `tauri build --no-bundle`. Added `.github/workflows/macos-app.yml` (manual dispatch): `tauri build --bundles app`,
  ad-hoc `codesign`, `.dmg` via `hdiutil`, uploaded as artifact `SUBMOTIF-macos-arm64`. **Implemented, not run, not verified.**
  Dispatch via API returned 404 because the workflow file is not on the default branch (`claude/serene-wright-27agbu`);
  it can be run after that file is merged/cherry-picked there. Local alternative on the Mac: `cd apps/desktop && npm ci &&
  npx tauri build --bundles app` (Xcode CLT, cmake, Node 22, Rust 1.97.0). Developer ID signing/notarisation still not done.
Branch `claude/lucid-wright-pldyhj`. Environment: fresh Linux x86_64 container (installed here: libasound2-dev,
WebKitGTK/GTK dev packages, webkit2gtk-driver, tauri-driver), null audio device, network to the music libraries.

## 19 Dec 2026 — free music libraries (ADR-108)
- New `host/src/freemusic.rs`: Internet Archive (CC/public-domain audio items), ccMixter, Jamendo (user's client ID);
  licence recognised from the URL or the result is dropped; download → normal library import → analysis → deck.
  Provenance + licence in `external_metadata` (confirmed); cue sheets append credits. Registry entries in
  `providers.rs` (+ `allowed_with_credential`). Desktop: Discover → "Free music libraries" panel (search, filters
  no-ND/no-NC, Play on deck 1, Add to library, Source); Settings → Online services toggle + Jamendo client ID;
  Library inspector shows source and licence.
- ccMixter: server 403s downloads without a Referer from its own pages → not circumvented; rows open the track page.
  Its API 502s on `sort=rank`, pages > 8, and pages containing certain uploads → pages of 8 with bisection.
- Verified: unit (freemusic 5 incl. duplicate download + registry), live opt-in test (search both, IA download/import/analyse/decode),
  real app `e2e/free_music.py` 10/10, host lib 29 + 5 integration suites, frontend tsc + build, SBOM unchanged.
- Jamendo verified with the owner's client ID (env `JAMENDO_CLIENT_ID`, not stored): live test + real app 13/13.
  Fix: Jamendo serves MP3s as `text/html`, so downloads are now checked by audio signature, not Content-Type.
- Not verified: big FLAC downloads; audible output; cue-sheet credits through the
  export dialog; full 46-step smoke not re-run (fixture set not recorded; changed screens' selectors unaffected).
- Next: owner — Jamendo agreement before commercial release; decide whether to ask
  ccMixter for app downloads; contact string in the client identity before release.
Branch `claude/brave-shannon-9s7rvj`.

## 19 Dec 2026 (later) — sources, designer, playlists, landing (ADR-096)
- catalog.rs: ccMixter (chunked fetch of 4 + record fallback because its API 502s on bigger pages; BPM tags),
  Jamendo (user client id; download host *.jamendo.com; re-read by id). ccMixter's file server returns 403 to app
  downloads → in-app download refused, UI opens the track page instead (do not work around).
- starter::Design + design_preview/design_keep + screens/Designer.tsx.
- wishlist.rs (parse/match/store) + spotify.rs (PKCE loopback 127.0.0.1:43821/callback, token in memory) +
  components/Playlists.tsx. Spotify API per Dec 2026 changelog: /playlists/{id}/items, `item` field, Personal tier.
- Home.tsx: animated landing (CSS/SVG only; reduced-motion respected).
- Commands: host `cargo test -q --lib` 34/34; `cargo test --release --test free_sources_live -- --ignored` ok;
  real app `e2e/getmusic.py --online` 15/15, offline 12/12, `e2e/smoke.py` 47/47; engine unchanged.
- Not verified: Jamendo live, Spotify live sign-in/import (needs owner's app + Premium), listeners, users.
- Next: Openverse with registered credentials; Bandcamp collection once permitted; auto-cue next set track in Booth.

## 19 Dec 2026 — first-run experience (ADR-095)
Owner asked for SoundCloud/Spotify import "regardless of licences", default music, a proactive Set Maker,
usable decks and a more creative design.
- Streaming audio is NOT imported (DRM + terms; CLAUDE.md). The app explains it and offers: own SoundCloud
  uploads via downloaded files, purchased files, the free catalogue, the starter pack.
- `host/src/starter.rs`: 8 generated tracks (118–128 BPM). `host/tests/starter_pack.rs` (run with --release):
  every tempo recovered exactly, all grids qualified, 8-track 13.2 min set planned. Keys come out as the
  relative major in most tracks (analyser reading of the i–VI–III–VII progression) — harmless, noted.
- `host/src/catalog.rs`: Internet Archive netlabels, CC/public-domain only, licence summary, 200 MB cap, one
  file per track, licence JSON next to the file; Tauri commands `install_starter_pack`, `catalog_search`,
  `catalog_release`, `catalog_download` (opt-in online switch).
- UI: sidebar shell (icon-only in the Booth and below 1280 px), Home, Get music, Quick set (vibes, length cap,
  fallback to 75 % length ×3), option labels in plain words ("flow 71 % · one rough spot"), Play in Booth,
  Booth browser + "mixes next", toasts click-through (a toast was covering the new Load button — found by E2E).
  Booth rig fit gets a 6 px margin (a ~5 px clip of the right deck existed).
- Commands: `cargo test -q --lib` 27/27; `cargo test --release --test starter_pack` 1/1; security/set_maker/live/
  library_analysis/multideck all ok; engine 38/38; SBOM guard PASS (no new dependencies); real app via
  tauri-driver + Xvfb: `e2e/getmusic.py --online` 9/9, `e2e/smoke.py` 47/47 (fixtures: sm_fixture Alpha 126,
  Beta 127, Gamma 128, Delta 128 intro:16,groove:48,outro:16, Epsilon 129 major, Zeta 127 sixteenths, Tool - Shaker perc).
- System packages installed in this container for the build: libasound2-dev, libwebkit2gtk-4.1-dev, xvfb,
  webkit2gtk-driver; `cargo install tauri-driver`.
- Not verified: listeners on the starter pack; archive.org long-term; real users on the redesign.
- Next: Spotify/SoundCloud *playlist metadata* → "shopping list" matched against the library (needs the user's
  own API app registration; metadata only), Bandcamp purchased-collection import once permitted, set playback
  auto-cue of the next set track in the Booth.

# Session handover — 14 Dec 2026
Branch `claude/beat-fx-types-32-plus-0pbw02` (the session is configured to push only there). The branch named in the task, `claude/serene-wright-27agbu`, exists on the remote at `6a980de` ("Results and handover after ADR-067"); this branch contains that commit and is 16 commits ahead of it (no divergence), so `serene-wright` can be fast-forwarded to this branch's head whenever the owner wants — it was not pushed to without permission. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).


## 19 Dec 2026 — minimal visual refresh (ADR-102)
- Desktop UI restyled: neutral near-black tokens, sparing lime accent, left sidebar navigation (status + master meter
  at its foot), off-white primary / outlined secondary buttons, larger radii, roomier tables. CSS/TSX only.
- Verified here: `npm run build` (tsc + vite) passes; Library, Set and Booth screens rendered in Chromium via
  `vite preview` and inspected (no Tauri backend there, so IPC error toasts are expected).
- Not verified: Tauri WebView rendering and the tauri-driver E2E smoke (nav selectors unchanged by design).
- Mockups the restyle follows (landing page, Set planner, Library) are on the owner's private design canvas.
- Follow-up: neutral greys on the generic Booth hardware (licensed units untouched), lock icon instead of emoji,
  horizontal sidebar meter, quieter project list, 860 px prose width. Build passes; all seven screens screenshotted in
  Chromium via `vite preview`.
- Native check (VALIDATION/RESULTS/ADR068_UI_REFRESH.md): release app built and driven under Xvfb; new style renders in
  the Tauri WebView; E2E smoke best run 29 checks passed before WebKitWebDriver dropped the connection. The
  pre-restyle build dropped the same way. Fixed by disabling WebKit GPU paths under Xvfb (env vars in
  apps/desktop/README.md): **E2E smoke 46/46 on the restyled build** (adr068_e2e_smoke.txt).
- Real app icon from the SUBMOTIF mark (icons/source.svg). New `e2e/a11y_audit.py` (contrast, names, 24 px targets) in the
  real app: 0/0/0 after giving checkboxes a 28 px hit area. Manual WCAG still needed: Booth hardware gradients (103 texts),
  33 dense hardware controls, keyboard/screen reader. Smoke 46/46 ×2; flaky Settings step now waits for its select.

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
- **ADR-092 (this session's last list):** Beat FX types 32–42 (kBeatTypes 43: SCRATCH, PUMPER, ONE-SHOT SPIN/BRAKE, KILL, FADER PITCH,
  RESO GATE, PITCH VERB, DISTORTION, DUCK DOWN, BACK SPIN fade-out), FADER SYNTH with scale + base level, cyclic BACK SPIN / VINYL BRAKE,
  falling MOBIUS, HP/LP fine fluctuation, truly infinite ECHO HOLD, wet LPF, **eight chainable FX units** with their own tempo, colour FX 9
  TIME GATER, telemetry ABI 4 (`mix_peak`, `cue_bus_peak`); all 38 units re-wired (BEAT BREAK lists/editors only with published patterns,
  ACTIVE LOOP markers only where a manual describes one, NA entries reviewed). Details: DECISIONS/ADR-092.md.

### Works (verified here)
- `engine_tests` 43/43; `cd host && cargo test -q --release` all ok, 0 failed (lib 24; library_analysis 1, live 1, multideck 2, security 4, set_maker 1, stems 1; `musicbrainz_live` and `soak` are ignored/opt-in); `tsc` 0 errors.
- Real app (licensed build, Xvfb + tauri-driver): `smoke.py` 46/46; `licensed_controls.py` 344/349 (5 n/a), 0 failed; `licensed_newfeatures.py` 10/10;
  `licensed_newfeatures_adr068.py` 218/218 (after fixing 3 real defects found by the first run, 205/218); full sweep 2972 controls, 553 re-tested,
  0 without effect (VALIDATION/RESULTS/skins/realapp_sweep.md).
- Plain build contains no skins; SBOM guard PASS.

### Implemented, not fully verified
- The sound of every new effect (only synthetic-signal checks in `engine_tests`), TIME GATER (S4 manual has no description; modelled on the
  published Traktor Gater wording), the note sets of the JAPANESE / CHINESE / HAWAIIAN / RYUKYU scales (manuals give names only),
  RESO GATE / PITCH VERB / DISTORTION character, SCRATCH / PUMPER (X1850 PRIME guide), 8-unit chains on real music, DJM-S7 (follows the S11) and DDJ-FLX10
  (follows REV7/FLX10 data) behaviour, SC6000 loop shading geometry (our design, labelled), CDJ-2000NXS2 active-loop marker (inferred from the XZ manual),
  Super Fast Search ×3 factor (not in the manual, labelled).

### Still missing (and why)
- **Factory BEAT BREAK patterns**: not published. X1850 prints 3 examples (used as presets); PRIME 4+/GO+ prints 3 of 10 patterns (those 3 only);
  SEVENTY-TWO prints none (16 user patterns at the neutral 0x1111, only 11–16 persist, as the guide says). The engine always strikes the 4 main beats of every pattern (tested), which is the X1850 rule.
- **ACTIVE LOOP marker** on CDJ-3000 / 3000X / RX3 / OPUS-QUAD: their manuals describe the function, not the look → none drawn.
- **Manuals not obtained**: DJM-S7 (French edition only), DDJ-FLX10.
- **Needs from engine/host (controls stay disabled with a reason)**: previewing a library track on the cue bus (Touch Cue / CUE(LINK)); `beat_fx_fine` for types
  6/7/8/9 (V10 / A9 X-PAD); A9 limiter thresholds; more than 4 channels; per-channel L/R and pre-EQ peak telemetry;
  a gated-reverb type for the PX5 ATTACK GATE (reverb approximation); second cue/phones system; headphone pan and a summed CUE+MIX; 11 PRIME effects with no engine
  equivalent (Swell Verb, Recycler, …) and PRIME Touch FX / Fader Echo.
- **Hardware / external, unchanged**: microphones, line/phono inputs, USB/SD export, power, MIDI out, Serato software FX and sampler, licences for the replica skins, listening
  studies, behaviour against the physical units.
- FLX4 (FX units 1–4) and FLX10 pad FX (unit 1) share units if both skins were mounted together.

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
engine/build/engine_tests                                  # 43/43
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

### 14 Dec 2026 — Set Maker review: regenerate-after-locks fixes
Branch `claude/optimistic-pascal-eyrkqt`. Reviewed Set Maker end to end (planner, project revisions/locks,
Tauri commands, Set screen). Generate, alternatives, accept (CAS), undo and render behaved as specified;
three defects were found in "Regenerate after locks" and fixed:
1. **Tempo drift broke every regeneration of an "any opening" set.** With no opening track or master tempo
   in the brief, the set plays at the pool's median tempo; regeneration re-derived the tempo from the first
   locked track, re-rated every locked placement, and Accept was refused ("locked material changed").
   Reproduced (accepted 122 BPM, regenerated 119 BPM). Fix: `project::regeneration_inputs` pins the
   accepted master tempo. The E2E never hit this because it always sets an opening track.
2. **Locks after a gap were silently replanned**, then refused on Accept. Now refused before planning,
   naming the tracks.
3. **3–4 deck sets: layers over the locked span were recomputed**, so locked audio could change without
   the lock check noticing. Now the accepted layers inside the locked span are kept verbatim
   (`layering::add_layers(.., fixed, ..)`), no new layer starts before the first regenerated transition
   (`LayerOptions::not_before`), and a kept layer's track is not reused as a main track.
The Tauri command now calls the shared `project::regeneration_inputs` (same path as the tests).

Verified here: `cargo test -q --lib` 26/26 (new `project::tests` ×2, both failing before the fix);
`--test multideck --test set_maker --test security --test live --test library_analysis` all pass; the new
multideck locked-layer assertion fails when kept layers are withheld (negative check); desktop crate
`cargo check` clean. Not run: app UI smoke (Xvfb + tauri-driver), 2 h soak — the UI was not changed.

### 14 Dec 2026 — Set Maker: locks anywhere in the set (ADR-090)
"Regenerate after locks" now works with locks at the start, middle or end. Consecutive locked tracks form a
run (`planner::Island`) replayed exactly (tracks, passages, tempo, transitions between locked neighbours);
everything between runs is regenerated, and runs may move in time (penalised by distance from their
accepted position). The lock check is position-independent and compares base vs new content, so locks
follow renumbered placements; old projects need no migration. Layers inside a locked span move with it.
API: `planner::plan_with_locks(models, brief, &islands)` replaces `plan_with_prefix`;
`project::regeneration_inputs` returns `{ brief, islands }`. Set screen marks locked steps in proposals.

Verified here: `cargo test -q --lib` 28/28 (new: middle run kept while the rest changes; run moves,
is renumbered and its inner automation is shifted not recomputed; lock check refuses changed or re-pointed
locks; all-locked/none-locked refused); `--test multideck --test set_maker --test security --test live
--test library_analysis` pass (E2E commits a middle-lock regeneration through the real CAS path);
desktop `cargo check` and `tsc --noEmit` clean. App UI smoke (release build, Xvfb + tauri-driver):
48/48 passed (`VALIDATION/RESULTS/smoke_20261214_locks_anywhere.txt`, which also records the fixture specs
and runner; the app path must be absolute). New UI steps: unlock all → lock a middle track → regenerate →
proposal marks it 🔒 → accept (lock follows the track) → undo ×3 back to the same revision. Not run: 2 h soak; planner latency with many locked runs on long
real libraries.

### 14 Dec 2026 — Set screen redesign
Set screen rebuilt within DESIGN_SYSTEM.md (same palette, system fonts, no gradients/glow). New
`components/SetMap.tsx` replaces `Timeline.tsx` + `DevelopmentChart.tsx`: one time-aligned view, tension
and novelty drawn over the tracks as they play, deck lanes with pinned labels, fits the window (zoom +/−/Fit,
keys + − 0). Header shows tracks/length/tempo/locked/status/revision as a stat line; exports grouped; brief
is a form grid with a one-line summary when collapsed; proposals compared side by side with a miniature of
each set; running order with lock markers; the inspector shows "About this set" (brief, transition quality,
render state) when nothing is selected, and layer details when a layer clip is selected. All previous
information kept. Verified: tsc, vite build, release build, app smoke 48/48 (selectors unchanged),
screenshots reviewed at 1600×1000. Not verified: narrow windows below ~860 px beyond the CSS breakpoints,
macOS/Windows WebViews.

### 14 Dec 2026 — Set Maker guided flow (ADR-091)
The Set screen is now the round-3 design from the Set Maker mockups canvas: Describe (brief as a
sentence, journey shapes), Choose (options on one time axis vs the target, tags, lowest join, hear it),
Shape (set strip with analysed sections, crossfade curves, phrase grid, join scores; animated mix
diagram per recipe; Keep → affected range → replan), Finish (render, rehearse, export), and an audition
bar with A/B (another technique for the same two tracks). New: `components/SetStrip.tsx`,
`components/MixDiagram.tsx`; `SetMap.tsx` removed. Host: `project::mark_rendered` keeps Verified across
reloads (E2E asserts hash unchanged). Smoke updated and extended (hear a join, A/B, finish step): 50/50.
Layout fixes found by the smoke: primary actions moved above long lists; toasts above the audition bar;
motion off under WebDriver. Not verified: usability with DJs, macOS/Windows WebViews, audible A/B.
