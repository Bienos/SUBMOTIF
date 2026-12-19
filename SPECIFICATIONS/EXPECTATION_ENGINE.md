# Expectation Engine — modelling the listener's expectations across a mix
Status: **revision 3**, 19 Dec 2026. E1–E5 (version 1) and the version 2 items implemented, not fully verified (ADR-099 and ADR-103–107 list the differences from this spec). Builds on ADR-051 (analysis v2 and musical
models), ADR-052 (layering), JOURNEY_ENGINE.md, R37 "Neuroscience synthesis" and PRIOR_RESEARCH_SYNTHESIS (R28).
Revision 2 (owner): a smaller first version, product framing, more user control, live use first.
Revision 3 (owner): the feature is called **Anticipation**. The Booth suggests the best entry moment, shows the
lane on the deck waveforms and suggests the next track.
Names are provisional, like the brand.

## 1. Product framing
**Feature name:** *Anticipation*. Its surfaces are the **Anticipation view** (Set screen) and **Anticipation in
the Booth**. The engine underneath is still called the Expectation Engine internally (`expectation.rs`).

**One-line pitch:** *See where your set holds the room and where it surprises, and shape it.*

**The story.** DJ software tells you BPM, key and energy. None of those say what a DJ actually works with: what the
room has been hearing, how long a groove has been running, and whether the next change will land as a payoff or as
a jolt. SUBMOTIF models that as the set goes on: what has been heard, what is expected next, and how surprising
each moment is. You see it live while you play and across a whole planned set, you hear any moment in one click,
and you draw the shape you want.

**What is honestly new.** The research on musical expectation and groove is decades old. What's new is applying it
in a DJ tool: a **running model over the whole mix**, live and planned, that you can **see, hear and edit**. Before
calling it "the first" in marketing, check the nearest products (R38: djay TrackSense, DJ.Studio).

**Onboarding (three screens, ADR-058 getting-started):**
1. "This line is the model's estimate of how surprising each moment is, given what came before."
2. "Click anywhere to hear it." Plays from 8 bars before the point.
3. "Drag the line to the shape you want. The Set Maker will try to follow it, and you hear the result before you
   accept."

### Claims we make and claims we never make
| We say | We never say |
|---|---|
| "a model of musical expectation", "estimated surprise", "how predictable this passage is" | dopamine, chills, brainwaves, "your brain on this set", "proven to make people dance" |
| "inspired by music-cognition research on expectation and groove" | "neuroscience-validated", "scientifically optimal" |
| "the model expects this change to land on the phrase" | any medical, physiological or emotional prediction about a person |

Values always carry "model estimate". The engine abstains (returns unknown) on low-confidence analysis.

## 2. Research basis (add to RESEARCH/EVIDENCE_REGISTRY.csv and re-check each source before citing it in the product)
| Idea | Source to verify | How we use it | Limit |
|---|---|---|---|
| Expectation has phases: tension before an event, then a reaction | Huron, *Sweet Anticipation* (2006) | Tension before a change, and whether it lands where predicted | Theory, not a constant |
| Information content and entropy from variable-order statistical models | Pearce, IDyOM (2005; 2018 review) | Surprise = −log p(next given heard); uncertainty = entropy of the prediction | Symbolic melody; our audio tokens are a proxy |
| Enjoyment depends on how surprise and uncertainty interact | Cheung et al., *Current Biology* (2019) | Two dimensions (surprise × uncertainty) instead of one "energy" number | Lab chord sequences; inspiration only |
| Groove follows an inverted U against syncopation | Witek et al., *PLoS ONE* (2014) | Context for groove density | Short drum patterns |
| Liking follows an inverted U against predictability | Gold et al. (2019) | Saturation is shown, never penalised blindly | Lab stimuli |
| Repetition is valuable in hypnotic styles | R30, R37 synthesis | Hypnotic shape targets low surprise | No universal optimum |

## 3. Model (`host/src/expectation.rs`, pure Rust, deterministic, never on the audio thread)
The core consumes **a stream of bars**. Each bar carries the analysis v2 features: 16-step low and high accent
patterns, syncopation, onsets per beat, 24 Bark bands, chroma, loudness and kick-on. The core doesn't care where
the bars come from, so the same model serves three sources:

| Source | Used by | How the bar stream is built |
|---|---|---|
| **Live** | Anticipation in the Booth | From deck telemetry: positions, faders, EQ and crossfader. on-air decks' per-bar features are mixed with their current gains (Bark power summed, union of accent patterns) |
| **Estimated** | Set Maker | The same mixing along the planned schedule, with the recipe's gain and EQ phases |
| **Rendered** | Anticipation view | The analyser run on the rendered WAV of an accepted revision, keyed by the immutable render plan hash |

