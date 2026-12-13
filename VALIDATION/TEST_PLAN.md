# Requirement-to-test catalogue (proposed, all NOT RUN unless historical reference explicitly stated)
Retain AE01–AE15 in BENCHMARKS.md and MA01–MA18 in R36_ANALYSIS_BENCHMARKS.md. Add these traceable groups. Each result records build commit, profile/model versions, fixture hash, platform, expected/actual, pass/fail/blocked. Tests can be parameterised; do not generate dozens of redundant suites. Phase prompts specify focused gates.

| ID | Requirement / test | Pass condition |
|---|---|---|
| SM01 | Directed edge identity; same pair different cue/context | distinct cache keys and no wrong reuse |
| SM02 | Greedy dead-end fixture with alternate exit | planner finds known feasible path within fixture budget |
| SM03 | Exact source/time bounds and loops | independent validator rejects invalid placements |
| SM04 | Deck load/cue prep intervals, shared filter conflict | reject overlap/conflicting state |
| SM05 | Duration and anchors 30/60/90/120/240/360min synthetic | within explicit tolerance; no drift/lock movement |
| SM06 | Regenerate selected section | protected canonical hashes unchanged, boundaries valid |
| SM07 | Locked transition dependency closure | no cue/profile changes without explicit unlock |
| SM08 | Stale project acceptance | compare-and-swap rejects; head unchanged |
| SM09 | Timeout/cancel | no silent edits, explicit status, no false infeasible claim |
| SM10 | Invalid/missing audio/revoked rights | cannot qualify/render/export prohibited source |
| SM11 | Preview vs full context | R35 tolerance; stateful effects history included |
| SM12 | Clipping/nonfinite/phase tests | invalid hard gates rejected; risks visible |
| SM13 | Multi-deck aggregate vs pairwise | all active layers evaluated; capacity valid |
| SM14 | Reproducible seeded plan | same inputs/build/config produce same fixture decision |
| SM15 | Candidate diversity and preferences | alternatives distinct; neutral mode ignores learned rank |
| SM16 | Baseline listening comparison | preregistered protocol, report outcomes without invented superiority |
| UX01 | Import/correct grid and search | real asset and persisted correction, no fake scores |
| UX02 | Generate, compare, accept, undo, repair | single canonical project revision, locks preserved |
| UX03 | Booth controls and focus views | registry maps all exposed functions; state unchanged on zoom |
| UX04 | Independent cue and master | actual routing test, no preview leakage |
| UX05 | Keyboard/focus/contrast/responsive | qualified layouts and WCAG checks, no traps |
| UX06 | Error, progress, missing and stale states | actionable recovery and accurate status |
| DB01 | Crash between blob/DB commit | recover previous or complete revision, no dangling refs |
| DB02 | Disk full/worker kill/retry | previous head intact, lease resumes idempotently |
| DB03 | Backup and migration restore | verified hashes and version; no unapproved data loss |
| DB04 | Wrong recording relink | reject or explicit new version/affected plans stale |
| DB05 | Protected manual cues and stale analysis | anchors unchanged, affected dependencies invalidated |
| SEC01 | Malformed audio/archives/oversized payloads | bounded reject, no arbitrary execution/path escape |
| SEC02 | UI command permission/FFI invalid values | deny unknown scope, no crash or secrets |
| SEC03 | Provider capability default deny and expiry | blocked at discovery/cache/render/export as applicable |
| SEC04 | Credentials and logs/telemetry | no token/audio/path leakage, opt-in and delete tested |
| SEC05 | Dependency and installer/update | approved inventory, signature verify, rollback and clean install |
| PERF01 | 2h/6h audio soak and callback budgets | R40 qualified machine thresholds, zero observed xruns |
| PERF02 | Load analysis + scrolling + 2/4 decks | no live regressions; throttle active |
| PERF03 | 10k/100k library and six-hour project | documented budgets, no unbounded memory |
| PERF04 | Device disconnect/reconnect | safe mute and explicit resume; logical state retained |
| PERF05 | Render throughput and cancel | report measured real-time factor; no corrupted output |

CI: formatting/static analysis, C++ unit tests and sanitizers on supported hosts, Rust/TypeScript tests, Python worker contract tests, schema migrations, UI E2E smoke; pinned lockfiles. PR run focused affected suites; nightly longer deterministic regression/fuzz/benchmark when infrastructure available; manual hardware/listening release gates separate. No real-time latency claims from CI VM. Fuzz parsers, archive paths and FFI lengths. Golden audio fixture versions explicit, compare numerical tolerance plus audible review. Trace matrix maps SM to R37, UX to R38, DB to R39, PERF to R40, SEC to R42, AE/MA to R35/R36. Do not mark unexecuted tests passed.
