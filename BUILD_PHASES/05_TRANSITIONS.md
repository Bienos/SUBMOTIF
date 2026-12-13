# Phase 05 — Equipment-aware recipe generation and actual previews

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Equipment-aware recipe generation and actual previews. Dependency: 02 and 04. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
SPECIFICATIONS/TRANSITION_ENGINE.md; AUDIO_ENGINE.md; SET_MAKER.md; VALIDATION/DSP_TESTS.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement directed edge identity, 2-deck bass exchange, blend, percussion-first and qualified filter/loop/breakdown recipes; independent feasibility validation; actual shared DSP render, pre-roll and metrics; preview route and alternatives.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
SM01/03/04/10/11/12, AE09 and cue independence; test phase, clipping, stateful pre-roll, invalid filter resources, authorised audible examples.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Editable recipe library and actual rendered preview.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No learned neural mixing or impossible physical automation.
