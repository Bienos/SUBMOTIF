> Historical checkpoint retained. Current status and architecture integration are in root STATUS.md and R43_FINAL_SYNTHESIS.md. Statements about pending work or reference availability below describe that earlier checkpoint.

# R35 — Audio engine architecture (research checkpoint 1)
Date: 2026-12-12. Scope: literature, upstream documentation, engineering contracts and qualification plan. No production code, hardware measurements, dependency installation or benchmarks were performed. R36–R43 remain open. This is not a new application build.

## Decision summary
Prefer a portable C++20 audio core (headless static library with a narrow C ABI), with macOS ARM64 first and Windows second. Try Tauri 2 + React/TypeScript for the interface, and miniaudio for device I/O; neither choice is frozen until qualification. Keep Rust limited to application control and FFI. Start with one audio host in the application core process, not a second RPC audio service. A headless renderer uses precisely the same DSP core. Python analysis runs outside the audio process/thread as a bounded worker, and may be replaced component by component. Keep the existing Studio 01 prototype as a reference only; it has not been recovered or inspected in this checkpoint.

## Alternatives
- Native Swift + AVAudioEngine: attractive for Mac/iOS, but platform-specific; could host the portable core on mobile later. Apple documents offline manual rendering and audio workgroups (E05/E06).
- JUCE C++ full application: strong integrated I/O, MIDI and UI. JUCE is AGPL/commercial dual licensed (E01); if it wins qualification, choose one coherent UI architecture rather than layering two full frameworks.
- Tauri 2 + C++: native host separated from a system webview; IPC and bridge complexity are the major risks (E02/E03). Prefer this for preparation UI unless profiling shows unacceptable control latency or maintenance burden.
- Electron + C++: consistent Chromium renderer, extra runtime and native binding packaging. Fallback only if Tauri webview differences prove a significant impediment. Not benchmarked.
- Rust + CPAL: attractive safety properties and native I/O; CPAL documents platform backends (E08). C++ selected initially for reusable DSP ecosystem and avoiding rewrite/FFI overhead inside the graph, not because Rust is inherently slower.
- Browser/AudioWorklet/WASM: viable for many music tools; standard render quanta and browser device APIs do not guarantee professional latency or multichannel access (E07). Retain as a future edition, not the primary qualified engine.
- Mixxx: mature GPL DJ application; source is valuable as an architectural reference, not approved for incorporation in a proprietary build (E09/E10). Consider a GPL-based fork only as a distinct business/licensing decision.

## Device layer
Try miniaudio (MIT-0 or public-domain option) for Core Audio and WASAPI, native float32 planar engine buffers and explicit device conversion. Compare against PortAudio (MIT), RtAudio (MIT-like) and JUCE (AGPL/commercial). CPAL is a candidate only if the host becomes Rust-centric. miniaudio does not document ASIO in the inspected manual; do not assume ASIO support. Qualify Windows WASAPI first, then an approved ASIO adapter if required; review current SDK licensing separately. Core Audio direct adapter is fallback for missing macOS control. Do not select by repository stars. Device switch, multi-output, actual callback timing, driver reporting and error handling decide. E04/E11/E12/E13/E14/E15.

## Time stretch
Signalsmith Stretch (MIT) is first candidate because of integration and license friction, not proven superiority. Rubber Band R2/R3 (GPLv2+ or commercial) is primary benchmark; its documentation explicitly describes pull processing and start padding/delay. SoundTouch (LGPL 2.1) is a baseline; commercial zplane ELASTIQUE is the buy option. WSOLA and phase-vocoder concepts inform evaluation, not a from-scratch first release. Use linked stereo channels, preallocated state, explicit latency accounting and fixed output frame requests. E16–E20.

Three modes: (1) variable-rate bandlimited playback (speed and pitch coupled), including reverse and jog/scratch; (2) pitch-preserving key lock, with pre-roll, reset and bounded correction; (3) offline same-profile render, optional explicitly labeled higher-quality mode which must not claim parity with realtime mode. No silent mode switching. Scratch on keylocked deck uses explicit deck-profile semantics, then crossfade/reprime at release.

## Key risks and corrections
- Buffer quantum is not audible latency; driver, DSP, queue and converter delays also count. No 1:1 hardware claim without measurement.
- Equal-power crossfades are not constant-power for correlated signals. Keep headroom and measure rendered peaks.
- A four-channel mixer does not imply four independent physical stereo outputs. A single stereo device cannot provide independent stereo cue and stereo master.
- No duplicated DSP in frontend, offline analysis or renderer. A pure library is not automatically reproducible: version, seed, sample rate, block splitting, lookahead and initial state must match.
- No universal control smoothing or arbitrary per-deck filter if the profile specifies shared resources.
- UI control event acknowledgment means accepted, not audible; publish applied sample timestamp separately.
- ASIO SDK terms are a separate licence gate. No proprietary algorithms copied from manuals or GPL sources.

## Evidence and uncertainty
See EVIDENCE_REGISTRY.csv. Published docs establish interfaces and licence texts, not actual quality or performance on SUBMOTIF. Current library versions/commits must be pinned in qualification. No previous archive was verified in this pass. A formal architecture freeze is postponed to R43 after empirical qualification or explicit documented risk acceptance.
