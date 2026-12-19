# Session handover — 19 Dec 2026
Branch `claude/laughing-keller-lmwzkm` (fast-forwarded to `claude/laughing-bell-nwewoy` 271fd18, then ADR-068, now ADR-098).
Environment: Linux x86_64 container, no audio/MIDI hardware, no microphone, no Google key.

## 19 Dec 2026 — Talk and generated takes (ADR-098)
- Owner asked for Google voice control and "songs by talking"; plan approved: own key in the OS keychain, one HTTPS
  request per push-to-talk (not Gemini Live), keyring dependency.
- Built: `host/src/talk.rs` (EN/PL local grammar, strict tool-call validator, screen pin), `voice.rs` (16 kHz WAV),
  `google.rs` (Interactions API adapter, failure classes), `music.rs` (quote → approval → one job → validated WAV →
  Save to crate; migration 7), `secrets.rs` (keyring), `engine/src/capture.cpp` (separate input device),
  MIDI `Target::Talk`; UI: Talk panel + draft card + take inbox on the Set screen, Google panel in Settings.
- Verified: engine 39/39, host lib 60 (+1 ignored keychain test, passes with GNOME Keyring), integration suites,
  E2E smoke 52/52 incl. 6 Talk/Google checks. Details: `VALIDATION/RESULTS/ADR068_TALK.md`.
- Not verified: anything against Google or a real microphone/controller.

## 19 Dec 2026 (later) — takes in use (ADR-100)
- Usable span in a saved take (+ saved loop), a take as a layer over a chosen track (compare → Keep → Undo, Talk
  "put the take under this track"), editable takes ("Keep editable": Google stores 55 days) with priced edits as new
  versions (Talk "at 0:32 replace the ride …"). Migration 8.
- Fixed three real defects in the shared offline renderer / layering (see ADR-100): command-queue overflow and an
  empty-deck pause on windows deep into long sets (also hit Keep-the-landing on late transitions), and lock hashes
  broken by re-sorting automation.
- Verified: host lib 64, all integration suites incl. new `takes.rs`, E2E smoke 55/55. Not verified: Google edits.

## 19 Dec 2026 (latest) — Talk follow-ups (ADR-101)
- Reuse before buying (similar takes on the draft), local darker/brighter with measured change and Keep/Undo,
  "bring it back near the end", "Show me what that means" → Return lesson, EN/PL evaluation corpus + live runner.
- Verified: host lib 66, talk_eval 33/33 local and 0 unasked paid actions, takes.rs tone −5.7 dB, smoke 58/58.

## 19 Dec 2026 (evening) — groove sketch (ADR-111)
- Merged laughing-bell 91b5d7c4 and the ADR registry. Migrations now follow DECISIONS/MIGRATION_REGISTRY.md
  (canonical 1–10 of the integration line dreamy-tesla, groove takes = 11; next free 12).
- Groove sketch on the Set screen; listening fixes (stale results, lead-in, exposure on answer, preference before
  answer); billing reserve-at-confirm + daily limit. Verified: host lib 86, all suites, node 3/3, smoke 60/60.

## 19 Dec 2026 (late) — migration registry (ADR-111)
- DECISIONS/MIGRATION_REGISTRY.md: one migration number per step across branches, with SQL fingerprints and the
  older numberings of every branch (survey of 22 branches). This branch adopted the canonical 1–10 byte-for-byte
  (catch-up 8/10 and the music_jobs column check included) and moved groove takes to 11. Tests: every migration
  matches the registry; the 19 Dec test .dmg's library upgrades with its takes intact. CLAUDE.md carries the rule.

## Next exact actions (Talk)
1. Owner: in Settings → Talk and generated music, paste a paid-tier Gemini key, switch on spoken requests; try
   "bass out one bar earlier" by holding Talk. Or from a terminal:
   `GEMINI_API_KEY=… cargo test --release --test google_live -- --ignored --nocapture understand`
   and the whole corpus: `GEMINI_API_KEY=… cargo test --release --test talk_eval -- --ignored --nocapture`
2. Owner, paid (US$0.10): switch on new music and generate one take, or run the `lyria` live test with
   `SUBMOTIF_ALLOW_PAID=1`. Report whether the take parses, its tempo and how many usable bars the grid finds.
3. Owner, paid: tick "Keep editable" on one take and price an edit from the inbox; report whether the edited version
   keeps tempo and length. Then: Gemini Live conversation, MRT3 play-along on a supported Mac.

