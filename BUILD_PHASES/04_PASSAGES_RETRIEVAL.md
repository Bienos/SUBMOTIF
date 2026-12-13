# Phase 04 — Musical passages, structure, groove and retrieval

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Musical passages, structure, groove and retrieval. Dependency: 03 library/analysis. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
SPECIFICATIONS/MUSIC_ANALYSIS.md; GROOVE_INTELLIGENCE.md; FEATURE_DICTIONARY.csv; MUSIC_DISCOVERY.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement stereo multiresolution features, recurrence/novelty, role-specific cues, multiple passage alternatives, exact filtered retrieval. Unknown data explicit, expand lazily. Build simple baseline; avoid neural stems/embeddings unless justified.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
MA06/07/08/10/11/12; synthetic stereo/phase, role cue tests, held-out accuracy if available. Compare track vs passage retrieval; document limits.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Versioned passage/features API, local discovery and analysis report.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No invented compatibility or scientific predictions.
