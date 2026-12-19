# Status — 19 December 2026
# Status — 14 December 2026

## Current state
Production build in progress on branch `claude/serene-wright-27agbu`. Verified on Linux x86_64 VM (no audio hardware, no Mac).

| Phase | State | Evidence |
|---|---|---|
| 00 Qualification | DONE (Linux; macOS/hardware BLOCKED) | `VALIDATION/RESULTS/PHASE00_QUALIFICATION.md`, ADR-044 |
| 01/02 Audio core + mixer | DONE for 2–4 decks, offline; device latency/hotplug BLOCKED (no hardware) | `engine/tests/engine_tests.cpp` 19/19 |
| 03 Library + analysis | DONE (slice) | `host/tests/library_analysis.rs`; analyser fixture regression 5/5 |
| 04 Passages + retrieval | DONE (baseline: exact filters + z-scored handcrafted similarity; no embeddings) | `host/src/retrieval.rs`, `host/tests/set_maker.rs` |
| 05 Transitions | DONE (2-deck: bass swap, blend, percussion-first, filter, breakdown). Loop-assisted NOT offered (seam validation not implemented) | rendered preview + measured gates in `set_maker.rs` |
| 06 Set Maker | DONE (slice): beam search, anchors, duration window, journey corridors, independent validator, CAS revisions, locks + regenerate tail, undo, full WAV render | `planner.rs` oracle tests, `set_maker.rs` |
| 07 UX | DONE (slice): Tauri app with Library/inspector/grid edit, Discover, Transition lab (render + audition), Set (brief, proposals, timeline, locks, regenerate, undo, WAV/cue/M3U export), Booth (2 decks + mixer on control registry), Learn, Settings (device, output routing, backup). Minimal visual refresh with sidebar nav (ADR-102; E2E smoke 46/46 in the Tauri WebView). Portable project export, relink UI, restore, WCAG automated checks clean (manual pass open) | `VALIDATION/RESULTS/PHASE07.md`, E2E smoke 16/16, ADR-045 |
| 06 Set Maker | DONE (slice): beam search, anchors, duration window, journey corridors, independent validator, CAS revisions, locks + regenerate tail, undo, full WAV render. 14 Dec: pace target (Club 112 bars default), phrase-aligned fade-out endings, alternatives that differ in ≥ 1/3 of tracks (+ diversity passes), median-level journey energy, repetition cost, 16-bar phrase preference, slow-down-weighted stretch, key as soft preference, crate gaps; streaming catalogues need partner agreements and never allow rendering (R44). 14 Dec follow-ups (implemented, not listened to): main-pool role filter keeps percussion/texture tools for decks 3–4 (ADR-070); optional tempo ride (`Brief.tempo_ride`, per-beat rate steps with both decks locked, off by default, ADR-071); key judged on the overlapping bars from per-bar chroma (analyser 0.3, abstains when weakly tonal, ADR-072); vocal/lead veto from per-bar lead activity (analyser 0.4, heuristic, default 2 s, ADR-073); deck roles for four decks (percussion deck 3, texture/vocal deck 4) and short looped layers (1–8 bars repeated across 16–32 held bars through the engine's armed loop, `Brief.layer_loops`, ADR-074); staggered per-band handover recipe (highs 6 / mids 16 / lows 3 bars; 16-bar overlaps only) and a rendered flatness figure with a 3 dB warning on every transition preview (ADR-075); open-licence catalogue import (Internet Archive netlabels, ccMixter; CC0 / public domain / CC BY / CC BY-SA only, opt-in with the online switch): search, download into the library, licence lineage stored on the asset (migration 6), credits in the cue sheet, M3U, portable project and a `.credits.txt` beside rendered WAVs (ADR-076) — Internet Archive exercised live, ccMixter only against a loopback server (not reachable from the build environment) | `planner.rs` oracle tests, `set_maker.rs`, `multideck.rs`, ADR-068/069/070/071/072/073/074/075, R44, `VALIDATION/RESULTS/r44_followups.txt` |
| 07 UX | DONE (slice): Tauri app with Library/inspector/grid edit, Discover, Transition lab (render + audition), Set (brief, proposals, timeline, locks, regenerate, undo, WAV/cue/M3U export), Booth (2 decks + mixer on control registry), Learn, Settings (device, output routing, backup). Portable project export, relink UI, restore, WCAG audit NOT DONE | `VALIDATION/RESULTS/PHASE07.md`, E2E smoke 16/16, ADR-045 |
| 08 Professional | DONE (slices; hardware items BLOCKED): set/preview gain staging DONE; deck keylock DONE (time-stretch, latency-compensated, ≤0.02 cents, onsets ≤0.5 ms vs varispeed, RT-allocation-free); MIDI input + learn DONE (logic tested; no ports in VM); 4-deck Booth DONE; portable project export/import DONE (bit-identical re-render); verified backup + guarded restore DONE (DB03 slice); 2 h soak DONE (render 99× realtime, 0 clipped, 525 MB peak RSS); explicit taste profile DONE (no learning); hardware qualification BLOCKED | `VALIDATION/RESULTS/PHASE08.md`, ADR-045 §8–11, ADR-046, ADR-047, ADR-048, ADR-049 |
| 09 Release | QUALIFIED LOCAL BETA (Linux): SBOM + licence review (0 blocked, 5 MPL review), audits clean, SEC01/02/05 tests, 3 security defects fixed, .deb built/installed/smoke 31/31/uninstalled; macOS signing, hardware, legal, WCAG BLOCKED | `VALIDATION/RESULTS/PHASE09.md`, `COMMERCIAL/RELEASE_READINESS.md`, ADR-050 |
| 10 Advanced | IMPLEMENTED A1–A10 (owner instruction; verification gaps listed per item): A1 analysis v2 DONE, A2 musical models DONE, A3 multideck layering + bridge transitions DONE (implemented, listening not verified); A4 generic EQ profiles DONE; hardware-style Booth with selectable equipment models (CDJ-class player, turntable; Xone-class, DJM-class, rotary mixers), jog scratch, REVERSE, SLIP, sound-colour FX, fader curves, crunch DONE; licensed replica skins — 38 units (8 players, 19 mixers, 11 controllers; COMMERCIAL/LICENSED_SKINS.md) built behind a flag — NOT LICENSED, excluded from release builds; every enabled control verified wired in the real app (VALIDATION/RESULTS/skins/realapp_sweep.md: 2972 controls, 344/349 targeted checks, 553 re-tested, 0 dead); ADR-092: Beat FX 43 types, 8 chainable FX units with own tempo, TIME GATER, telemetry ABI 4 — engine 43/43, real-app ADR-092 checks 218/218, sound of the new effects implemented, not verified against the devices / by listening; A5 learned preferences DONE (gated, not user-evaluated); A6 discovery modes + provider registry + MusicBrainz identity DONE; A6b free music libraries DONE (ADR-108: Internet Archive search → add → play on a deck verified live and in the real app; ccMixter search only — its server blocks app downloads; Jamendo with the user's own client ID verified live and in the real app);A7 research-only source separation DONE (separate tool + stems as derived layer assets in research builds, excluded from release, fixture-verified; real-music quality unverified); A8 A/B listening lessons DONE (not user-tested); A9 explanations + onboarding DONE (not user-tested); A10 Windows cross-build verified + manual-dispatch CI green on Linux, macOS and Windows (run 49147329690: build + engine/analyser/host tests); audio/MIDI hardware on Windows/macOS unverified | ROADMAP.md, ADR-051…ADR-092 |

**19 Dec 2026 — A11 Anticipation (Expectation Engine) versions 1 and 2 implemented, not fully verified** (ADR-099,
SPECIFICATIONS/EXPECTATION_ENGINE.md). It is a computational expectation model, not a listener measurement. The live model in the Booth shows:
waveform lanes, a suggested entry bar with a countdown, and next-track ranking by keep/lift/reset. It is advisory only. The Set screen's
Anticipation view maps a whole set, estimated from the schedule or heard from the rendered mix, with click-to-hear. A drawn surprise shape
(presets, pins, influence) steers the planner's handovers; stream weights, a per-step why panel with swap, and local
disagree feedback give the user control. Evidence: host lib 37/37, `tests/anticipation_map.rs`, app smoke 60/60
(`VALIDATION/RESULTS/a11_anticipation_smoke.txt`; two earlier runs hit timing flakes, see ADR-099).
Version 2 (ADR-103–107): transition reveal timing (planner picks it under a shape; Lab A/B), refresh layers,
"surprise it well" discovery, per-track map with cue advice, two expectation lessons. Host lib 41/41; app smoke 62/62.
Not verified: listening, calibration on real music, hardware, long sets, large libraries.

**19 Dec 2026 (ADR-096):** free sources ccMixter (browse by genre + tempo; its site refuses app downloads, so the
user downloads there and imports) and Jamendo (own free client id; implemented, not verified live); Track designer
(style/tempo/key/mood/length/variation, preview the drop, keep → "My tracks"); playlist → shopping list from pasted
lists, CSV/M3U exports (SoundCloud & others) or Spotify (PKCE, own Personal-tier app; implemented, live sign-in not
verified); animated landing page. Host unit 34/34; live free-source test passes; real app first-run E2E 15/15
(online), smoke 47/47.

**19 Dec 2026 (ADR-095, A11 first-run experience):** starter pack (8 original tracks generated on the user's machine;
analyser recovers every written tempo exactly, all grids qualify, 8-track set planned), free Creative Commons
catalogue (Internet Archive netlabels; opt-in; licence shown, stored, re-checked), one-click Quick set with
automatic shortening, Play in Booth, Booth browser (set in order, crates, "mixes next", load/drag), sidebar shell,
Home and Get music screens, click-through toasts. Real app: first-run E2E 9/9 (incl. a live archive.org download),
smoke 47/47. Spotify/SoundCloud/Apple Music audio stays unsupported (DRM + terms) — link-only, own uploads via files.

Engine fix (13 Dec): denormal flush-to-zero guard in `Engine::process` (offline set render 66 s → 6 s for 8.4 min; also protects live callback from CPU spikes).

Playlist import (ADR-093): CSV/text/Spotify/SoundCloud lists matched to your own files → Discover, seeds Set Maker. Implemented; matching/parsing/PKCE unit-tested, live Spotify/SoundCloud calls NOT verified (need the owner's client IDs). Licensed skins default ON for the owner's build (`SUBMOTIF_LICENSED_SKINS=0` strips them for any release).
Free music (ADR-094): Library → Find free music searches Jamendo (download-enabled CC tracks) and adds tracks to the library with a LICENSES.txt. Implemented, parsing/URL safety unit-tested, live calls NOT verified (needs the owner's free Client ID). Set Maker can also build a set from example tracks.

## Blocked (does not block development)
Real audio device routing/latency/hotplug and MIDI ports (no hardware), macOS build/sign (no Mac), listening tests (SM16, MA07 DJ ratings), authorised music corpus, legal/licence approval, held-out analysis accuracy.

## Known issues
- Set gain staging is loudness/true-peak trim plus analysed overlap headroom (ADR-045 §8–9), no limiter; clipping remains possible with unusual material and is reported (time + track) by the render gate.
- Single WAV export is limited to ≈6 h 12 min (RIFF 4 GiB); refused up front.
- Transition estimates rarely separate recipes (identical scores for bass swap/blend/filter at the same junction); the rendered, measured preview is the discriminator.
- Keylock priming costs ≈2.3 ms of callback time per deck start/jump (VM); use ≥256-frame buffers until measured on hardware. Sets/previews stay varispeed. Loop-assisted recipe not offered.
- App icon is the provisional SUBMOTIF mark (source SVG in the repo); final brand/trademark not cleared.
- Vendored Signalsmith Stretch: recorded as 1.4.0 (a670068) but header constant reads 1.3.2 — reconcile in phase 09 SBOM.
- Regenerate after locks (ADR-090): locked runs keep their tracks, passages and inner transitions but may move earlier/later; transitions into and out of a run are regenerated.
- Missing-file relink UI not built. Backups cover the database only; waveform blobs missing after a restore on another machine degrade to "re-analyse".

## Next action
Close release blockers that need the owner or hardware (COMMERCIAL/RELEASE_READINESS.md "Open items"):
macOS build + Developer ID signing/notarisation on a Mac, audio interface / MIDI controller qualification,
key lock listening test, counsel review (MPL components, missing licence texts, rights wording, name),
WCAG manual pass (automated checks clean: VALIDATION/RESULTS/ADR068_UI_REFRESH.md). Phase 10 (optional advanced work) only after those or by explicit choice.
