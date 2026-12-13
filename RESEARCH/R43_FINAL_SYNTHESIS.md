# R43 — Final synthesis and adversarial review
Date 2026-12-13. This is a freeze of engineering boundaries and initial scope, NOT a certification of candidate libraries or a production implementation. R35/R36 candidate qualification remains mandatory. R37–R42 have proposed specifications; empirical results outstanding.

## Resolve contradictions
| Earlier proposal | Decision and reason |
|---|---|
| Keep patching browser prototype | Clean native-oriented project; archive existing code unchanged. Different engines and visual-only controls make patching high risk. |
| JUCE + Tauri + multiple services | One C++ core with narrow host boundary. miniaudio/Tauri candidates; full JUCE app fallback instead of stacking frameworks. |
| Every mixer/deck in MVP | Generic two-deck four-band profile, independent cue. One complete profile before adding devices. |
| AI model for every feature | DSP + Beat This! candidate, simple structural features, deterministic planner. Embeddings/separation optional. |
| Music similarity score = mix quality | Directed passage/recipe/context, hard gates, actual shared-core render and user judgement. |
| Optimize all possible transitions | Sparse lazy candidate search, bounded beam, targeted render and repair. |
| CP-SAT for full nonlinear arrangement | Optional small scheduling/repair subproblem; no need to ship until evidence. |
| Fixed emotional arc or universal peaks | Editable multidimensional corridors and contextual proxies, ablation studies. |
| Streaming-first launch | Local-first, default-deny external operations and explicit agreements. |
| Every research feature before release | Scope by functional stages, experimental features do not block core launch. |
| Claude one enormous prompt or autonomous agents | Short permanent CLAUDE.md plus sequential scoped phases, evidence and status in repo. |

## Independent perspective review (reasoned roles, not actual external expert interviews)
DJ: generated material might be technically smooth but artistically dull; real crate selection, audition, alternatives, preserve locks and user choice. DSP engineer: time-stretch artifacts, shared filter graph, cue leakage, callback starvation; test actual wired devices and compare reference. MIR researcher: ambiguous grid/half BPM, missing/biased data; abstain, protect correction, group split. Optimisation researcher: beam pruning can miss feasible routes; small exact oracle, diversity, widen and disclose deadline. HCI designer: too many workspaces/controls; default brief and clear timeline, focus views, real user tests. Security/licensing: rights and model licences are not inferable from API, no restricted data, verify dependencies and signing. Product manager: djay Pro 6 and DJ.Studio are strong, no generic automix differentiation; validate workflow and willingness to pay. Small-team engineer: three languages already enough, no remote infrastructure until need, no unnecessary test ceremony. Claude Code: deterministic specs and actual test outputs, no silently fake controls. No genuine independent human panel convened; these are adversarial analytical viewpoints.

## Scope and freeze
Prototype: native 2 decks, one mixer approximation, local file import, cue/master, simple manual transitions and shared renderer. MVP: add qualified grid/correction, phrase/passages and basic groove, 30–120min constrained Set Maker, editable chapters and locks, preview/export, persisted projects, simple library/discovery, contextual education. Professional 1.0: qualify 4 decks if advertised, 2–6h stability, MIDI, keylock, one complete documented hardware-inspired profile, performance/rehearsal, robust imports/backup, preferences and accessibility. If four-deck or extended duration fails, label/disable rather than call full release. Advanced: extra mixers, three-/four-deck automatic layering, reference-derived motifs, authorised metadata integrations, optional source separation and mobile. Experimental: neuroscience proxies, learned control recipes, user-study validated personalisation, direct label dataset. No claims of physiological prediction. Windows after macOS qualification. User can build first functional slice while physical calibration and listening research continue; these are release/claim gates, not artificial blockers for implementation.

## Remaining uncertainties
Physical mixer measurements, audio framework and keylock comparison, actual model beat/cue accuracy and timing, authorised corpus and subjective validation, UI usability, scaling/performance, full control inventories, provider agreements/trademark/codec legal review. No benchmark or test status fabricated. Decision register ADR-035–043, evidence registry, validation plan, build phases. Final architecture reconsider only on measurable failure, licence issue, or simpler alternative with comparable results; record ADR. This kit is sufficiently specified to start implementation qualification, not evidence all research questions have definitive empirical answers.
