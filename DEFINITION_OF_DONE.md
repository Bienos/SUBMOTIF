# Definition of done
Two separate bars. A feature can be *done for implementation* long before it is *ready for commercial release*.

## Implementation done (required for every feature)
- Lives in the one canonical application; real behaviour, no mocks or decorative controls.
- Essential constraints hold: audio callback rules, shared DSP core, immutable revisions/CAS, lock protection, input/IPC validation.
- Focused deterministic tests for the behaviour that matters were run, and the commands/results are recorded; the end-to-end smoke still passes. No new critical bugs.
- New dependencies pinned, licence recorded (ADR + SBOM); research-only dependencies are kept out of release builds.
- STATUS / FEATURE_STATUS state the honest level: **verified** (tested here), **implemented, not fully verified** (works in tests available here; device/listening/provider/platform checks outstanding), or **blocked** (cannot be built without an external dependency — name it).
- Musical/perceptual models are described as computational heuristics; no unsupported scientific or 1:1 hardware claims.

## Commercial release ready (VALIDATION/RELEASE_CRITERIA.md)
Legal review of licences/rights/trademark, signed and notarised installers, clean-machine install, hardware and listening qualification, accessibility audit, provider agreements for any partner capability shipped. These gates are tracked in COMMERCIAL/RELEASE_READINESS.md and **never block implementation work**.

## Always
Never invent results. Mark unexecuted tests NOT RUN. No secret commits, no destructive Git operations; small coherent commits with recorded hashes. Stop for the owner only for genuine external dependencies, financial commitments, legal permissions or irreversible decisions.
