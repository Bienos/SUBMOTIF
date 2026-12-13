# SUBMOTIF — authoritative product specification, revision 1.0
13 Dec 2026 (revision 1.1: owner development principles — see CLAUDE.md). Brand provisional. Read ARCHITECTURE.md, ROADMAP.md, STATUS.md, DEFINITION_OF_DONE.md, specifications and current ADRs. Earlier reference files are historical and subordinate to this specification.

## Product
An offline-capable intelligent creative instrument for DJs: discover and organise authorised local music, understand passages/groove/frequency interactions, compose a coherent set with editable transitions and protected sections, audition actual audio, rehearse on functional equipment and export appropriate formats. Initial focus techno (hypnotic, hardgroove, industrial, Detroit, dub, minimal, deep, peak-time, experimental); avoid assumptions that block future genres/meter/tempo changes. User controls artistic choices. AI optional for semantic request translation and later preferences, not authoritative audio or facts.

## Priorities and functional requirements
| ID | Requirement | Stage | Spec / tests |
|---|---|---|---|
| F01 | Decode authorised files and maintain exact asset/version identity | Prototype | MUSIC_ANALYSIS, DB04 |
| F02 | Two independent decks, trim/EQ/fader, real master and cue, transport | Prototype | AUDIO_ENGINE, DSP, EQUIPMENT_PROFILES, AE/UX04 |
| F03 | Shared real-time/offline DSP and editable control registry | Prototype | AUDIO_ENGINE, AE09/HW tests |
| F04 | Beat grid/downbeat proposals, confidence, manual correction | MVP | MUSIC_ANALYSIS, MA01–05/DB05 |
| F05 | Structure, cues, passages, stereo/spectral/groove features | MVP | MUSIC_ANALYSIS, GROOVE_INTELLIGENCE, MA06–11 |
| F06 | Local retrieval and role-based candidate discovery | MVP | MUSIC_DISCOVERY, SM15 |
| F07 | Directed transition recipes and actual rendered preview | MVP | TRANSITION_ENGINE, SM01/04/11/12 |
| F08 | 30–120min set generation with exact duration, anchors, alternatives | MVP | SET_MAKER/JOURNEY_ENGINE, SM02–05 |
| F09 | Lock, scoped regenerate, undo, immutable revisions | MVP | SET_MAKER/PROJECT_FORMAT, SM06–09 |
| F10 | Library, timeline, journey, transition lab and booth shared state | MVP | UX_SPECIFICATION, UX01–06 |
| F11 | Persistent projects, backup/recovery, portable project and permitted exports | MVP | DATABASE_SCHEMA/API_CONTRACTS, DB01–05 |
| F12 | Contextual learning with audible examples | MVP | UX_SPECIFICATION, user test |
| F13 | Keylock, MIDI, qualified additional controls, 4 decks if supported | Professional | AE/HW/PERF |
| F14 | Long-form 2–6h projects and reliability | Professional | R40, PERF01–05 |
| F15 | Artistic profiles and minimal preference learning | Professional | PERSONALISATION, SM15/16 |
| F16 | Three-/four-deck automated layering, other mixers, discovery partners | Advanced | R37/R42, specific gates |
| F17 | Experimental neuroscience and learned recipes | Research | R41 controlled studies |

Nonfunctional: no nonfunctional UI controls; no duplicate DSP; native callback never blocks; provider capabilities off until permitted (assessed per capability, never circumvented); local-first; accurate uncertainty and verification status; project revisions immutable; no automatic master change by AI; accessible keyboard and focus; no unsupported 1:1 hardware or scientific claims. R40 targets guide engineering; R41 gates are **commercial release** gates and do not block implementation. Missing or unavailable feature must be explicitly unavailable, not faked. Build features in dependency order without waiting for external verification; record each feature's verification level (verified / implemented-not-fully-verified / blocked). Do not overbuild optional infrastructure.

Musical intelligence: psychoacoustic and auditory-masking estimates, frequency compatibility, groove, anticipation, tension/release, recurrence, familiarity, novelty and long-form development are implemented as computational musical models that inform proposals and explanations. They are not medical, neural or physiological predictions and need no human study to be implemented; validation studies remain desirable for claims.

Advanced scope (F13–F17) is implemented sequentially where feasible: 3–4 deck composition and intelligent layering, discovery/catalogue integration (permitted capabilities), learned preferences, model-informed Set Maker, research-only source separation (excluded from release builds where licences require), additional generic mixer profiles, education, design/UX, cross-platform builds where practical.

## User journey
Import/confirm grid → curate crate and brief → generate proposed set → compare actual transition previews → accept revision → edit protected chapter → regenerate range → rehearse snapshot in Booth → preflight assets/rights → export local mix and/or playlist/cue sheet. A beginner can use defaults; professional can control cue points, automation and equipment. Use single project, separate live snapshot. UI changes never silently alter locked sections or master output.

## Authority
Architecture boundaries frozen as direction; technology candidates conditional. ADRs document changes. Sources in RESEARCH/EVIDENCE_REGISTRY.csv, earlier research in archive. No medical/neural prediction, physical equipment certification or licensed provider access is asserted; implementation status is tracked in STATUS.md and FEATURE_STATUS.md.