When the rendered and estimated maps disagree, the rendered one wins and the gap is shown.

**Tokens per bar, on four separate streams:**
- rhythm: the binarised low and high step patterns (a 32-bit token)
- timbre: the Bark profile, vector-quantised against a codebook built from the crate
- harmony: the strongest chroma class plus the mode
- density: the onsets-per-beat bin

**Prediction (IDyOM-inspired).** Per stream, a PPM model of order 0–4, with a short memory (about 2 phrases) and a
long one (the set so far). Continuous features use running Gaussian predictors. Per bar and stream:
- `ic` = −log₂ p(observed) → **surprise**
- `h` = entropy of the prediction → **uncertainty**

Streams are combined with documented starting weights (rhythm 0.4, timbre 0.3, density 0.2, harmony 0.1). The
user can change these (§5), and the per-stream values are kept for explanations.

**Saturation.** How long the current rhythm and timbre token class has dominated, weighted by exposure. Shown,
never a penalty by default.

**Release.** It reuses `tension_curve` and `release_bars`. A surprise peak after rising tension, on an 8- or
16-bar boundary, is "on time"; otherwise "early" or "late".

## 4. Version 1 scope
### 4.1 Anticipation in the Booth (built first)
Three parts, all advisory: Anticipation never moves a fader, never starts a deck and never touches the master.
The whole feature can be switched off.

**a. Lane on the deck waveforms.** A thin lane under each deck's scrolling waveform shows the model's surprise
(line) and saturation (shading) for the coming bars:
- For the deck on air, it shows the live stream from the current mix.
- For a cued deck, it shows the prediction *if it entered at the suggested bar*.

Phrase boundaries are ticked. Colours follow the design system's deck colours, so there is no extra panel and no
new screen space.

**b. Best moment.** For the cued deck, a single **suggested entry bar** is marked on both waveforms, with a
countdown in bars and beats ("enter in 6.3"). The choice rules:
- The candidates are the next three 8-bar phrase boundaries of the playing track, each paired with the cued deck's
  phrase-aligned cue.
- The model scores each candidate:
  1. The release lands on time (§3).
  2. Predicted surprise is closest to the target: the drawn line when a set is loaded; otherwise the chosen intent
     (below).
  3. The existing junction risks (masking and groove fit, ADR-051) are low.
- The best candidate is marked. The others show as faint ticks, so the DJ can still choose.

The suggestion is recomputed at each bar boundary; it moves only when the DJ moves the cue or the mix changes.
When no candidate is good enough (all risks high, or the analysis is missing), it says so instead of suggesting.

**c. Next track.** A short list (5 by default) beside the crate, ranked for **right now**:
- First, the existing hard filters: tempo reachable, grid qualified, key relation within the user's setting,
  not already played.
- Then each candidate is scored by its predicted surprise and junction risk at its best entry moment, against
  the intent.
- **Intent** is a three-way switch: *keep it rolling* (low surprise, saturation allowed), *lift* (a clear surprise on
  the phrase), *reset* (a high surprise and lower density). When a set is loaded, the drawn line sets the intent.
- Each row shows one reason ("similar groove, brighter top end, lands on the phrase in 14 bars").
  Clicking a row loads the track to a free deck at the suggested cue, after the same confirmation used for
  loading today.

How it runs: the host recomputes at each bar boundary from telemetry and precomputed per-track features. Ranking a
crate of 100–300 tracks is bar-rate arithmetic on a background thread, never in the audio callback. Results older
than one bar are dropped. Tracks without analysis v2 are listed as "not analysed", never ranked.

### 4.2 Anticipation view (Set screen; replaces `DevelopmentChart.tsx`)
Lanes for surprise, uncertainty, saturation and tension, with release markers, over the rendered mix of the
accepted revision. Click any point to play from 8 bars before it. Hovering explains the cause per stream. Before a
render exists, the estimated map is shown with a dashed line and labelled "estimate".

### 4.3 Drawing the shape (Set Maker brief and Journey Engine)
The user draws a **target line** for surprise and, optionally, uncertainty, directly on the Anticipation view: drag points, or
start from a preset shape (hypnotic, journey, exploratory, warm-up). The presets are only starting points.
Internally the line becomes per-chapter corridors (JOURNEY_ENGINE.md), and the planner adds the corridor distance
to the journey penalty, as it already does for the novelty target (ADR-051). After that, nothing changes: propose,
validate independently, render, audition, accept. Locks are respected, and a drawn line never changes locked
sections.

