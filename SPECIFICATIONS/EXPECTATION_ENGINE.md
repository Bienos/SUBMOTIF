# Expectation Engine — modelling the listener's expectations across a whole mix
Status: **proposed design**, 19 Dec 2026. Nothing here is implemented yet. Builds on ADR-051 (analysis v2 and
musical models), ADR-052 (layering), JOURNEY_ENGINE.md, R37 "Neuroscience synthesis" and PRIOR_RESEARCH_SYNTHESIS
(R28 tension/reward). Working names; brand provisional.

## 1. What is new, stated honestly
SUBMOTIF already scores tracks and junctions: masking, groove fit, tension, anticipation, novelty and familiarity
(`host/src/models.rs`). Each of those looks at **a track** or **a pair of tracks**. None of them models what the
listener has heard **so far**, and none of them runs on **the mix the listener actually hears**, with blends,
EQ and layers.

The Expectation Engine adds both:

1. **A running listener-state model.** It is a computational model of expectation in the spirit of music-cognition
   research (statistical learning, predictive processing, IDyOM-style information content). It keeps memories of
   rhythm, timbre, harmony and density at several time scales: bar, phrase, chapter and whole set. It estimates
   per bar:
   - **Surprise:** how unexpected this bar is, given everything heard before.
   - **Uncertainty:** how open the next bar is. Is the music predictable, or could anything happen?
   - **Saturation:** how long the current groove or sound has dominated, and how much it has been heard.
   - **Resolution:** whether tension that has built up is released on an expected position.
2. **The model runs on the rendered mix.** The offline renderer already uses the same DSP core as the live
   engine (ARCHITECTURE.md). We analyse its output, so a blend, a cut EQ, a layer or a filter sweep changes the
   map exactly as it changes what is heard.

The science is not new. Expectation, surprise and groove have been studied for decades. What we believe is new
is the use: a DJ tool that **makes the listener's expectations across a whole multi-hour mix visible and
editable**, and that lets you design where a set settles and where it surprises. Before any "first" claim in
marketing, run the competitor check (R38 lists djay TrackSense and DJ.Studio as the nearest products).

### Claims we make and claims we never make
| We say | We never say |
|---|---|
| "a model of musical expectation", "estimated surprise", "how predictable this passage is" | dopamine, chills, brainwaves, "your brain on this set", "proven to make people dance" |
| "inspired by music-cognition research on expectation and groove" | "neuroscience-validated", "scientifically optimal" |
| "the model thinks this reveal lands on the phrase" | any medical, physiological or emotional prediction about a person |

UI values always carry "model estimate". The engine abstains (returns unknown) when the analysis is low
confidence, as `models.rs` already does.

## 2. Research basis (add to RESEARCH/EVIDENCE_REGISTRY.csv and re-check each source before citing it in the product)
| Idea | Source to verify | How we use it | Limit |
|---|---|---|---|
| Expectation has phases: imagination, tension, prediction, reaction, appraisal | Huron, *Sweet Anticipation* (2006) | Tension before a change, and whether the change lands where it was predicted | Theory, not a measured constant |
| Information content and entropy from variable-order statistical models | Pearce, IDyOM (2005; 2018 review) | Surprise = −log p(next event given what was heard); uncertainty = entropy of the prediction | Built for symbolic melody; our audio tokens are a proxy |
| Enjoyment depends on how surprise and uncertainty interact | Cheung et al., *Current Biology* (2019) | Two-dimensional target (surprise × uncertainty) instead of one "energy" number | Chord sequences in a lab, not clubs. Inspiration only |
| Groove follows an inverted U against syncopation | Witek et al., *PLoS ONE* (2014) | Groove-density corridor per chapter | Short drum patterns; genre-specific |
| Liking follows an inverted U against predictability | Gold et al. (2019) | Saturation and novelty corridors, not penalties | Lab stimuli |
| Repetition can be valued (hypnosis, entrainment as a musical idea) | R30, R37 synthesis | Hypnotic presets target low surprise; repetition is never penalised blindly | No universal optimum |

Each line is a hypothesis for a computational model, not a finding about any listener.

