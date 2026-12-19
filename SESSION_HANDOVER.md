# Session handover — 19 Dec 2026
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
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).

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
