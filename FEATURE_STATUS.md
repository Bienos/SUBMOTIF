# Feature completion matrix (19 Dec 2026)
Status words: not started / in progress / implemented unverified / verified (with evidence) / blocked.
Verification is on Linux with synthetic fixtures and the null audio device unless stated; no listening or hardware evidence exists yet.

| ID | Feature | Status | Evidence | Limitations |
|---|---|---|---|---|
| F01 | Decode + exact asset identity | verified | `host/tests/library_analysis.rs` (sha256, relink, stale-hash refusal) | WAV/AIFF/FLAC/MP3 only |
| F02 | Two decks, trim/EQ/fader, master+cue, transport | verified (engine, null device) | engine_tests 19/19, `host/tests/live.rs`, E2E smoke | device routing/latency blocked |
| F03 | Shared RT/offline DSP + control registry | verified | `ae09_offline_reproducible_across_block_sizes`, `live::registry` used by UI | MIDI not mapped yet |
| F04 | Grid proposals, confidence, manual correction | verified (fixtures) | analyzer_fixtures.py 5/5, grid ops in E2E | no held-out real-music accuracy |
| F05 | Structure, cues, passages, features | implemented unverified on real music | fixtures only | groove features heuristic |
| F06 | Local retrieval/discovery | verified (slice) | `set_maker.rs` | no embeddings |
| F07 | Transition recipes + rendered preview | verified (slice) | `set_maker.rs`, E2E smoke | 5 recipes, no loop-assisted |
| F08 | Set generation, duration, anchors, alternatives | verified (slice) | planner oracle tests, E2E | constant master tempo (ADR-045) |
| F09 | Lock, regenerate, undo, immutable revisions | verified | `set_maker.rs`, E2E | — |
| F10 | Library/timeline/lab/booth shared state | implemented, smoke-verified | E2E 16/16 | no focus views; WCAG audit not run |
| F11 | Projects, backup, exports | in progress | WAV/cue sheet/M3U/backup; portable project verified (ADR-048, bit-identical re-render) | restore verified (integrity, schema guard, automatic safety copy, refusal while busy); relink UI missing |
| F12 | Contextual learning | implemented: Learn lessons plus A/B listening examples rendered from the user's library (bass exchange, phrase, filter, groove interlock, tempo/pitch) with model measurements | ADR-057, multideck.rs, E2E smoke | no learner/user test |
| F13 | Keylock, MIDI, 4 decks | in progress: keylock verified (engine + UI); hardware-style players and mixer with jog scratch/bend, hot cue pads, manual loops, tempo ranges (ADR-062, E2E verified); MIDI input/learn implemented, ports BLOCKED (no hardware); 4-deck Booth verified in E2E; licensed replica skins (38 units: players, club/battle mixers, controllers) implemented behind SUBMOTIF_LICENSED_SKINS=1, NOT LICENSED (ADR-064); real-app control sweep: every enabled control wired, main functions checked against engine state; not compared with physical units | engine_tests keylock_*, midi::tests, tests/live.rs, ADR-046/047 | AE08 listening not run; no LED feedback/jog |
| F14 | Long-form 2–6 h reliability | in progress: 2 h verified | `ae05` 6 h drift test; `tests/soak.rs` 115 min / 64 tracks (plan 9 s, render 70 s, 0 clipped, exact length, 525 MB peak RSS) | 6 h export exceeds one WAV (guarded); no 6 h soak run; synthetic tracks only |
| F15 | Profiles/preferences | in progress: explicit profile verified (avoid/favourite/technique/play length, neutral, export, reset); observations logged | profile::tests, planner favourite_breaks_a_tie_only, E2E smoke, ADR-049 | learned ranking implemented (Bradley–Terry, hold-out gated, ADR-054); no real-user evaluation yet |
| F16 | 3–4 deck layering, partners | in progress: layering over solo spans and bridge layers across changing handovers (three-deck transitions), tested offline (multideck.rs, smoke) | ADR-052, ADR-061 | bridges implemented and render-verified on fixtures; partners not started; listening not verified |
| F17 | Music models / learned recipes | in progress: computational models (masking, groove, tension, anticipation, novelty, development) implemented in estimates and planner | ADR-051, models::tests | weights uncalibrated on real music; no learned recipes yet |
| F18 | Source separation (research only) | implemented, research build only: `experimental/separation` stems + manifest, reconstruction invariant | ADR-056, ADR-060, a7_separation.txt, a7b_stems.txt (fixture: −299.8 dB; stems import, analyse and layer in research builds; hidden in release) | quality on real music not verified; research builds only; commercial model needs counsel review |
| F19 | Getting music: starter pack + free CC catalogue | verified (software): `starter::tests`, `tests/starter_pack.rs` (8/8 tempos exact, grids qualified, set planned), `catalog::tests`; real app `e2e/getmusic.py` 9/9 incl. live Internet Archive download with licence note | ADR-068, VALIDATION/RESULTS/adr068_getmusic_e2e.txt | starter pack musical quality not listener-rated; archive.org availability over time; streaming services link-only |
| F20 | One-click Quick set, Play in Booth, Booth browser + "mixes next", redesigned shell | implemented, E2E-verified (getmusic 9/9, smoke 47/47) | ADR-068, screens in VALIDATION/RESULTS/screens/adr068 | no usability study |
