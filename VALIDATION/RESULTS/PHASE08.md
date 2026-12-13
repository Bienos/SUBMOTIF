# Phase 08 results (in progress) — 13 Dec 2026
Environment: Linux x86_64 VM (Intel Xeon 2.10 GHz, 4 vCPU), no audio hardware, no Mac.

## Set gain staging (ADR-045 §8)
`cd host && cargo test --release` → lib 5/5 (incl. `auto_trim_targets_loudness_under_peak_ceiling`),
library_analysis 1/1, live 1/1, set_maker 1/1. Fixture set render peak −0.03 → −1.44 dBFS, 0 clipped.

## Keylock (ADR-046)
`cmake --build engine/build && engine/build/engine_tests` → **23 passed, 0 failed** (`phase08_engine_tests.txt`):
| Test | Result |
|---|---|
| keylock_preserves_pitch_and_clock | 440 Hz at +10 % → 439.999 Hz; deck clock exact |
| keylock_bass_pitch_exact | 55 Hz, 44.1 kHz source on 48 kHz engine, rate 0.92/1.08: < 0.5 cents |
| keylock_latency_compensated | 13 bursts, worst onset offset vs varispeed 0.48 ms (cue start, steady, after seek) |
| keylock_offline_reproducible | same schedule bit identical; block 64 −300 dBFS, block 441 −129.7 dBFS RMS |
| rt_no_allocation_in_process | 0 allocations with keylock on both decks + rate changes, jumps, loops, cue |

Probe (not a committed test): transposition-mode prototype gave +13 to +20 cents at 110 Hz → rejected.
Time-stretch mode probe: all of 55/110/440/1000 Hz at rates 0.94–1.10 within ±0.02 cents.

CPU (`bench.cpp`, 4 decks, 256-frame blocks, 60 s): keylock off 1.7 % of one core; keylock on 10.6 %,
p99 0.88 ms, p99.9 1.08 ms, worst steady block 1.35 ms (deadline 5.33 ms); priming block 9.3 ms for 4 decks.

Host/UI: `host/tests/live.rs` toggles keylock on a playing deck (150 ms compensated look-ahead reported);
E2E smoke 17/17 incl. "key lock engages on a playing deck" (`phase07_e2e_smoke.txt`).

## MIDI (ADR-047)
`cd host && cargo test --release` → lib 10/10 incl. `midi::tests::*` (parser rejects SysEx/pitch bend/
malformed/truncated; centred CC scaling EQ 64 → 0 dB, 0 → kill; log cutoff; stepped selectors; learn
replaces conflicts; buttons/momentary cue/relative encoders; JSON round trip). `tests/live.rs`: MIDI CC and
Note bindings drive fader, play/pause toggle and key lock on the live null-device engine.
E2E smoke 20/20: MIDI status reported honestly ("MIDI unavailable: MIDI support could not be initialized"
— no ALSA sequencer in the VM), learn arms/cancels from Settings, Booth knobs show host values after
navigating away and back. Defect found and fixed: `midi_status` self-deadlocked the main thread (two
mutex guards alive in one struct expression).

## 4-deck Booth and portable projects
E2E smoke **24/24** (`phase07_e2e_smoke.txt`): 4-deck layout, deck 3 loads and plays through the same
registry/transport; portable project export → re-import as a new project; malformed file refused;
toasts expire (check added after a mistaken timer-throttling hypothesis — WebView reports `visible`).
UX fixes: toasts no longer block clicks (click-through, click to dismiss), compact "Load to deck 1–4".
`host/tests/set_maker.rs` portable round trip: missing tracks → nothing imported; second library →
locks kept and re-hashed (2, reported); imported project's full render sha256 equals the original.

## Backup and restore (DB03 slice)
`host/tests/library_analysis.rs`: backup embeds a manifest and passes `PRAGMA integrity_check`; restore
returns state to the backup and writes a unique safety copy; restoring the safety copy undoes the
restore; refused: non-SQLite file, newer schema (`unsupported`), the live file — refusals change nothing;
missing waveform blobs are counted and degrade to "no waveform" (track still usable).
E2E smoke **26/26**: restore refused while a deck plays; restore through the app returns the crate list
to the backup and keeps the safety copy.

## Long-set soak (F14) — `cargo test --release --test soak -- --ignored --nocapture` (`phase08_soak.txt`)
64 synthetic tracks (124–130 BPM, circle-of-fifths keys, 4 layouts), 207 min of audio:
generate 33 s; analyse 28.5 s (4 workers); plan 115.2 min / 64 tracks in 9.0 s (293 726 states);
render 115.2 min in 69.9 s (98.8× realtime), peak −0.85 dBFS, 0 clipped, 0 non-finite, exact frame
count, `full_render_verified`; quietest 0.5 s window −33.0 dB; peak RSS 525 MB (whole process).
The first run **failed honestly**: 2 clipped samples (+0.19 dBFS) in a 32-bar bass swap → overlap
headroom (ADR-045 §9). Probe (`SUBMOTIF_SOAK_PROBE=1`): plans found for 10/20/30/45/60/90/120 min.
Limits: the 2 h set uses all 64 tracks (≈1.8 min each) because the planner favours short plays;
a 6 h soak was not run; synthetic material only.

## Taste profile (F15 slice, ADR-049)
`cargo test --release --lib` 13/13: `profile::tests` (anchors never excluded, avoided techniques removed,
all-avoided falls back with a note, neutral applies nothing, play length → min bars, CAS versioning,
avoid beats favourite, observations validated, export, reset) and `planner::tests::favourite_breaks_a_tie_only`.
E2E smoke **28/28**: avoid a track in the Library inspector and a technique in Settings → generated
options use neither and the plan reports profile v2; reset deletes profile and recorded choices.

NOT RUN / BLOCKED: AE08 keylock listening comparison, real-device callback timing (PERF01–05), MIDI ports/latency (no hardware),
2 h/6 h soak.
