# Phase 10 — Optional expansion after qualified core

Use this file as the implementation prompt in Claude Code after the user authorises development. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Optional expansion after qualified core. Dependency: 09 or explicit scoped exception. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
RESEARCH/R37_SET_MAKER.md; R42_COMMERCIAL_READINESS.md; R41_VALIDATION.md; OPEN_QUESTIONS.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement **all feasible extensions sequentially** in dependency order (owner instruction, 13 Dec 2026):
1. Three- and four-deck composition. 2. Intelligent musical layering. 3. Music discovery and catalogue
integration (every permitted capability; prepare gated architecture and list outstanding permissions for the
rest). 4. Learned musical preferences. 5. Model-informed Set Maker (psychoacoustics, masking, frequency
compatibility, groove, anticipation, tension/release, recurrence, familiarity, novelty, long-form
development — computational models, no physiological claims). 6. Source separation (research build with
appropriately licensed models; excluded from release builds where required; track commercial alternatives).
7. Additional generic professional mixer profiles. 8. Improved DJ education. 9. Improved design and UX.
10. Cross-platform support where practical.
Use one canonical application, shared DSP and immutable revision contracts. Keep background work outside the
audio callback. New dependencies: pinned, licence recorded (ADR + SBOM).

## Acceptance and tests
Focused tests per extension, comparison against the existing baseline where measurable, no core regression (engine tests, host tests, app smoke). Device/listening/provider evidence that is unavailable here is recorded as outstanding, not as a reason to stop.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN or BLOCKED if unavailable. Do not fabricate pass. Fix critical failures before advancing dependent work.

## Deliverables
Each extension implemented with an ADR where a significant decision was made, its verification level recorded.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No competing app, no circumvention of provider terms, no physiological or scientific superiority claims.
