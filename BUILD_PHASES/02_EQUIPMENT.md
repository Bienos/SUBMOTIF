# Phase 02 — Functional mixer, monitoring and virtual deck controls

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Functional mixer, monitoring and virtual deck controls. Dependency: 01 audio transport. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
SPECIFICATIONS/EQUIPMENT_PROFILES.md; AUDIO_ENGINE.md; DSP.md; VALIDATION/DSP_TESTS.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement registry, four-band gain/EQ/faders, cue/master/booth mapping as supported, shared filters and crossfader; deck cue/loop/hot cues and supported sync primitives. Map all visible controls to real state; minimal focus UI. Add effect/saturation only if qualified.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
AE01/06/13, UX03/04, range/tap/route/independence and shared resource tests; manual control inventory; physical reference calibration if accessible.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Functional generic four-band profile, control tests, supported capability list.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No fake knobs or claim exact Xone/CDJ acoustics; defer unsupported controls.
