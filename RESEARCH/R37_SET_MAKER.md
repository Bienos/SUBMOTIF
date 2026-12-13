# R37 — Definitive Set Maker research and decision
13 December 2026 | Specification, not implementation or a benchmark.

## Evidence and competing approaches
Vande Veire & De Bie (2018, E48) demonstrated integrated structural annotation, selection and mixing in drum and bass. Their genre-specific results do not generalise automatically to techno. Kim et al. mix-to-track alignment (E49) offers empirical cue/tempo data, mainly house/trance; reconstructed transitions are not ground truth for physical control movements. Cue estimation (E50) distinguishes intrinsic cue suitability and inter-track suitability. Differentiable EQ/fader generation (E51) demonstrates learned recipes but does not establish their superiority for personalised, equipment-constrained techno. No new audio corpus was downloaded or listened to in this pass.

| Method | Benefit | Limitation | Decision |
|---|---|---|---|
| Greedy best next track | Fast, transparent | Dead ends, no section coherence | Baseline only |
| DP on fixed layered graph | Exact within finite state | History, duration, deck resources explode state | Small oracle |
| Beam search | Bounded memory/time; maintains alternatives | Approximate, pruning can lose feasible paths | Default global planner |
| CP-SAT / MIP | Explicit scheduling, locks, feasible/optimal status | Nonlinear audio scoring needs precomputed candidates; integerisation | Optional restricted repair/scheduling |
| Evolutionary | Flexible objective | Many costly evaluations, poor guarantees | Defer |
| Reinforcement learning | Potential sequential adaptation | Reward misspecification, data and simulation burden | Research only |
| Receding horizon | Supports changing live context | Can sacrifice long-term destinations | Later, with protected anchor horizon |

CP-SAT supports integer constraints and optional intervals (E52); use for restricted resource repair only if beam search is insufficient. OR-Tools Apache-2.0 candidate (E53). Start exact vector search over a filtered crate, then HNSW (Apache-2.0, E54) when measured retrieval latency warrants it. ANN is a candidate generator, never an arbiter of feasibility. General audio embeddings may conflate musical role and mastering. R36 descriptors suffice for baseline.

## Formal problem
Given asset versions A, passages P, equipment profile H, user intent U, duration D, locked objects L, and revisions R, choose events x=(asset, source interval, cue, deck, output interval, tempo map, role), and automation a. A directed transition edge e=(outgoing state, incoming passage, both cue IDs, tempo transformation, overlap, technique, automation, profile, dependencies). Same track pair can have many valid edges and asymmetric scores. State contains active layers, source exit options, deck occupancy including load/cue prep, shared resources and effect tails, current tempo/phase, section, elapsed frames, recent motifs/artists/recordings, remaining anchors, accumulated risk, chosen edge references. A set is an arrangement of overlapping events, not a permutation.

Hard constraints: valid and accessible exact asset; rights check for intended operation; source bounds; positive duration; grid confidence or verified anchors for sync; valid rate/pitch for chosen deck; no double occupancy of deck including preparation; no unsupported automation; capacity of shared filters/sends/effects and mutually compatible states; protected object equality and dependencies; requested duration window; mandatory anchors; headroom and no invalid samples on rendered qualification; no unapproved asset repetition. Unknown metadata not necessarily hard failure; unknown sync data blocks autonomous beatmatched recipes, manual option permitted. Never weaken locks or rights for a better score.

Feasible plans compared by Pareto dimensions: selection fit, transition musicality, journey coherence/goal attainment, personalised preference, useful discovery, manual workload, uncertainty, technical risk. Technical clipping/invalid controls are rejection gates, not offsets by artistic scores. Initial ranking of feasible alternatives uses user-controllable scalar weights over robust normalized metrics and worst-section penalty; report components and reasons. Avoid double-counting correlated features, e.g. bass energy and loudness; calibrate by feature family and separate physical measures from preference. No universal weight, fixed energy trajectory or claim of predicting dopamine/chills. Reference tracks and past user choices are optional priors, not commands.

Let project output frames be integers at explicit project rate; durable time and source frames are distinct. For serial transitions D=sum(playback durations)−sum(overlaps); with multilayering compute actual bounding timeline and active intervals, not a sum of all pair overlaps. For varying rates integrate source cursor rate; derive duration from time map, including loops and pre-roll/tail policy. R35 renderer is sole authority.

