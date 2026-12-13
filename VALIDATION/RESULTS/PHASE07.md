# Phase 07 results — integrated desktop UX (13 Dec 2026)

Environment: Linux x86_64 cloud VM, Xvfb 1600×1000, webkit2gtk 4.1, no audio hardware
(miniaudio null backend → engine runs on a silent clock; positions/meters are real, nothing is audible).
No macOS. Fixtures: synthetic `engine/build/sm_fixture` tracks (not music; no listening value).

## Build
| Command | Result |
|---|---|
| `cd apps/desktop && npx tsc --noEmit` | PASS (no errors) |
| `npm run build` (Vite) | PASS, single JS bundle ≈ 287 KB |
| `cd src-tauri && CARGO_PROFILE_RELEASE_LTO=false CARGO_PROFILE_RELEASE_CODEGEN_UNITS=16 cargo build --release --features tauri/custom-protocol` | PASS, no warnings; `submotif-desktop` ≈ 9.6 MB |
| `cd host && cargo test --release --test live` | PASS 1/1 (registry validation, load, play, position advances, load refused while playing, sync refused without grid, preview plays) |

## End-to-end smoke of the real application (`apps/desktop/e2e/smoke.py`)
Driven through `tauri-driver 2.2.0` + `WebKitWebDriver` (test tooling only, not shipped):
```bash
XDG_DATA_HOME=<empty dir> xvfb-run -a -s "-screen 0 1600x1000x24" bash run.sh   # starts tauri-driver on :4444, then
python3 -I apps/desktop/e2e/smoke.py apps/desktop/src-tauri/target/release/submotif-desktop <fixture-dir> <out-dir>
```
Output (verbatim in `phase07_e2e_smoke.txt`): **16 passed, 0 failed**, wall time 24.6 s.
Covered: empty state → import 6 files → background analysis (6.2 s) → library table → inspector marker +
grid shift creates `user_verified` revision → Transition lab propose → render → audition plays →
create project → generate 10 ± 2 min set → accept (new revision, 4 tracks, 504 s) → lock 2 → regenerate
after locks keeps locked opening → undo → full WAV render `full_render_verified` (peak −0.03 dBFS) →
cue sheet export → Booth load/play (position advanced 1.51 s in 1.5 s) → no uncaught UI errors.
Native file/save dialogs cannot be automated: the smoke passes paths to the same IPC commands
(`import_folder`, `render_set`, `export_text`) that validate absolute path, extension and parent dir.

Defects found by the smoke and fixed in this phase:
1. Library/inspector page scrolled as a whole, hiding the track list behind a long inspector, and the
   cue table overflowed sideways → each `.split` pane now scrolls independently; inspector tables are
   fixed-layout with ellipsis.
2. "Regenerate after locks" was hidden inside the collapsed brief after accepting a set → moved next
   to the lock controls.
3. Empty Booth deck claimed "analysis pending" → "No track loaded".
4. Master-audition checkbox detached from its label → inline label.

## Acceptance IDs
| ID | Status | Evidence / limitation |
|---|---|---|
| UX01 import/correct grid/search | PASS (synthetic fixtures) | smoke steps 3–7; persisted grid revision |
| UX02 generate/compare/accept/undo/repair | PASS (slice) | smoke 9–12; single project revision chain, locks preserved. Side-by-side A/B of two candidates is list-based (no dual timeline) |
| UX03 booth controls/focus views | PARTIAL | every Booth control is bound to the host control registry (`live::registry`); keyboard Q/P/Esc. No focus/zoom views yet |
| UX04 independent cue and master | PASS engine-level, device BLOCKED | `engine_tests routing_cue_independent_of_master_and_record`; preview defaults to cue bus; real 4-ch device routing BLOCKED (no hardware) |
| UX05 keyboard/focus/contrast/responsive | NOT RUN (formal) | knobs/faders are ARIA sliders with keys; tokens chosen for contrast but no WCAG audit run; single breakpoint at 1200 px |
| UX06 error/progress/missing/stale | PARTIAL | analysis/render progress events, actionable error texts, stale-revision CAS refusal surfaced; missing-file relink UI not built |
| DB03 backup/restore | PARTIAL | online SQLite backup command works (UI); restore path not built/tested |
| SEC03 provider default deny | N/A | no providers exist; none can be enabled |
| User task pilot / listening | BLOCKED | no participants, no audio hardware |
