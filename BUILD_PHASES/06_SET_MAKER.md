# Phase 06 — Constrained complete arrangements, sections and repairs

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Constrained complete arrangements, sections and repairs. Dependency: 05 transitions and 03 project state. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
RESEARCH/R37_SET_MAKER.md; SPECIFICATIONS/SET_MAKER.md; JOURNEY_ENGINE.md; PROJECT_FORMAT.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement typed brief, exact retrieval and bounded diversified beam, anchor reachability, duration/locks, feasible alternatives, targeted render and repair, section regeneration. Separate estimated vs verified. Add small oracle test; optional solver only if necessary. Accept via CAS.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
SM01–15 incl greedy dead end, locks hashes, exact duration/anchors, timeout, stale, missing rights, actual render. Compare baseline and document measured latency. SM16 human test if available.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
End-to-end actual 30–120min local Set Maker, inspectable plans and alternatives.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No full 6h or four-deck performance claim before phase 08; no universal emotion score.
