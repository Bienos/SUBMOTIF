# Phase 09 — Commercial, security and release qualification

Use this file as the implementation prompt in Claude Code. Development principles in CLAUDE.md take precedence. Read root CLAUDE.md, STATUS.md, MASTER_SPEC.md and DEFINITION_OF_DONE.md first. Do not treat this research kit as already implemented.

## Objective and dependencies
Commercial, security and release qualification. Dependency: 07 MVP and any advertised 08 capabilities. Inspect existing repository and actual prior results; if dependency incomplete, finish the necessary slice or report blocked rather than inventing completion.

## Required documents
COMMERCIAL/LICENSING.md; SECURITY.md; PRIVACY.md; PARTNERSHIPS.md; VALIDATION/RELEASE_CRITERIA.md. Paths without a directory are in SPECIFICATIONS/ or VALIDATION/ as appropriate; use root documents where named. Check corresponding ADR and latest STATUS.

## Exact scope and architecture requirements
Review pinned SBOM and licences, enforce rights, file/IPC security, data deletion and backup. Clear brand and equipment representations, package signed/notarized Mac, clean machine install. Document price hypothesis and supported hardware.
Use one canonical application, shared DSP and immutable revision contracts. Prefer smallest functional vertical slice. Keep background operations outside audio callback. No new dependency without reason and licence review.

## Acceptance and tests
SEC01–05, relevant release gates, actual installer and update tests, no critical open issues. External legal/hardware gates blocked explicitly.
Run focused relevant tests and integration smoke; capture exact commands, outputs and environment. Mark hardware/licensing/listening tests NOT RUN if unavailable and keep implementing (record the feature as implemented, not fully verified). Do not fabricate results. Fix critical failures before advancing dependent work.

## Deliverables
Release candidate if all relevant gates pass; otherwise qualified local beta.
Update STATUS.md, ROADMAP.md, relevant ADR/spec if necessary, feature/test matrix and session handover. Record changed files, actual results and next phase. Commit coherent work if authorised; do not overwrite unrelated user work.

## Exclusions
No public release or paid partnership without user approval and rights.
