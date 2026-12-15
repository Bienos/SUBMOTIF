# Session handover — 14 Dec 2026
Branch `claude/serene-wright-27agbu` (earlier sessions); this session `claude/adoring-ritchie-g91c1g`. Environment:
Linux x86_64 container, no audio/MIDI hardware, no Mac, no Windows host (Wine broken here).

## 14 Dec 2026 (later) — R44 follow-ups, in dependency order (ADR-070 …)
Branch `claude/adoring-ritchie-g91c1g`. Each item: implemented on synthetic fixtures, **not listened to, not verified on real
music**. Numbers and exact commands: `VALIDATION/RESULTS/r44_followups.txt`. Environment setup for a fresh container is listed there.
- **0 Main-pool role filter (ADR-070)** — percussion/texture tools stay on decks 3–4 (`TrackModel::main_role`, `Brief.tools_in_main`).
  Finding: the analyser's `kick_on` is relative to the track's own low band (99 % on a kick-less tool), so it is gated by low-band
  presence; passage `foundation` is unreliable across breakdowns. Real analyser output: full tracks Main, Shaker/Rims LayerTool; unclear
  abstains (stays in the pool). Unit 31/31, multideck 2/2, set_maker/library_analysis/security/live pass, probe unchanged. App smoke:
  first run 23/1 failed (Booth "Load deck 1" step, planner-independent, not reproduced), re-run 46/46.

- **1 Optional tempo ride (ADR-071)** — `Brief.tempo_ride` (BPM per transition, default 0 = constant master tempo; UI "Tempo" select on the Set
  screen). The master moves across each overlap beat by beat with both decks stepped to it (`DeckSegment.rate_steps`, `RateStep`); the validator's
  exact clock check handles the piecewise rate, the planner adds a `ride_alignment` check (beats within 2 frames). Placement-aware planner
  (`master_at/rate_at/span`), solo layers follow the track's steady master, bridge layers are skipped while riding, cue sheet shows
  "126.00 → 129.00 BPM". Verified on fixtures: lib 35/35, set_maker (ride plan renders `full_render_verified`, exact length, rendered kick lag
  ≤ 0.4 ms vs 0.6 ms on the constant control), probe unchanged with the ride off. Not listened to; rides in solo spans, ride-aware transition
  preview and in-overlap drift in the risk estimate are not built.

- **2 Key judged on the overlapping bars (ADR-072)** — analyser 0.3.0 writes per-bar `chroma` (12 values) and `tonal_share`; the host
  ranks a pair's alignment among the 12 transpositions by expected interval-class dissonance on the overlapping bars (`models::overlap_tonal`;
  a rate change is a transposition, there is no keylock) and **abstains** when either side is below 30 % tonal frames or the alignments
  barely differ. It replaces the whole-track Camelot label in the "tonal" family of transitions and layers (`Estimate.tonal`, `tonal_basis`;
  the label stays only as fallback for analyses made before 0.3). **Analyser version bumped → existing libraries re-analyse in the
  background.** Finding that motivated it: whole-track key labels on the fixtures were wrong/low-confidence (Alpha Am read "A", confidence
  0.09). Verified on fixtures: lib 37/37, analyser fixtures 5/5 (+ chroma checks), engine_tests 38/38, tonal_overlap (real analyser:
  same key 0.00, Em 0.33, relative C 0.38, Gm 0.47, tritone Ebm 1.00; intro/intro abstains), suites pass, probe re-run (changed as
  expected, no improvement claimed). Not verified: any listening; interval weights are engineering choices, not fitted; full-mix chroma
  (no stem separation), the recipe EQ is not applied to the chroma.

