# Status — 19 December 2026

## Current state
Production build in progress; latest work on branch `claude/laughing-keller-lmwzkm` (includes `claude/laughing-bell-nwewoy`). Verified on Linux x86_64 VM (no audio hardware, no Mac).

| Phase | State | Evidence |
|---|---|---|
| 00 Qualification | DONE (Linux; macOS/hardware BLOCKED) | `VALIDATION/RESULTS/PHASE00_QUALIFICATION.md`, ADR-044 |
| 01/02 Audio core + mixer | DONE for 2–4 decks, offline; device latency/hotplug BLOCKED (no hardware) | `engine/tests/engine_tests.cpp` 19/19 |
| 03 Library + analysis | DONE (slice) | `host/tests/library_analysis.rs`; analyser fixture regression 5/5 |
| 04 Passages + retrieval | DONE (baseline: exact filters + z-scored handcrafted similarity; no embeddings) | `host/src/retrieval.rs`, `host/tests/set_maker.rs` |
| 05 Transitions | DONE (2-deck: bass swap, blend, percussion-first, filter, breakdown). Loop-assisted NOT offered (seam validation not implemented) | rendered preview + measured gates in `set_maker.rs` |
| 06 Set Maker | DONE (slice): beam search, anchors, duration window, journey corridors, independent validator, CAS revisions, locks + regenerate tail, undo, full WAV render | `planner.rs` oracle tests, `set_maker.rs` |
| 07 UX | DONE (slice): Tauri app with Library/inspector/grid edit, Discover, Transition lab (render + audition), Set (brief, proposals, timeline, locks, regenerate, undo, WAV/cue/M3U export), Booth (2 decks + mixer on control registry), Learn, Settings (device, output routing, backup). Portable project export, relink UI, restore, WCAG audit NOT DONE | `VALIDATION/RESULTS/PHASE07.md`, E2E smoke 16/16, ADR-045 |
| 08 Professional | DONE (slices; hardware items BLOCKED): set/preview gain staging DONE; deck keylock DONE (time-stretch, latency-compensated, ≤0.02 cents, onsets ≤0.5 ms vs varispeed, RT-allocation-free); MIDI input + learn DONE (logic tested; no ports in VM); 4-deck Booth DONE; portable project export/import DONE (bit-identical re-render); verified backup + guarded restore DONE (DB03 slice); 2 h soak DONE (render 99× realtime, 0 clipped, 525 MB peak RSS); explicit taste profile DONE (no learning); hardware qualification BLOCKED | `VALIDATION/RESULTS/PHASE08.md`, ADR-045 §8–11, ADR-046, ADR-047, ADR-048, ADR-049 |
| 09 Release | QUALIFIED LOCAL BETA (Linux): SBOM + licence review (0 blocked, 5 MPL review), audits clean, SEC01/02/05 tests, 3 security defects fixed, .deb built/installed/smoke 31/31/uninstalled; macOS signing, hardware, legal, WCAG BLOCKED | `VALIDATION/RESULTS/PHASE09.md`, `COMMERCIAL/RELEASE_READINESS.md`, ADR-050 |
| 10 Advanced | IMPLEMENTED A1–A10 (owner instruction; verification gaps listed per item): A1 analysis v2 DONE, A2 musical models DONE, A3 multideck layering + bridge transitions DONE (implemented, listening not verified); A4 generic EQ profiles DONE; hardware-style Booth with selectable equipment models (CDJ-class player, turntable; Xone-class, DJM-class, rotary mixers), jog scratch, REVERSE, SLIP, sound-colour FX, fader curves, crunch DONE; licensed replica skins — 38 units (8 players, 19 mixers, 11 controllers; COMMERCIAL/LICENSED_SKINS.md) built behind a flag — NOT LICENSED, excluded from release builds; every enabled control verified wired in the real app (VALIDATION/RESULTS/skins/realapp_sweep.md: 2985 controls, 344/349 targeted checks, 0 dead); A5 learned preferences DONE (gated, not user-evaluated); A6 discovery modes + provider registry + MusicBrainz identity DONE; A7 research-only source separation DONE (separate tool + stems as derived layer assets in research builds, excluded from release, fixture-verified; real-music quality unverified); A8 A/B listening lessons DONE (not user-tested); A9 explanations + onboarding DONE (not user-tested); A10 Windows cross-build verified + manual-dispatch CI green on Linux, macOS and Windows (run 49147329690: build + engine/analyser/host tests); audio/MIDI hardware on Windows/macOS unverified | ROADMAP.md, ADR-051…ADR-064 |
| 10 Advanced · A11 Talk | IMPLEMENTED, not fully verified (ADR-068): typed EN/PL requests understood locally; push-to-talk → own-key Gemini (tool call validated by the host); Lyria 4 takes behind quote, explicit approval and session budget; private inbox, cue audition, Save to crate. No real Google call made here; no microphone in the VM | `VALIDATION/RESULTS/ADR068_TALK.md`, E2E smoke 52/52 |
| 10 Advanced · A12 Takes in use | IMPLEMENTED, not fully verified (ADR-069): usable span in a take, a take as a layer over a chosen track (compare/Keep/Undo), editable takes and versioned edits (Google stores 55 days, opt-in). Shared renderer fixed for windows deep into long sets | `VALIDATION/RESULTS/ADR069_TAKES.md`, E2E smoke 55/55 |
| 10 Advanced · A13 Talk follow-ups | IMPLEMENTED, not fully verified (ADR-070): reuse before buying, local darker/brighter (measured), bring it back near the end, lesson link, Talk evaluation corpus (33/33 local, 0 unasked paid actions) | `VALIDATION/RESULTS/ADR070.md`, E2E smoke 58/58 |

