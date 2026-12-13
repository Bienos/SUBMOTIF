# Phase 01 — Native audio core and transport

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Native audio core and transport. Dependency: 00 selected stack or documented fallback. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
SPECIFICATIONS/AUDIO_ENGINE.md; DSP.md; VALIDATION/DSP_TESTS.md; BENCHMARKS.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement native clock, decode/read-ahead, stereo deck transport, rate/resample, bounded commands, offline renderer same core, two decks. Define ownership and sample-accurate scheduling. Add deterministic fixtures and basic device output.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
AE02/04/05/06/09/10/14 where applicable; exact synthetic timing, no callback allocations/locks, same-plan preview/offline comparison; hardware evidence separately.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Working native/headless audio, tests and actual results.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No full equipment UI, AI, catalogue or keylock claims until qualified.