## 3. Model (`host/src/expectation.rs`, pure Rust, deterministic, off the audio thread)
**Input, per bar of rendered mix:** the analysis v2 features the analyser already produces: 16-step low and high
accent patterns, syncopation, onsets per beat, 24 Bark bands, chroma, loudness and kick-on. The analyser runs
unchanged on the rendered WAV. A new `mix_analysis` job is keyed by the immutable render plan hash, so a revision
always maps to exactly one map.

**Tokens.** Each bar becomes discrete symbols on four separate streams:
- rhythm: the binarised low and high step patterns (a 32-bit token)
- timbre: the Bark profile, vector-quantised against a codebook learned per set
- harmony: the strongest chroma class plus the mode
- density: the onsets-per-beat bin

**Prediction (IDyOM-inspired).** Per stream, a PPM (prediction by partial matching) model of order 0–4 over the bar
tokens. Its memory has two decay rates, a short one (about 2 phrases) and a long one (the whole set). Continuous
features use running Gaussian predictors with the same two memories. Per bar and stream:
- `ic` = −log₂ p(observed token) → **surprise**
- `h` = entropy of the predictive distribution → **uncertainty**

Streams are combined with documented weights (rhythm 0.4, timbre 0.3, density 0.2, harmony 0.1). These are starting
values, to be calibrated later, and the per-stream values are kept so explanations can name the cause.

**Saturation.** An exposure-weighted dwell time of the current rhythm and timbre token class, normalised by the
chapter's target. It is a model of "has this been going for a long time", not of fatigue.

**Resolution.** It reuses `tension_curve` and `release_bars`. A release is "on time" when its surprise peak falls on
an 8- or 16-bar boundary after rising tension, and "early" or "late" when it doesn't.

**Fast estimate without rendering.** The planner can't render every candidate. It builds an approximate bar stream
by interleaving the source tracks' per-bar features along the schedule. In overlaps it mixes Bark power and takes
the union of the accent patterns, weighted by the recipe's gain and EQ phases. The rendered map confirms the top
proposals (two-stage, like the existing estimated → rendered transition preview). When the estimate and the
render disagree, the render wins, and the gap is shown.

## 4. How it is used in the app
### 4.1 Expectation Map (Set screen; extends `DevelopmentChart.tsx`)
A timeline with lanes for surprise, uncertainty, saturation and tension, with release markers. Clicking any point
plays the rendered mix from 8 bars before it. Hovering explains the cause: "Surprise: a new hi-hat pattern enters
(rhythm stream); uncertainty was low, so it stands out." This view is how a DJ **explores** a set: you see where
it holds the listener and where it opens up, and you hear why.

### 4.2 Designing the arc (Set Maker brief and Journey Engine)
Chapters get corridors on two new dimensions, `surprise` and `uncertainty`, next to the existing drive, density,
tension and novelty (JOURNEY_ENGINE.md already allows feature corridors). The presets are editable shapes, not
fixed laws:
- **Hypnotic:** low surprise, low uncertainty, one small surprise every 32–64 bars, saturation allowed high
- **Journey:** uncertainty rises before each chapter peak, then a high-surprise release on the phrase
- **Exploratory:** uncertainty kept medium-high, surprise varied, saturation kept low
- **Warm-up:** low surprise, slowly rising uncertainty

The planner adds the corridor distance to the journey penalty, the same way it already adds the novelty target
(ADR-051). After that, nothing changes: it proposes, validates independently, renders for audition, and
applies only when the user accepts. Locks are respected.

### 4.3 Transitions: designing the reveal
A new transition parameter, **reveal timing**, controls when the incoming track's defining element (its bass, its
lead hat pattern, or its motif) becomes audible. The options are "early blend", "on the phrase" and "held back
until after a build". The engine predicts the surprise curve for each variant across the overlap. The Transition
lab renders the two most different variants side by side ("reveal on bar 1" against "reveal on bar 17"), so the
user hears the difference the model claims. Implemented as EQ/fader automation offsets inside the existing recipes
in `transitions.rs`. No new DSP.