## Retrieval, evaluation and search
1. Snapshot exact project revision, rights, asset/grid revisions, equipment profile and preference version. Parse artistic brief into typed constraints and soft corridors. If contradictory, return conflicts, not hallucinated plan.
2. Filter available, permitted tracks; rank by tempo feasibility, role, preferred groove/texture and project fit. Diversify across candidates while retaining locks. User crate first; catalogue-only candidates are discovery leads, not renderable.
3. For each selected asset retain diverse cue/passage variants (R36 12–32 indexed passages, 2–4 nonredundant options per role); lazily expand. Use cheap whole-track features only to narrow search. For each relevant directed pair estimate phase alignment, phrase mapping, time stretch, bass dominance, masking risk, rhythmic reinforcement/complementarity, local tonal conflict, uncertainty. Unknown features produce abstention or penalty, never zero-as-fact.
4. Generate recipe options (see SPECIFICATIONS/TRANSITION_ENGINE.md); validate against exact profile. Cheap proxy scoring yields candidate edges, NOT proof of audio quality. Cache edge inputs by content + full context signature. Retain several per exit state/role; diversity in beam by tempo/section/time bucket and exit option.
5. Allocate sections with flexible time windows, anchor destinations and musical corridors. Forward beam search with lower/upper reachable time bounds and anchor reachability pruning. For short segments allow exact oracle on small graph. Use precomputed edge scores, admissible duration bounds; no claim optimal. Preserve best feasible anytime candidate; deadline/cancel returns partial or no solution with explicit status.
6. Render promising unique edges with shared DSP, using sufficient pre-roll or compatible checkpoint. Evaluate actual stereo output, active layers and preceding state. Reject invalid plans; update scores and search again. Render critical edges and finally full arrangement before verified status. Window-only previews remain partial until tested in true context. Never render all pairwise possibilities.
7. Optional local repair/CP-SAT on shortlisted intervals/resources, quantized to candidate output frames; avoid large global MIP. Revalidate exact schedule and DSP afterwards. Rank 2–3 distinct feasible alternatives (continuity, development, exploration) rather than minor permutations. Preview, compare, accept revision atomically. Export only after rights and missing-source checks.

### Research pseudocode (not production code)
```
plan(snapshot, brief, deadline):
  constraints = compile_and_validate(snapshot, brief)
  pool = retrieve_authorised_assets(constraints)
  corridors = design_sections(constraints, pool)
  beam = [initial_state(constraints)]
  best = None
  while beam and time_remaining(deadline):
    proposed = []
    for state in beam:
      for passage in retrieve_diverse_passages(state, pool):
        for recipe in lazy_recipe_options(state, passage):
          edge = make_edge(state, passage, recipe)
          if not feasible_and_reachable(edge, constraints): continue
          proposed.append(advance(state, edge))
    beam = diversified_top_B(proposed)
    best = retain_best_complete_feasible(best, beam)
    if done_or_no_improvement(): break
  if best is None: return NO_SOLUTION_WITHIN_BUDGET, diagnostic
  for candidate in shortlist(best, beam):
    render_critical_edges(candidate, full_context=True)
    repair_or_reject_on_failures(candidate)
  return validated_alternatives_or_unverified_partial()
```
`no solution within budget` is not proof of mathematical infeasibility. Deadline includes rendering queue; cancel at safe job boundaries. Fixed seed and stable tie-break by asset/cue/recipe IDs; record version, input hash and budgets. Preview must distinguish estimated, rendered-window, full-render-verified, human-approved.

## Complexity and budgets
For N recordings with P=24 passages and K=32 candidate successors, all directed passage pairs scale O((NP)^2). At 10k this is ~57.6 billion pairs. Sparse graph NPK=7.68m candidate edges; at assumed 128 bytes/edge ~983 MB even before overhead. At 100k ~9.83 GB, so cache only project-relevant neighborhoods, LRU and bounded storage. Exact 64-dimensional retrieval over 240k passages is 15.36m scalar dimensions per query; batch filtered subset, profile before ANN. Beam expansion O(H B K C) with H decisions, B beam width, K candidate successors and C recipes, excluding retrieval, state cloning and render. H=30, B=24, K=16, C=3 gives 34,560 proxy evaluations; render only top 2–4 variants of each chosen edge, deduplicate. A 32-bar 140 BPM transition is ~54.86 s; 40 previews at 10× realtime take ~219 s serial, not interactive. Use 8-bar diagnostic windows first (13.7s at 140), queue full context checks, display provisional result. Proposed first budgets: 100–300 crate tracks, 12–24 beam width, 16 candidates, 2–3 recipes, expand on failure; 5s first estimated plan, 30s expanded search on qualified reference machine; no promise full rendering in 5s. Cancellation <1s outside bounded native chunks, keep last accepted revision. R40 defines measurement. These are arithmetic estimates and hypotheses, not benchmark results.

## Neuroscience synthesis
Use psychoacoustic evidence to identify possible masking, loudness jumps, timing ambiguity, spectral interference and distinguish continuity vs novelty. Groove, movement, anticipation and reward research supports investigating contextual features, not predicting a physiological response from a track. Model tension/novelty/recurrence as interpretable proxies; evaluate against simpler genre-aware baseline. Keep raw measured features separate from model predictions. Do not prescribe universal optimal frequencies, peak cadence or dopamine score. Do not assume repetition is bad; user specifies hypnotic persistence vs exploration. Evaluate on whole mixes and preference, not solely correlation with descriptors.

## Failure-first and validation
Wrong version -> block exact render, offer relink/alternative. Uncertain grid -> require user correction for quantized recipe. Invalid shared filter -> schedule or switch recipe. Deadline -> provisional partial status. Saturated beam -> broaden K/B or exit options. No anchors reachable -> identify blocking lock/time/resource; never silently change scope. Audio risk -> try rate/phase/bass exchange variants; disclose remaining risks. Render state differs -> invalidate and replay history. Three-deck overload -> reserve prep deck or reduce layers. Personalisation uncertain -> default project intent. R41 test plan includes greedy, BPM, harmonic, similarity, random and human baselines; blind matched-loudness listening and chronological preference splits. No model or audio experiments run here.