### Deferred to version 2 (designs kept from revision 1)
- Transition **reveal timing** (early, on the phrase, after a build) with A/B renders
- **Refresh layers** when saturation runs long
- **"Surprise it well"** discovery mode
- Per-track map in the Library inspector (the Booth lane computes per-track maps internally in v1; the inspector view comes later)
- Learn lessons on expectation

## 5. User control (applies to everything above)
- **Influence slider** per project: 0 (off; the map is shown but the planner ignores it) to 1. Default 0.5. At 0
  the planner output is identical to today's (tested).
- **Stream weights:** advanced settings let the user turn streams down or off, e.g. ignore harmony for percussive
  techno.
- **Why panel:** every planner choice the model influenced lists the model's numbers, the stream behind them, and
  what the second-best option would have scored. "Use the other one" swaps it as a normal proposal.
- **Locks and painted ranges:** a range of the drawn line can be pinned. Regenerating elsewhere never changes it.
- **Disagree button** on the Anticipation view: "this moment felt more or less surprising than shown". The feedback is stored
  locally as preference observations (A5 infrastructure). It is not used for learning in v1, but it is kept for
  calibration.

## 6. Data and contracts
- `ExpectationMap(source: live|estimated|rendered, key: render_plan_hash|session_id, analyser_version,
  model_version, bars[], per_stream{ic,h}[], surprise[], uncertainty[], saturation[], tension[], releases[],
  confidence[])`. Rendered maps are stored as content-addressed blobs linked to the revision.
- `Brief.expectation_target { points: [(set_fraction, surprise, uncertainty?)], pinned_ranges, influence }`
  (serde default: none, so existing projects are unchanged).
- `ExpectationSettings { stream_weights }` per project.
- IPC: `booth_anticipation()` (per-deck lanes, suggested entry bar and countdown, ranked next tracks with reasons), `set_booth_intent(keep|lift|reset)`, `get_expectation_map(revision)`,
  `estimate_expectation(brief)`, `record_expectation_feedback(...)`. Inputs are validated like the other commands.

## 7. Verification (one focused test per behaviour, plus the smoke)
Can be verified here, with synthetic fixtures:
1. A pattern repeated for 32 bars, then a new pattern: surprise peaks at the change, then falls as the new pattern
   repeats. Saturation rises while it repeats.
2. Random-pattern bars produce higher uncertainty than a fixed loop.
3. Determinism: the same plan gives an identical map.
4. Booth: with scripted decks, a live snapshot matches the estimated stream for the same positions and gains. The
   suggested entry bar is on a phrase boundary and moves when the cue moves. With *lift*, the next-track list puts a
   contrasting fixture track above a near-duplicate, and with *keep it rolling* the order reverses. Missing analysis
   gives "no suggestion", not a guess.
5. Influence 0 gives a plan identical to the existing planner. A hypnotic shape chooses lower-surprise material
   than an exploratory one.
6. Pinned ranges survive regenerating elsewhere.
7. Estimated against rendered agreement on fixture sets: report the actual value; don't choose a threshold
   after seeing it.
8. App smoke: the waveform lanes, the countdown and the next-track list show in the Booth, and the Anticipation view renders for an accepted revision.

Not verifiable here (*implemented, not fully verified*): whether the model's surprise matches what DJs and
listeners hear, the preset shapes and the stream weights. R41 blind listening comparisons are desirable before
any "better sets" claim. They don't block implementation.

## 8. Build order
| Step | Work | Depends on |
|---|---|---|
| E1 | `expectation.rs` core: tokenisers, PPM and Gaussian predictors, surprise, uncertainty, saturation, release; tests 1–3 | analysis v2 |
| E2 | Live bar stream from deck telemetry; waveform lanes, best moment with countdown, next-track list with intent switch; test 4, smoke | E1 |
| E3 | Estimated stream along a schedule; rendered `mix_analysis` job; Anticipation view with click-to-hear and why; test 7, smoke | E1 |
| E4 | Drawn target line, presets, influence slider, pinned ranges, planner penalty; tests 5–6 | E3 |
| E5 | Stream weights, why panel with second-best swap, disagree feedback | E4 |
| v2 | Reveal timing, refresh layers, discovery mode, inspector map, Learn lessons | E4 |

No new third-party dependencies are expected; PPM and vector quantisation are small and written in-house.