### 4.4 Layers that refresh (extends `layering.rs`)
When saturation stays high longer than the chapter allows, the layering pass considers a **refresh layer**: a
percussion or texture passage that raises uncertainty without a large surprise, and that passes the existing
complement and risk gates (critical-band masking, density, key). The reverse also applies: a hypnotic chapter
rejects layers that add surprise.

### 4.5 Discovery: "surprise it well" (extends `retrieval.rs`)
A new discovery mode ranks candidates by how much expected surprise they would add **at this point of this set**,
within the chapter's corridor. It is not novelty against the whole library. It answers "what would move this set
on without breaking it".

### 4.6 Library inspector: how a track is built
The same model runs over a single track (its own map, with no set context). It shows where the producer builds
expectation and where they pay it off, which makes cue and entry choices faster: "the track's biggest reveal is at
bar 97; entering at bar 65 keeps it intact."

### 4.7 Booth lens (later)
In live play, a small meter shows saturation of the current groove and the predicted surprise of each loaded deck's
cue now versus in 8 or 16 bars. It runs on the host from precomputed per-bar features and deck telemetry, never in
the audio callback. It is advisory and never touches the master.

### 4.8 Learn
Add A/B lessons (ADR-057 infrastructure) built from the user's library: "same transition, two reveal timings",
"hypnotic vs exploratory chapter", "a refresh layer vs none". The goal is to teach expectation as a craft skill.

## 5. Data and contracts
- `MixAnalysis(render_plan_hash, analyser_version, model_version, bars[], streams{ic,h}[], saturation[], tension[],
  releases[], confidence[])`. It is stored as a content-addressed blob, linked to the immutable revision, and
  recomputed when the model version changes.
- `Brief.chapters[].corridors.surprise|uncertainty` (serde default: none, so existing projects are unchanged).
- `TransitionRecipe.reveal: Early|Phrase|AfterBuild` (default `Phrase` reproduces today's behaviour).
- IPC: `get_expectation_map(revision)`, `predict_reveal(junction)`; inputs are validated like the other commands.

## 6. Verification plan (one focused test per behaviour, plus the smoke)
Can be verified here, with synthetic fixtures:
1. A pattern repeated for 32 bars, then a new pattern: surprise peaks at the change, then falls as the new pattern
   repeats. Saturation rises while it repeats.
2. Random-pattern bars produce higher uncertainty than a fixed loop.
3. Determinism: the same render plan gives an identical map (hash).
4. The fast estimate correlates with the rendered map on fixture sets. Report the actual value; don't choose a
   threshold after seeing it.
5. A planner with a hypnotic corridor chooses lower-surprise material than one with an exploratory corridor (an
   oracle test like `novelty_pacing_steers_material_choice`).
6. Reveal timing moves the predicted surprise peak to the chosen bar, and the rendered audio differs.
7. App smoke: the Expectation Map renders for an accepted revision.

Not verifiable here (label as *implemented, not fully verified*): whether the model's surprise matches what DJs
and listeners hear, the corridor presets, and the stream weights. R41 listening comparisons (blind, loudness
matched, against the existing planner without this engine) are desirable before any marketing claim of better
sets. They don't block implementation.

## 7. Build order (dependency-driven)
| Step | Work | Depends on |
|---|---|---|
| E1 | `mix_analysis` job: analyse the rendered WAV, keyed by plan hash | renderer, analyser v2 |
| E2 | `expectation.rs`: tokenisers, PPM and Gaussian predictors, IC/entropy, saturation, resolution, tests 1–3 | E1 |
| E3 | Expectation Map in the Set screen, with explanations and click-to-audition; smoke test 7 | E2 |
| E4 | Fast schedule-based estimate, test 4 | E2 |
| E5 | Journey corridors and presets, planner penalty, test 5 | E4 |
| E6 | Reveal timing in transitions and the lab A/B, test 6 | E4 |
| E7 | Refresh layers; "surprise it well" discovery; per-track map in the inspector | E5 |
| E8 | Learn lessons; Booth lens | E6, E7 |

No new third-party dependencies are expected; PPM and vector quantisation are small and written in-house.
