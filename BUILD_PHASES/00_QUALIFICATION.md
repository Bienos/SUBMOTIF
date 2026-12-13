# Phase 00 — Qualification and clean repository foundation

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Qualification and clean repository foundation. Dependency: None; user authorises production start. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
MASTER_SPEC.md; ARCHITECTURE.md; RESEARCH/R35_AUDIO_ENGINE.md; RESEARCH/R36_MUSIC_INTELLIGENCE.md; COMMERCIAL/LICENSING.md; VALIDATION/BENCHMARKS.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Inspect legacy archive read-only and existing repo. Verify host OS/toolchain, Git status, clean canonical folder. Create minimal build scaffold for portable C++20 audio core and chosen desktop bridge. Qualify miniaudio device enumeration, output map and callback; Signalsmith candidate on synthetic/reference authorised fixture; SQLite patched linked version and worker packaging. Record exact dependency version/licence, build commands and actual evidence. Choose candidate or fallback via ADR. Do not copy legacy engine.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
Compile and run headless fixture, test stereo output routing where hardware available, inspect dependencies, report missing device/measurements as BLOCKED. No claim measured latency.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Architecture qualification report, pinned manifests, minimal scaffold, updated ADR/STATUS.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No full product, no UI polish, no commercial integrations.