## Earlier: session handover — 15 Dec 2026 (merged from `claude/peaceful-ritchie-o9o40b`: beta installers, landing page, ADR-077…086)
Branch `claude/serene-wright-27agbu`. Environment: Linux x86_64 container, no audio/MIDI hardware, no Mac,
no Windows host (Wine broken here).

## 19 Dec 2026 — landing techno sketch: sound rebuilt (ADR-085)
- Branch `claude/hopeful-gates-zsjjf3`, fast-forwarded onto `claude/pensive-cray-raea1d` (the latest landing work, ADR-084) before this change.
- `site/jam.js` voices, mix and arrangement rewritten part by part after techno production tutorials; new Perc lane (EN/PL markup, CSS); Drop builds 4 bars.
  Bugs fixed: zero-length dub delay (comb ring on every stab), light-pad low-pass muffling the drums, kick tail that never decayed, swing at half strength.
- New `tools/jam_render.js`: renders each vibe and the Drop offline via `?jamdebug` and prints levels/bands; results in `VALIDATION/RESULTS/jam_sound.md`.
- Verified: offline renders (no clipping, mono low end, balanced bands, spectrograms as intended); live run EN 1440 px and PL 390 px without errors or overflow.
- Not verified: listening on real speakers/headphones, Safari/Firefox, phones (CPU). The owner was sent MP3 renders to judge by ear.
- Owner: "still something is a bit off, do further research". Research `RESEARCH/R44_TECHNO_SOUND_REFERENCES.md` (reference tracks and Attack Magazine /
  Beatportal / MusicRadar recipes per style) led to ADR-086: seven styles with their own kits, straight timing except Detroit, 6-bit hats,
  bit-crushed clap/perc where recipes use it, 909 knock in the kick, synth lane voice per style, tape-wobble echo, per-style loudness trim.
  New MP3s were sent. Next step depends on the owner's ears: which style still sounds off, and how.
- Owner: Warehouse had "so much weird background". Measured: the rumble reverb filled every gap (quietest frames 9 dB under the hits). Fixed by a
  shorter rumble reverb that rolls (silent on the kick, swells to the off-beat, falls away before the next kick) and less rumble in Warehouse and
  Hard (ADR-086 addendum). A before/after MP3 pair was sent.

## 16 Dec 2026 — branch consolidation (landing page)
- Seven `claude/*` branches existed with no `main`; the default branch is `claude/serene-wright-27agbu` (ADR-067 head). The two landing-page branches
  (`tender-bardeen-69s3mg`, `serene-goldberg-hn8xqf`) built the Windows installer twice. This branch = `tender-bardeen` (fast-forward; it has the Polish page,
  handover explorer and journeys) + two workflow additions from `serene-goldberg` (`only` runner input, Windows installer content check; see ADR-080).
- Landing-page ADRs renumbered 068-071 -> **077-080** because Beat FX (`beat-fx-types-32-plus-0pbw02`, ADR-068) and Set Maker (`adoring-ritchie-g91c1g`,
  ADR-068..076) use the same numbers for other decisions. Still to resolve when those merge: 068 is claimed by both of them, and `optimistic-pascal-eyrkqt`
  adds ADR-065/066 that already exist here with other content.
- Checked: `tools/landing_graphics.py --check` passes (en, pl). `tools/make_download_manifest.py --check` fails only because the three installers are not
  committed (gitignored, ADR-077). The Windows CI artifact of run 49572055234 was downloaded and its SHA-256 matches CI's. The merged workflow file itself
  has not been run. Not deployed anywhere: a static host needs the installers hosted somewhere (e.g. a GitHub release; change the `downloads/` prefix in
  `tools/make_download_manifest.py`) or the download buttons 404.

## 15 Dec 2026 — landing page and downloadable beta
- `site/` (index.html, style.css, page.js, assets, downloads.json): honest landing page for the Linux and macOS (Apple silicon) betas. Hero schematic is generated
  (`tools/landing_transition_svg.py`); screenshots come from the installed package (`apps/desktop/e2e/landing_shots.py`, generated test tracks);
  the download card is generated from the real `.deb` by `tools/make_download_manifest.py` (`--check` detects drift). ADR-077, `site/README.md`.
- The `.deb` did not exist anywhere (never committed, no release/CI artifact), so it was rebuilt: default build, 6.62 MiB (was 4.33), tested as installed
  (smoke 47/47), removed cleanly. Licensed skins/research stems confirmed absent. Installer is gitignored: decide between committing it, a GitHub release,
  or another host, then deploy `site/`.
