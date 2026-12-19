# Roadmap — SUBMOTIF (canonical application)
Phases 00–09 delivered as vertical slices (see STATUS.md). Owner instruction 13 Dec 2026 (CLAUDE.md): implement
all feasible advanced functionality sequentially; external verification gaps are documented, not blocking.

## Repository review against the updated instructions (13 Dec 2026)
| Area | Present | Missing / incomplete |
|---|---|---|
| Analysis features | grid, key, loudness, 4-band bar levels, kick/hat proxies, novelty, structure, cues, passages | groove profile (16-step accent patterns, syncopation, microtiming/swing, onset density), critical-band (Bark) spectra for masking, bar recurrence |
| Musical models | heuristic transition families (timing, bass, tonal, stretch, energy, structure); energy corridor | psychoacoustic masking, frequency compatibility per critical band, groove compatibility, tension/release, anticipation, recurrence/familiarity/novelty across the set, long-form development metrics |
| Multideck | engine + Booth run 4 decks; schedule validator supports N decks | Set Maker never plans a third deck; no layering recipe, no layer selection |
| Preferences | explicit profile, observations logged | learned ranking from comparisons (Bradley–Terry), pairwise comparison UI, evaluation |
| Discovery / catalogue | local retrieval, similar tracks | provider capability registry, MusicBrainz (CC0) metadata, permitted provider adapters + outstanding-permission list, role/complement/novelty discovery |
| Source separation | none | research-only stems (excluded from release build), commercial alternatives assessment |
| Mixer profiles | one generic isolator profile | additional generic profiles (classic 3-band, rotary 3-band, filter/crossfader variants) |
| Education | static Learn page | interactive lessons with audible examples from the user's library |
| Design / UX | functional screens | set-level journey view (tension/novelty/energy curves), explanations from models, onboarding polish |
| Cross-platform | Linux build verified | CI workflows for macOS/Windows builds, engine portability checks |

## Order (dependency-driven)
1. **A1 Analysis v2** — groove, Bark spectra, recurrence (analyser schema additive; re-analysis of old tracks).
2. **A2 Musical models** — masking/frequency compatibility, groove compatibility, tension/release, anticipation,
   recurrence/familiarity/novelty, long-form development; integrated into transition estimates and planner;
   explanations in UI.
3. **A3 Multideck composition + intelligent layering** — 3/4-deck layer recipe chosen by complementarity and
   masking; planner adds layers; rendered measurement; Set timeline shows layers.
4. **A4 Mixer profiles** — generic profiles in the engine (per project / Booth).
5. **A5 Learned preferences** — pairwise comparisons, Bradley–Terry with hold-out evaluation, bounded influence.
6. **A6 Discovery & catalogue** — capability registry, MusicBrainz enrichment, discovery modes, provider adapters
   prepared with outstanding permissions listed.
7. **A7 Source separation (research build)** — DONE: `experimental/separation` (Spleeter 4-stem MIT weights, ONNX
   Runtime), excluded from release builds by the SBOM guard; commercial assessment in ADR-056.
8. **A8 Education** — DONE: Learn → Listen and compare (A/B lessons from the user's library, ADR-057).
9. **A9 Design/UX** — DONE: plain-language transition notes, accepted-set development + reasons, getting-started (ADR-058).
10. **A10 Cross-platform** — DONE as far as practical here: Windows (GNU) cross-build of engine, host, tests and
    desktop crate; manual-dispatch CI matrix (ADR-059). Pending: first CI dispatch, macOS/Windows runtime.

11. **A11 Talk and generated takes** — IMPLEMENTED (ADR-098, 19 Dec 2026): typed/spoken requests bound to the
    selected transition, own-key Gemini understanding, Lyria 4 takes with quote/approval/budget, private inbox,
    Save to crate. Live test with the owner's key: `host/tests/google_live.rs`.
12. **A12 Takes in use** — IMPLEMENTED (ADR-100): usable span, take as a layer (compare/keep/undo), editable takes with
    versioned edits.
13. **A13 Talk follow-ups** — IMPLEMENTED (ADR-101): reuse before buying, local darker/brighter, bring it back near the
    end, lesson link, EN/PL evaluation corpus. Remaining: live corpus run with the owner's key, Gemini Live
    conversation, MRT3 play-along (Apple Silicon Mac), hands-free allowance after a noisy-room evaluation.
14. **A14 Groove sketch** — IMPLEMENTED (ADR-109): playable four-bar sketch with one-part changes, pins, A/B, takes;
    listening fixes; billing holds. Next: crossfaded A/B from the next bar, Tap my rhythm, Finish my phrase, Keep
    what just happened, Try it in my loop, then the 12-person formative study the guide describes.

Commercial release gates (signing, hardware, legal, WCAG) stay in COMMERCIAL/RELEASE_READINESS.md and do not
block this work.
