# Groove intelligence — R36 candidate contract
Preserve stereo/source-frame timing. Extract short-window low/mid/high onset strengths, band PSD envelopes, harmonic/percussive proxy from HPSS and transient/sustained metrics. Beat-normalise only within trusted grid, retain raw times and uncertainty. Use mask for unobserved values. Ten channels from R25 are aspirational perceptual roles, not identified instruments; initial 6–12 activity proxies. Kick and rumble estimates can overlap.

## Measurements
- Per-band onset density (events/sec and events/beat), spectral flux, attack rise, envelope quantiles.
- Low-end occupancy: fraction above versioned noise/peak-relative threshold within specified region, record threshold/window. Kick-like prominence: low-band transient vs inter-beat energy; estimate decay using threshold crossing, censor if next onset occurs first.
- Accent vector per beat/subdivision: relative activity and confidence. Syncopation proxy weights weak-position events followed by omitted strong-position events; use explicit meter. Compare offbeatness and predictive models; no universal optimum.
- Microtiming: observed event offset relative to nearest grid/subdivision, distinguish swing, grid error and acoustic onset uncertainty. No automatic quantisation of original audio.
- Recurrence: autocorrelation at 1/2/3/4/5/8/16 bars and flexible lag; record nontrivial peaks, support length/stability; multiple cycles required for polymetric candidate. LCM predicts exact mathematical cycles only with stable integer subdivisions, not enjoyment.
- Persistence: changes in accent/periodicity between adjacent windows. Context decides whether persistence desirable.
- Complementarity: measure new activity in underoccupied time-frequency regions, protect pulse, check actual rendered collision and groove. Pairwise score does not generalise automatically to 3/4 decks.

## R37 interface
GrooveProfile(asset_id, passage_id, grid_revision, feature_schema_version, accent_tensor_ref, envelope_refs, recurrence_refs, timing_event_refs, role_scores, confidence_flags). GrooveComparison is directed: outgoing combined state, incoming passage, tempo transform, equipment recipe, target role. Fast proxy ranking allowed; final evaluation uses rendered shared DSP and reports pulse preservation, low-end stability, transient salience, density and uncertainties. No dopamine/chills predictors. A/B listen with loudness control and track preference recorded.

## Qualification
Compare BPM/genre only, simple energy/onset density and role-aware baseline; ablate features. Synthetic loops test extraction; authorised tracks and human comparisons test utility. Report subtype and tempo-range failures. No learned weighting in production without evidence of improvement and acceptable cost.