- macOS (owner: "we also need this for macOS", ADR-078): this container cannot build a Mac app, so `.github/workflows/cross-platform.yml` gained `tests` and `bundle`
  inputs. Dispatch it on a branch with `bundle=true tests=false`: macOS builds `SUBMOTIF_<ver>_aarch64.dmg`, Linux a `.deb`, each uploaded as artifact
  `submotif-beta-<OS>` (14 days) with SHA256SUMS. Run 49568694957 succeeded on all three systems; the `.dmg` was downloaded, its checksum matched CI, and it was
  inspected (UDIF, arm64 Mach-O, plist, no licensed strings). To refresh the page: download both artifacts and run
  `python3 -I tools/make_download_manifest.py <deb> <dmg> --built YYYY-MM-DD`, then `--check` (`site/README.md`).
- Unsigned and un-notarised: signing is wired but needs an Apple Developer ID and the six `APPLE_*` secrets (owner, financial). The Mac build was never run on a Mac.
- Not verified: the app on any Mac, Gatekeeper wording, Intel Macs, Firefox/Safari, screen reader/WCAG audit, public hosting, clean-machine install. Release gates in
  RELEASE_READINESS (name, icons, counsel, signing) still apply before any public launch; the page says so.
- Housekeeping found: PHASE09 cites a non-existent `scripts/stage-sidecar.sh` (build.rs does the staging); smoke fixtures had no committed generator
  (parameters recorded in `VALIDATION/RESULTS/landing_page.md`).

## 15 Dec 2026 — Windows installer and Polish page (ADR-080)
- Owner: "add macos and windows build" and "add PL / Eng switch language". `cross-platform` with `bundle=true` now also builds `SUBMOTIF_<ver>_x64-setup.exe` (NSIS) on
  `windows-2022` and uploads `submotif-beta-Windows`. Run 49577806511 succeeded on all three systems. The `.exe` was downloaded, its sha256 matched CI, and it was inspected
  (NSIS, x86-64 app and analyser, no licensed-skin or stem strings). `tools/make_download_manifest.py` takes `<deb> <dmg> <exe>` and renders both language pages.
- `site/pl/index.html` is the full Polish page; `index.html` and `pl/` are joined by a header switch (plain links, `hreflang`). `graphics.js` / `page.js` choose words from
  `<html lang>`. `python3 -I tools/landing_graphics.py --check` also checks that the two pages have the same structure. Edit both pages when changing copy (`site/README.md`).
- Downloads section is now three columns (Linux, macOS, Windows) with aligned buttons, hash in two lines, commands that wrap.
- Unsigned, never run on Windows. The installer downloads WebView2 when missing (Tauri default). SmartScreen will warn. A code-signing certificate is an owner decision (cost).
- Polish was written by Claude, not read by a native speaker. The app UI remains English only; the Polish page says so and keeps the app's own names for screens.
- Verified in Chromium only (EN and PL: 37 interaction checks each, no overflow 320–1440 px, downloads match their hashes, no external requests, switch keeps the section).
  See `VALIDATION/RESULTS/landing_page.md`. Not deployed; installers gitignored.

## 15 Dec 2026 — landing page redesign
- `site/` now explains the product with graphics: a six-tab handover explorer (curves computed from `host/src/transitions.rs` by `tools/landing_graphics.py`, which also parses names, overlaps and the five
  journey corridors from `planner.rs` / `SetScreen.tsx`; `--check` fails on drift), three "what it listens for" demos, a journeys-and-locks demo, trust diagrams, FAQ, lightbox. ADR-079, `site/README.md`.
- All demo data is invented and labelled; the rules (key relation, 10 ms timing saturation, band collision) copy the app's. No audio demo on purpose; offer one only with an owner listening check.
- Verified in Chromium only; see `VALIDATION/RESULTS/landing_page.md`. Not deployed; installers still gitignored.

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
Implemented (see FEATURE_STATUS F19–F25, ADR-097, was ADR-070 on that branch): Keep the landing (all four editable techniques, level-matched mode, repeat guard), transfer step + unheard-pair repeat, five controlled lessons, upper-accent repeat descriptor, chapters + planner re-rank, bounded repair, drum marks + "Why this moment?", personalisation hold-out fixes, validation tooling, gated generation architecture.
Verified: `cargo test --lib` 51 passed; `set_maker` end-to-end passed (~104 s; needs `engine/build` fixtures built with cmake); `tsc` and `npm run build` pass; Tauri `cargo check` passes.
Not verified: nothing was run in the live app, no listening, no human study, no real provider. Since built: chapter editor, repair panel with steering, marks panel, learning versioning/shadow/events. Not built: real generation provider.
No PR was opened.