Engine fix this session: denormal flush-to-zero guard in `Engine::process` (offline set render 66 s → 6 s for 8.4 min; also protects live callback from CPU spikes).

## Blocked (does not block development)
Real audio device routing/latency/hotplug and MIDI ports (no hardware), macOS build/sign (no Mac), listening tests (SM16, MA07 DJ ratings), authorised music corpus, legal/licence approval, held-out analysis accuracy.

## Known issues
- macOS: Talk's microphone needs `NSMicrophoneUsageDescription` (now in `apps/desktop/src-tauri/Info.plist`, merged by Tauri) and, for signed/notarised builds, the `com.apple.security.device.audio-input` entitlement (`Entitlements.plist`). Not yet built into a .dmg or tested on a Mac. The beta .dmg pipeline lives on branch `claude/peaceful-ritchie-o9o40b`, which does not contain the Talk work (ADR-068…070).
- Talk/generated takes (ADR-068): never exercised against Google (no key; paid) or a real microphone. Tool-call accuracy, latency and Polish speech recognition are unmeasured; the Lyria response parser follows Google's documented shape, not an observed response. On Linux the key needs a running Secret Service (GNOME Keyring/KWallet); without one, Settings says so and spoken requests/new music stay off.
- A take's preview uses the cue route: on a 2-output device in auto/master mode it is silent (engine plays master only); the take inbox says so and points to Output mode Cue/Split or a 4-output interface.
- Set gain staging is loudness/true-peak trim plus analysed overlap headroom (ADR-045 §8–9), no limiter; clipping remains possible with unusual material and is reported (time + track) by the render gate.
- Single WAV export is limited to ≈6 h 12 min (RIFF 4 GiB); refused up front.
- Transition estimates rarely separate recipes (identical scores for bass swap/blend/filter at the same junction); the rendered, measured preview is the discriminator.
- Keylock priming costs ≈2.3 ms of callback time per deck start/jump (VM); use ≥256-frame buffers until measured on hardware. Sets/previews stay varispeed. Loop-assisted recipe not offered.
- App icons are the Tauri template placeholders: replace before any release.
- Vendored Signalsmith Stretch: recorded as 1.4.0 (a670068) but header constant reads 1.3.2 — reconcile in phase 09 SBOM.
- Missing-file relink UI not built. Backups cover the database only; waveform blobs missing after a restore on another machine degrade to "re-analyse".

## Next action
Close release blockers that need the owner or hardware (COMMERCIAL/RELEASE_READINESS.md "Open items"):
macOS build + Developer ID signing/notarisation on a Mac, audio interface / MIDI controller qualification,
key lock listening test, counsel review (MPL components, missing licence texts, rights wording, name),
real icons, WCAG audit. Phase 10 (optional advanced work) only after those or by explicit choice.
