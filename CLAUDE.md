# SUBMOTIF — repository instructions for Claude Code
Build one production-oriented, local-first intelligent DJ application. The research kit is **engineering guidance**, not a set of barriers: use it to make good technical decisions, not as a reason to stop. `REFERENCE/Studio01.zip` is a read-only legacy reference, not production architecture. Start with `STATUS.md`, `ROADMAP.md`, `MASTER_SPEC.md`, `ARCHITECTURE.md` and the referenced specifications; do not load all research into every task. Follow the latest ADRs. Brand provisional; no manufacturer affiliation claims.

## Development principles (owner instruction, 13 Dec 2026 — overrides earlier, stricter wording)
- Implement all feasible functionality sequentially in the most efficient dependency order. Phase 10 is not limited to one extension.
- Distinguish **implementation requirements** (what must be true for the software to be correct) from **commercial release requirements** (legal, signing, hardware qualification, listening studies). Release requirements never block implementation.
- Incomplete external verification is not a reason to stop developing a feature. Implement it, test what can be tested here, and label it clearly as *implemented, not fully verified* in STATUS / FEATURE_STATUS.
- Make reasonable technical decisions independently and record significant ones as ADRs. Stop for the owner only for a genuine external dependency, financial commitment, legal permission or irreversible decision.
- Avoid excessive testing, unnecessary qualification stages, bureaucracy and overengineering. One focused test per behaviour that matters, plus the end-to-end smoke.
- Never invent test results or benchmark numbers. Unavailable platform/device/API/dependency → do the feasible software work and document exactly what remains unverified.
- One canonical repo/application. No competing builds, fake controls, redundant audio engines or invented datasets.

## Non-negotiable engineering constraints (essential audio reliability, security, correctness)
- Native C++ audio callback: no allocation/free, locks, I/O, network, DB, JSON, logging, UI or model inference; bounded prepared events. Native sample clock authoritative. Same DSP core for live, preview and offline. UI/MIDI/automation share one control registry. Independent master/cue; no fake routing.
- Preserve source asset identity, grid/analysis revisions, immutable project snapshots and base-revision CAS. Changes to locks are never silent. Planner proposes, validates independently, renders audio for audition, applies only on acceptance. Low confidence abstains rather than inventing compatibility.
- Local-first modular monolith; no compulsory cloud, account, AI or streaming. Validate untrusted input and IPC; no shell from UI; secrets in the OS keychain, never in logs or the repo.

## Music models
Psychoacoustics, auditory masking, frequency compatibility, groove, anticipation, tension/release, recurrence, familiarity, novelty and long-form development are **computational musical models** — implement them. They are not medical or physiological predictions; human studies are not prerequisites. Describe them as heuristics/models; make no unsupported scientific claims.

## Integrations and dependencies
- Implement every currently permitted catalogue, metadata, discovery, library and playback capability. Assess each provider *per capability*, not per provider. Where a commercial agreement is required, build the integration architecture (capability-gated, default off) and list the specific outstanding permission. Never circumvent provider terms (no unauthorised download, caching, AI processing or export).
- New dependencies: pick a pinned, maintained, licence-compatible option and record it in an ADR + the SBOM (`tools/sbom.py`). GPL/noncommercial components may be used only in clearly separated **research/experimental** features that are excluded from commercial release builds (feature flag), never linked into the release binary.
- Source separation and other model-based features: research builds may use appropriately licensed models with authorised audio; keep them out of release builds where their licence requires it; track commercially suitable alternatives.

## Working method
Inspect code and contracts, pick the next dependency, implement a vertical slice, run the smallest relevant tests plus the affected smoke, fix failures, record actual commands/outputs, commit coherent work and push. ADR numbers are global across branches: take the next free number from `DECISIONS/ADR_REGISTRY.md` and add your row there in the same commit. Database migration numbers are global too: take the next free number from `DECISIONS/MIGRATION_REGISTRY.md` and add its row with the SQL fingerprint in the same commit (a test enforces it); never edit an applied migration. Maintain STATUS.md, ROADMAP.md, FEATURE_STATUS.md, ADRs, known issues, test results and SESSION_HANDOVER.md. Never force push or reset unrelated work. End each session with an honest handover of verified vs implemented-unverified state.

## Hardgroove production and selection (ADR-116)
When working on Hardgroove, use the reference in DECISIONS/ADR-116.md. Keep the low pulse clear, let percussion answer in the gaps, vary accents and introduce small changes over 8 or 16 bars. For new synthetic examples compare straight timing with selective swing on hats and percussion. Audition around 52–62% and try a 5–15 ms delay on ghost hats. Those are starting points, not cumulative requirements. Keep a straight alternative and preserve manual edits. Use measurements to rank imported tracks without moving their individual hits. Keep the browser example and the desktop learning exercise comparable.
