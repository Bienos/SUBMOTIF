# Phase 08 — Performance qualification, keylock, MIDI, longer sets and preferences

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Performance qualification, keylock, MIDI, longer sets and preferences. Dependency: 07 MVP. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
RESEARCH/R40_PERFORMANCE.md; SPECIFICATIONS/AUDIO_ENGINE.md; EQUIPMENT_PROFILES.md; PERSONALISATION.md; VALIDATION/TEST_PLAN.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Qualify time stretch, jog/slip, MIDI and four decks sequentially; 2–6h projects and bounded caches, device recovery. Add explicit artistic profiles and pairwise ranking, revision observations and neutral/reset. Measure actual hardware. Enable advanced capability only after gates.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
PERF01–05, AE07/08/12, SM13/15/16; wired loopback, 2h/6h soak, keylock listening, memory and large library. Report unsupported device/config.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Qualified capability matrix and measured performance; no untested promises.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No broad hardware support or scientific superiority without evidence.
