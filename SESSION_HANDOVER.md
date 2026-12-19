# Session handover — 19 Dec 2026
Branch `claude/laughing-keller-lmwzkm` (fast-forwarded to `claude/laughing-bell-nwewoy` 271fd18, then ADR-068).
Environment: Linux x86_64 container, no audio/MIDI hardware, no microphone, no Google key.

## 19 Dec 2026 — Talk and generated takes (ADR-068)
- Owner asked for Google voice control and "songs by talking"; plan approved: own key in the OS keychain, one HTTPS
  request per push-to-talk (not Gemini Live), keyring dependency.
- Built: `host/src/talk.rs` (EN/PL local grammar, strict tool-call validator, screen pin), `voice.rs` (16 kHz WAV),
  `google.rs` (Interactions API adapter, failure classes), `music.rs` (quote → approval → one job → validated WAV →
  Save to crate; migration 7), `secrets.rs` (keyring), `engine/src/capture.cpp` (separate input device),
  MIDI `Target::Talk`; UI: Talk panel + draft card + take inbox on the Set screen, Google panel in Settings.
- Verified: engine 39/39, host lib 60 (+1 ignored keychain test, passes with GNOME Keyring), integration suites,
  E2E smoke 52/52 incl. 6 Talk/Google checks. Details: `VALIDATION/RESULTS/ADR068_TALK.md`.
- Not verified: anything against Google or a real microphone/controller.

## 19 Dec 2026 (later) — takes in use (ADR-069)
- Usable span in a saved take (+ saved loop), a take as a layer over a chosen track (compare → Keep → Undo, Talk
  "put the take under this track"), editable takes ("Keep editable": Google stores 55 days) with priced edits as new
  versions (Talk "at 0:32 replace the ride …"). Migration 8.
- Fixed three real defects in the shared offline renderer / layering (see ADR-069): command-queue overflow and an
  empty-deck pause on windows deep into long sets (also hit Keep-the-landing on late transitions), and lock hashes
  broken by re-sorting automation.
- Verified: host lib 64, all integration suites incl. new `takes.rs`, E2E smoke 55/55. Not verified: Google edits.

## 19 Dec 2026 (latest) — Talk follow-ups (ADR-070)
- Reuse before buying (similar takes on the draft), local darker/brighter with measured change and Keep/Undo,
  "bring it back near the end", "Show me what that means" → Return lesson, EN/PL evaluation corpus + live runner.
- Verified: host lib 66, talk_eval 33/33 local and 0 unasked paid actions, takes.rs tone −5.7 dB, smoke 58/58.

## Next exact actions (Talk)
1. Owner: in Settings → Talk and generated music, paste a paid-tier Gemini key, switch on spoken requests; try
   "bass out one bar earlier" by holding Talk. Or from a terminal:
   `GEMINI_API_KEY=… cargo test --release --test google_live -- --ignored --nocapture understand`
   and the whole corpus: `GEMINI_API_KEY=… cargo test --release --test talk_eval -- --ignored --nocapture`
2. Owner, paid (US$0.10): switch on new music and generate one take, or run the `lyria` live test with
   `SUBMOTIF_ALLOW_PAID=1`. Report whether the take parses, its tempo and how many usable bars the grid finds.
3. Owner, paid: tick "Keep editable" on one take and price an edit from the inbox; report whether the edited version
   keeps tempo and length. Then: Gemini Live conversation, MRT3 play-along on a supported Mac.

## Earlier: session handover — 14 Dec 2026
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