- **3 Lead/vocal-like activity and the overlap veto (ADR-073)** — analyser 0.4.0 writes `bars.lead_mask` (16 bits per bar): per frame it
  looks for one dominant harmonic line (f0 150–1200 Hz, ≥ 4 harmonics, dominance over any second series, audibility, ≥ 25 % of its power
  above 400 Hz so bass lines do not count), consolidated in time. **Heuristic, not a singing-voice detector; set on synthetic voices/leads
  only.** `models::lead_overlap` counts the 16ths where both tracks have a lead over an overlap; `Brief.lead_overlap_max_s` (UI "Vocals
  and leads", default 2 s, null = off) drops junction candidates in the planner and layer/bridge passages in `layering.rs`; a locked prefix is
  never vetoed; Lab proposals only warn and show the seconds. **Analyser version bumped again → libraries re-analyse in the background.**
  Verified on fixtures: lib 39/39, analyser fixtures 8/8 (voice/synth recall 1.00, chord-pad control 0, 0 slots on lead-free fixtures),
  `lead_overlap` (measured overlap 4.76 s = fixture truth; singing layer vetoed over singing tracks, allowed over an instrumental one),
  all other suites, probe unchanged except 32 expanded states at 60 min (not isolated). Findings: a melody on a kick-less tool stops the analyser
  qualifying its grid; layer material is any analysed track the brief does not exclude. Not verified: real vocals, listening.

- **4 Deck roles for four decks and short looped layers (ADR-074)** — a layer now has a `role` (percussion → deck 3, texture/vocal → deck 4, other
  extra deck as fallback; three decks: all on deck 3): percussion/texture from the analyser's passage scores, `vocal` from drum-less passages with ≥ 35 %
  lead-like sixteenths (ADR-073 masks). Tonal roles must have an assessable, fitting key (≤ 0.35) or they abstain (texture is accepted unjudged
  where nothing pitched can be assessed; percussion is not held to the key). A layer is a 16/32-bar passage played through **or a 1/2/4/8-bar loop**
  repeated over the same span: `DeckSegment.repeats` (not serialised at 1) + engine `LOOP_ARM` armed right after `PLAY`, so the loop is the
  existing DSP core (no new audio path). Loop rules: last bar must resemble the first, a loop must beat the best passage by 0.05, vocal is never
  looped, bridges stay played through. `Brief.layer_loops` (default true; Set screen "Layer loops" with 3–4 decks). Cue sheet and Set screen show role and loop.
  Verified on fixtures: lib 44/44 (+ roles→decks, loop selection with seam test, tonal gate; mutation-checked), `looped_layer` (real engine: looped
  render equals the tiled bars to 3e-8 at rate 1.0 and 3.5e-5 at 1.02/48 kHz outside ≈ 1000 frames after each wrap; fractional period 188235.294, no drift),
  `multideck` 3/3 (a 24-bar percussion loop file is layered as a 4-bar loop ×8 on deck 3 from real analyser output, set renders full_render_verified,
  layer window +0.59 dB), probe unchanged, other suites pass. Not verified: listening; real vocals/acapellas/stems (the vocal role is only
  unit-tested on synthetic masks); how repetitive a held loop sounds; bridge loops; fader/EQ movement inside a loop.

- **5 Staggered per-band handover and a rendered flat-loudness check (ADR-075)** — new recipe `Staggered` ("Staggered handover", last in
  `ALL`, offered at 16 bars only): the incoming's highs take over in bars 0–6, its mids in 0–16, its lows in the last 3 (equal-power curves
  for mids/highs via new `Curve::GainPowerIn/Out`, linear for lows, no headroom factor). `schedule::ramp` now clamps to each control's
  range (a mid cut bottoms out at −27 dB). Every preview now reports `flatness_db` / `band_flatness_db` (largest deviation of the overlap's bar
  power from a straight line in power between the 2 bars before and after; < 220 Hz, 220–1760 Hz, > 1760 Hz) with a 3 dB `flatness` *warning*
  (never an error); Lab shows it. Stored learning vectors from before the sixth recipe are upgraded on load. Verified on fixtures: lib 47/47
  (band windows/ranges at 16 and 32 bars, flatness reading, vector upgrade; mutation-checked), `flat_handover` (real engine, two pairs):
  Staggered 16 reads 0.82 / 1.17 dB — flatter than blend (2.02 / 2.77), bass exchange (1.91 / 2.29) and filter-assisted (2.94 / 3.38), **not**
  flatter than percussion first (0.45 / 0.25) or two plain linear faders (0.03 / 0.42; the fixtures sum almost coherently, so the sag of
  uncorrelated recordings is not reproduced); at 32 bars it reads 3.55 / 3.93 dB (the outgoing's mids sit at their floor for half the overlap,
  the engine's 350 Hz bell cut reaches the low band — read from the filter definition, not isolated), which is why 32 is not offered. Other
  suites pass; app smoke 50/50 (two new checks: Lab flatness row, staggered offered at 16 bars only); probe: planner never picked Staggered (expanded 114702 at 30 min, 156890 at 60 min). Not verified: listening; real tracks; other EQ
  profiles; the 6/16/3 windows and 3 dB limit are engineering choices.

- **6 Open-licence catalogue import (ADR-076)** — Library has a collapsible "Free music (open licences)" panel: search Internet Archive netlabels or ccMixter, see each
  item's audio files, Import. Only CC0 / public domain / CC BY / CC BY-SA licence addresses are accepted, re-read from the item at import time; https and the provider's own hosts only
  (redirects checked per hop); 1 request per 1.1 s; `Retry-After` honoured; generic User-Agent (no contact address in dev builds); 512 MiB cap + exact size check; off until the
  Settings → Online services switch is on (default deny). The file lands in `<data dir>/open_catalog/<provider>/<item>/` and goes through the normal import; migration 6 stores the licence
  lineage on the asset; credits appear in the cue sheet, M3U, portable project and a `.credits.txt` beside rendered WAVs (CC BY-SA adds a share-alike note; "not legal advice").
  The shared db lock is not held during downloads (`fetch` / `store` split). Verified: lib 53/53, security 4/4, loopback `open_catalog` (default-deny, 429 + Retry-After, UA, NC refusal,
  size mismatch, off-host redirect, lineage, credits everywhere; two mutations bite), **Internet Archive live** (search, item metadata, one real 8.2 MB MP3 import into a throw-away
  library), app smoke 52/52 (two new checks: refusal while offline / unknown provider, Library panel and notice). **Not verified:** ccMixter against the live service (unreachable from this
  container; adapter written from its documented query API, loopback-tested only); an online import from inside the app; analysis or listening of any downloaded file; ccMixter site terms
  (owner item); whether the credit text satisfies each licence in each publishing context. No new dependency. No Beatport / SoundCloud / Spotify / TIDAL adapter (partner agreements).

## 14 Dec 2026 — Set Maker research (R44) and planner work (ADR-068, ADR-069)
Owner asked: can the Set Maker use SoundCloud/Spotify/Beatport catalogues for ~1 h and shorter sets, how does the
algorithm connect tracks on 2/3/4 decks, research and apply.
- **Catalogues (R44 §3)**: every service streams full tracks into partner DJ apps, but only under partner contracts,
  and none permits recording/rendering/exporting a mix with streamed tracks. Registry corrected in `providers.rs`
  (`metadata_search`, `dj_streaming`, `render_export`; Deezer, Internet Archive netlabels, ccMixter added). No
  network adapter added. Recommended order: local + crate gaps (built) → open-licence import (permitted, not built)
  → Beatport partner "plan with streams, render after purchase" (needs agreement).
- **Planner**: pace target (UI default Club 112 bars), phrase-aligned fade-out endings, alternatives that differ in
  ≥ 1/3 of tracks plus diversity passes, median-level journey energy, repetition cost, 16 > 8 > 4-bar phrase fit,
  slow-down-weighted stretch, key out of the worst-family term, crate gaps (`gaps.rs`, IPC `plan_gaps`, Set screen).
- Measured on 40 synthetic tracks (R44 §2): 60-min wave set at Club pace 33 tracks/65 bars → 23 tracks/87 bars;
  transitions no longer all Percussion-first.
- Explainer page for the owner (interactive deck timeline, pipeline, scoring, providers) published as a private
  artifact; not in the repo.
- Verified here: unit 30/30; set_maker, multideck 2/2, library_analysis, live, security 4/4; release app smoke 46/46
  (tauri-driver 2.2.0, Xvfb; smoke fixtures recreated as listed in the results file). Results:
  VALIDATION/RESULTS/r44_set_maker.txt.
- Not verified: listening quality of any weight; real music; provider statements behind pages that refused automated
  reads. Pre-existing, seen in the smoke screenshot: percussion tools (e.g. "Tool - Shaker") can be chosen as main-
  sequence tracks; a role filter for the main pool is a small next step (R44 §5.2 item 4).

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
