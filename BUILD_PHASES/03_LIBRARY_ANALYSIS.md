# Phase 03 — Local library, persistence and timing analysis

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Local library, persistence and timing analysis. Dependency: 00 and 01 contracts. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
SPECIFICATIONS/DATABASE_SCHEMA.md; API_CONTRACTS.md; PROJECT_FORMAT.md; MUSIC_ANALYSIS.md; RESEARCH/R36_MUSIC_INTELLIGENCE.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Implement local folder scan, exact asset identity, decoder policies, SQLite host writer and atomic blob store, job queue and isolated analysis. Waveforms/loudness, beat/downbeat candidate and deterministic verification, correction and revisions. Protect user cues.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
MA01–05/08/09/12–18 as applicable; DB01–05; real import, worker kill/retry, grid correction, stale revision, backup. Benchmark beat model only on authorised corpus, label blocked if missing.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Local library, analysis worker, verified schema and cache behaviour.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No remote service, embeddings or provider audio.
