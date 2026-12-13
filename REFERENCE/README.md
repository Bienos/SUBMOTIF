# Archived reference prototype
Original Studio01.zip preserved byte-for-byte; SHA-256 `4d3d766230edf12d94cf61b7ab0d65b4273601f7cf6b5427929043fb8cc5a26c`. ZIP integrity and presence of HTML, status and validation files checked this session. No runtime tests rerun. Earlier test records are historical, not certification of a professional audio engine. No deployment or production rewrite.

## Original status
# Current state and next focus

Canonical baseline: recovered Studio01-SetMaker archive, whose HTML was byte-identical to the separate standalone HTML. No separate versions are included. Earlier consolidated archive research/specification paths were compared: missing files under research were old prompt/state snapshots, not distinct research papers. Existing research and design documentation are preserved, with one updated research chapter. The separately hosted Clubmix site could not be accessed for source comparison and was not deployed/modified.

| Capability | Current status |
|---|---|
| Interface | Working browser reference with booth, equipment, library, discovery, lab, Set maker, academy, review. Prior screenshots are historical. |
| Set generation | Working local passage/track search, constraints, energy/pulse/bands, alternate routes, previews, locks, JSON and WAV. Uses heuristic beam search, not a trained neural recommendation model. |
| Set sections | Integrated range editor and seven-role suggested journey; persisted role labels and target parameters; no independent freeform resizing or section-only regeneration yet. |
| Audio | Web Audio and separate two-band renderer; fixed 4/4, confirmed tempo/cue, pitch affected by rate; no measured hardware equivalence or native key lock. |
| Backend | Added Python local-only server and SQLite named-project save/list/open API; metadata only, no production authentication, cloud or distributed worker. |
| Research | Existing consolidated research and source index, neuroscience evidence, architecture, DSP specs, UX specs, and new reference-mix/research plan. No new licensed reference audio analyzed. |
| Integrations | Local audio working; commercial music streaming not connected, no provider rights assumed. |

Next focus: make the Set Maker a first-class arrangement editor with a section timeline, scoped regeneration, reliable automatic track analysis, transition auditions, reference-set corpus and user feedback. Retain booth, library, academy and review as integrated workspaces. Follow research/neuroacoustics/SET_DESIGNER_RESEARCH.md. Do not create alternative product builds.

Verification: see `state/CANONICAL_VALIDATION.txt`. Browser-to-local-server flow and real device output remain unverified. New role labels and project UI are partly English in Polish mode.

## Advanced research and booth audit (12 December)
`research/neuroacoustics/ADVANCED_SET_MAKER.md` adds source-linked evidence, passage/edge/section architecture, recent Raveform corpus, competitor update, engineering and release gates. It is a proposed next implementation plan, not shipped functionality. The existing application code is unchanged. `verification/set_maker/booth_audit.py` provides a reproducible Chromium integration audit, results in `state/BOOTH_AUDIT.txt`. All 14 Node engine tests and the existing audio browser smoke test also passed on this checkout. Alternate mixer faces remain visual-only and no real audio device has been measured. Treat these as development blockers.

## Deeper implementation research (12 December)
`research/neuroacoustics/IMPLEMENTATION_BLUEPRINT.md` is the detailed next engineering specification, extending the advanced research and superseding conflicting proposed details. The current application is unchanged. `verification/passage_lab/` contains four passing synthetic falsification tests for coherent/anticorrelated mixing, stereo power and passage pruning; see RESULTS.txt. They demonstrate failure modes, not validated techno set quality or professional hardware equivalence. No external audio corpus acquired or analysed. Prior runtime limitations remain.

## Original validation record
Current continuation, 12 December 2026
PASS 14 existing Node engine tests (engine unchanged); 14 reference DSP and 10 reference planner Python tests; package schema/dependency validation.
PASS Chromium via Playwright set_content: application startup, English selection, 60-minute preset, named section range edit, suggested journey, matching all 16 slots, persisted role labels. No page errors during tested path.
PASS SQLite project validation and persistence roundtrip (backend/test_server.py); JavaScript syntax check. No browser-to-server end-to-end test: browser blocked loopback navigation in this environment. No physical audio or hardware fidelity tests. The new role labels and project UI have partial translation; English is the primary language for the additions.
Previous test evidence in FINAL_VALIDATION.txt applies to recovered baseline, not all current changes. No hosted deployment, commercial streaming, real-audience experiment or reference audio analysis was performed.
