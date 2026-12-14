# Session handover — 13 Dec 2026
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).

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

### 14 Dec 2026 — Set Maker: locks anywhere in the set (ADR-065)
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

### 14 Dec 2026 — Set Maker guided flow (ADR-066)
The Set screen is now the round-3 design from the Set Maker mockups canvas: Describe (brief as a
sentence, journey shapes), Choose (options on one time axis vs the target, tags, lowest join, hear it),
Shape (set strip with analysed sections, crossfade curves, phrase grid, join scores; animated mix
diagram per recipe; Keep → affected range → replan), Finish (render, rehearse, export), and an audition
bar with A/B (another technique for the same two tracks). New: `components/SetStrip.tsx`,
`components/MixDiagram.tsx`; `SetMap.tsx` removed. Host: `project::mark_rendered` keeps Verified across
reloads (E2E asserts hash unchanged). Smoke updated and extended (hear a join, A/B, finish step): 50/50.
Layout fixes found by the smoke: primary actions moved above long lists; toasts above the audition bar;
motion off under WebDriver. Not verified: usability with DJs, macOS/Windows WebViews, audible A/B.
