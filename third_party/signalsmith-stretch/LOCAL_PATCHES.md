# Local patches to vendored Signalsmith Stretch (MIT)

1. `signalsmith-stretch.h`, `configure()`: `peaks.reserve(bands/2)` → `peaks.reserve(bands/2 + 1)`.
   `findPeaks()` can emit up to ceil(bands/2) peaks; with an odd band count the original reservation
   could grow the vector inside `process()`, i.e. allocate on the audio thread. One-line change,
   behaviour otherwise identical. Verified by `engine_tests rt_no_allocation_in_process` (keylock on).

## Provenance note (open)
Phase 00 recorded tag 1.4.0 / commit a670068d9aeb64913331d5cc29337b19a457a7df, but
`SignalsmithStretch::version` in the vendored header reads {1, 3, 2}. Reconcile against upstream
before release (phase 09 SBOM); behaviour is covered by the engine tests either way.
