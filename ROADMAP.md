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
   prepared with outstanding permissions listed. A6b (ADR-108): free, openly licensed libraries — Internet Archive
   search → add → play on a deck, ccMixter search (downloads need its agreement), Jamendo with the user's client ID (verified); ADR-110: Audius (CC, free downloads) and Wikimedia Commons;
   search → add → play on a deck, ccMixter search (downloads need its agreement), Jamendo with the user's client ID (verified); ADR-110: Audius (CC, free downloads) and Wikimedia Commons; ADR-113: keychain for secrets, Freesound, Openverse; ADR-111: Europeana; ADR-112: Funkwhale pods;
   licence + credit kept per track and added to cue sheets.
7. **A7 Source separation (research build)** — DONE: `experimental/separation` (Spleeter 4-stem MIT weights, ONNX
   Runtime), excluded from release builds by the SBOM guard; commercial assessment in ADR-056.
8. **A8 Education** — DONE: Learn → Listen and compare (A/B lessons from the user's library, ADR-057).
9. **A9 Design/UX** — DONE: plain-language transition notes, accepted-set development + reasons, getting-started (ADR-058).
10. **A10 Cross-platform** — DONE as far as practical here: Windows (GNU) cross-build of engine, host, tests and
    desktop crate; manual-dispatch CI matrix (ADR-059). Pending: first CI dispatch, macOS/Windows runtime.
11. **Licensed replica skins (ADR-064…068)** — 38 units behind `SUBMOTIF_LICENSED_SKINS=1`, not licensed. ADR-092 (14 Dec 2026): Beat FX 43 types,
    8 chainable FX units with own tempo, TIME GATER, telemetry ABI 4, all units re-wired; real-app checks green. Open: factory BEAT BREAK patterns
    (unpublished), DJM-S7 / DDJ-FLX10 manuals, the engine/host "needs" list in ADR-092 (cue-bus library preview, more than 4 channels,
    per-channel pre-EQ/LR telemetry, gated reverb, second phones system), licences, comparison against hardware.

11. **A11 Expectation Engine** — v1 (E1–E5) IMPLEMENTED (not fully verified); v2: reveal timing (ADR-103), refresh layers (ADR-104), surprise-it-well discovery (ADR-105), inspector map (ADR-106), expectation lessons (ADR-107) IMPLEMENTED (refresh-layer lesson not built: needs a multi-deck preview); product name Anticipation (ADR-099, SPECIFICATIONS/EXPECTATION_ENGINE.md): listener-expectation
    model (surprise, uncertainty, saturation, release). v1 = Booth first (waveform lanes, best entry moment, next-track ranking), Anticipation view, drawn target line with
    influence slider; v2 = reveal timing, refresh layers, discovery, inspector, Learn. Build order E1–E5.

11. **A11 First-run experience** — DONE (ADR-095): generated starter pack, free Creative Commons catalogue
    (Internet Archive netlabels, opt-in), one-click Quick set with automatic shortening, Booth browser with
    "mixes next", sidebar shell + Home + Get music. Streaming services remain link-only (terms/DRM).

12. **A12 Sources, designer, playlists, landing** — DONE (ADR-096): ccMixter (browse by tempo; download on its
    site), Jamendo (own client id; unverified live), Track designer, playlist → shopping list (paste/CSV/M3U +
    Spotify PKCE, metadata only), animated landing page.

## Set Maker after R44 (14 Dec 2026)
Done: ADR-068 (pace, fade endings, distinct alternatives), ADR-069 (evidence-based scoring, diversity passes, crate
gaps, corrected provider registry), ADR-070 (main-pool role filter: tools stay on decks 3–4), ADR-071 (opt-in tempo ride: per-beat ramps
inside overlaps, both decks locked; rides in solo spans not built), ADR-072 (key judged on the overlapping bars: per-bar chroma,
pitch-class consonance, abstains when weakly tonal), ADR-073 (lead/vocal-like activity per bar → 2-s overlap veto for transitions and
layers; heuristic), ADR-074 (deck roles for 4 decks: percussion deck 3, texture/vocal deck 4; short 1–8-bar looped layers via the
engine's armed loop), ADR-075 (staggered per-band handover recipe, highs 6 / mids 16 / lows 3 bars at 16-bar overlaps; rendered
flat-loudness figure and 3 dB warning on every preview), ADR-076 (open-licence catalogue import: Internet Archive netlabels and
ccMixter, CC0 / PD / BY / BY-SA only, licence lineage on the asset, credits in cue sheet / M3U / project file / render sidecar).
Next, in dependency order (R44 §5.2):
1. Tier-2 catalogue adapters (Beatport first) only after a partner agreement: plan with streams, render after purchase.
2. Owner items for the open catalogues: review ccMixter's site terms, give the User-Agent a real contact address, and run the ccMixter
   adapter once against the live service (not reachable from the build environment).

11. **A11 Talk and generated takes** — IMPLEMENTED (ADR-098, 19 Dec 2026): typed/spoken requests bound to the
    selected transition, own-key Gemini understanding, Lyria 4 takes with quote/approval/budget, private inbox,
    Save to crate. Live test with the owner's key: `host/tests/google_live.rs`.
12. **A12 Takes in use** — IMPLEMENTED (ADR-100): usable span, take as a layer (compare/keep/undo), editable takes with
    versioned edits.
13. **A13 Talk follow-ups** — IMPLEMENTED (ADR-101): reuse before buying, local darker/brighter, bring it back near the
    end, lesson link, EN/PL evaluation corpus. Remaining: live corpus run with the owner's key, Gemini Live
    conversation, MRT3 play-along (Apple Silicon Mac), hands-free allowance after a noisy-room evaluation.
14. **A14 Groove sketch** — IMPLEMENTED (ADR-114): playable four-bar sketch with one-part changes, pins, A/B, takes;
    listening fixes; billing holds. Next: crossfaded A/B from the next bar, Tap my rhythm, Finish my phrase, Keep
    what just happened, Try it in my loop, then the 12-person formative study the guide describes.

Commercial release gates (signing, hardware, legal, WCAG) stay in COMMERCIAL/RELEASE_READINESS.md and do not
block this work.

## Hardgroove · ADR-116
Implemented rhythm ranking, an isolated hat timing exercise and a bilingual site demonstration. Next evaluation is a blind comparison of the journey with and without the rhythmic bonus on the same authorised library, with identical constraints and seeds.
