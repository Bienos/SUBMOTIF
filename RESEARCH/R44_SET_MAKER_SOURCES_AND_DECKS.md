# R44 — Set Maker: where tracks can come from, how sets are built on 2–4 decks, and what to change
14 December 2026. Builds on R37 (planner), R36 (analysis), JOURNEY_ENGINE, GROOVE_INTELLIGENCE, ADR-045/052/055/061.
Sources were read on the web this session; each claim carries its source and a tag:
**[terms]** official provider terms or developer docs, **[vendor]** vendor documentation or announcement,
**[study]** empirical study, **[paper]** engineering paper, **[practice]** practitioner convention,
**[here]** measured in this repository. Nothing here is legal advice.

## 1. How the Set Maker works today (code as of ADR-068)

### 1.1 Pipeline
```
local files ──import──▶ library (sha256 identity) ──analyser──▶ analysis revision + beat grid
      │                                                         │
      │                                     TrackModel (features.rs): grid, key, per-bar levels,
      │                                     24 Bark bands, 16-step accents, segments, cues, passages,
      │                                     tension curve
      ▼                                                         ▼
 Brief (length, tolerance, crate, anchors, journey, pace, decks, tempo range, seed)
      │  profile::apply  (avoid → exclude, favourites, technique leanings, minimum play)
      ▼
 planner::plan  ── pool: analysed, grid-qualified, not a stem, within ±rate of the master BPM
      │           ── beam search over passage states (§1.2)
      │           ── per junction: transitions::feasibility, then transitions::estimate (§1.3)
      ▼
 complete plans ──▶ distinct alternatives ──▶ build_schedule (decks 1–2, automation, trim, ending)
      │                                         └─▶ layering::add_layers (decks 3–4, §1.4)
      ▼
 schedule::validate (independent) ──▶ learned re-rank (only if hold-out gated) ──▶ shown, nothing applied
      │
 accept ──▶ immutable project revision (compare-and-swap) ──▶ render WAV through the same DSP core
```

### 1.2 Set-level search
A *state* is the sequence so far: (track, entry bar, junction into it). The exit of the playing track is chosen only
when the next track is attached, so several passages of one recording stay open as alternatives (R37 counterexample).
Each round expands every state in the beam with every unused pool track × up to 6 junctions, prunes on hard limits
(set window, an admissible remaining-duration bound, end-anchor reachability), ranks by

`q = mean transition score − 0.15 · worst transition − mean(journey + development + pace terms) + preference bonus − ending cost`

keeps at most two states per (last track, entry bar, elapsed second), and keeps 2/3 of the beam by `q` and 1/3 by
elapsed time (so long-play routes survive). A state is *complete* when the last track's natural end lands in the
window, or — new — when a phrase-aligned fade on the last track does. Options shown are the best complete plans that
differ in ≥ 1/3 of their tracks.

- Journey term: the passage's pool-relative energy (0–1) outside the corridor at its position in the set.
- Development term: novelty against the last three tracks (signature cosine) versus the journey's novelty target,
  + monotony and abrupt-jump penalties.
- Pace term (new): `0.25 · min(1, |ln(bars played / target)|)`.

### 1.3 Pair matching (one junction)
Junction = recipe × exit bar (cue roles exit/release/bridge, outro/breakdown starts; early, middle, late and the
pace-nearest) × entry bar (entry cues) × overlap length. Hard gate first (grid, overlap offered by the recipe, tempo,
bar ranges, breakdown needs an outro/breakdown exit). Then nine risk families in [0, 1], unknown ones omitted and
listed: timing (predicted p95 beat displacement), bass (low-band overlap while both lows open), tonal (Camelot
relation after varispeed), stretch, energy step, structure, masking (Bark-band spreading model with the recipe's EQ
phases), groove (kick-pattern agreement, hi-hat collision, onset density), anticipation (8/16-bar phrase fit,
build-into-kick). Score `1 − (0.8 · mean + 0.2 · worst)`.

### 1.4 How decks are used
| Decks | What plays where | Rules in code |
|---|---|---|
| 2 | Main sequence alternates deck 1 / deck 2; each transition is one recipe's automation (faders, 4-band EQ, shared filter 1 for the filter recipe) | Constant master tempo; at most one full low end except during a blend's gradual low crossfade; overlap headroom keeps the sum near the louder track |
| 3 | + deck 3 for *layers*: a percussion/texture passage of an unused track, low EQ killed, −6 dB, 4-bar fades, 16 or 32 bars | **Solo layer**: inside a stretch where one main track plays alone, ≥ 8 bars after the previous transition, on an 8-bar phrase, ends ≥ 4 bars before the next. **Bridge layer**: 8 bars before a transition to 8 after it, only where the two tracks' upper-percussion patterns differ (cosine < 0.7), must complement both sides. Admission: complement ≥ 0.35 and risk ≤ 0.45, else nothing. Never into the closing fade (new) |
| 4 | Same as 3 with a second layer deck: a bridge and a solo layer may overlap by their fade bars. **Roles (ADR-074)**: percussion layers prefer deck 3, texture and vocal/lead layers deck 4 (other extra deck as fallback); a layer is a played-through passage or a 1/2/4/8-bar loop repeated over the held 16/32 bars | Layers never change the main sequence; the validator checks deck overlap, deck count, control ranges, shared-filter ownership |

## 2. Measured behaviour before and after ADR-068/069 [here]
Probe: `SUBMOTIF_SOAK_PROBE=1 … cargo test --release --test soak -- --ignored` (env `SUBMOTIF_SOAK_PACE`,
`SUBMOTIF_SOAK_JOURNEY`), 40 synthetic fixture tracks of 104–128 bars at 124–130 BPM, beam 24, two alternatives.
Synthetic material: these numbers describe planner behaviour, not musical quality.

| Brief | Code | Tracks | Mean bars played | Transitions |
|---|---|---|---|---|
| 60 min, wave, no pace | before ADR-068 | 32 | ≈40-bar exits | every one Percussion-first 16/32 |
| 60 min, wave, pace 96 | ADR-068 (mean-dB journey) | 33 | 65 | Percussion-first throughout |
| 60 min, **open** journey, pace 96 | ADR-068 | 24 | 85 | — (isolates the cause: the journey term) |
| 60 min, wave, no pace | ADR-068 + 069 | 34 | 63 | Percussion-first, Filter, Bass swap mixed |
| 60 min, wave, pace 112 | ADR-068 + 069 | **23** | **87** | Filter / Percussion-first alternating, Breakdown 8 |
| 30 min, wave, pace 112 | ADR-068 + 069 | 12 | 87 | mixed |
| 10 min, wave, pace 112 | ADR-068 + 069 | 4 | 86 | mixed |
| 2.5 min quick mix (`tests/set_maker.rs`) | ADR-068 | 2 | 48 | ends with an 8-bar fade, renders clean |

Second option vs first (share of tracks in common), same briefs, pace 112: 30 min 92 % → **17 %**, 60 min 96 % →
**58 %** after the diversity passes (ADR-069 §6); planning time for the 60-min brief 5.3 s → 6.4 s (162,676 expansions).

Findings: (1) with the dB-mean journey energy, a 16-bar breakdown pulled a long passage ≈2 dB down, so in a "wave" set
the corridor term outweighed any pace preference; the median bar level fixes it. (2) The pool was never too small for
distinct options (17 of 40 tracks unused): the beam converges on one route, and a second search with a reuse cost
finds a different set.


## 3. Track sources: SoundCloud, Spotify, Beatport and others
Checked 14 Dec 2026 against official developer terms, docs and DJ-vendor manuals. Pages that refused automated reads
(Beatport terms/partner portal, SoundCloud help centre) are listed as unverified, not guessed.

**Finding.** Every major service now streams full tracks into DJ software, but only through partner contracts, and
**no service lets any app record, render or export a mix containing streamed tracks** — rekordbox: "The recording
function cannot be used. This is due to copyright restrictions set by the streaming services." [vendor,
rekordbox.com/en/support/faq/streaming-7]; djay: "Mix recording is disabled while using any streaming service."
[vendor, help.algoriddim.com]. A Set Maker that delivers a rendered hour therefore needs locally owned audio for the
render, whatever it plans with.

| Provider | Search + BPM/key metadata | Full tracks in DJ decks | Analysis / offline / stems | Record or export a mix | How access is obtained |
|---|---|---|---|---|---|
| Beatport (Beatsource merged in 2026) | API v4, partners only (unauthenticated call returns 401) | Advanced tier and up; 17 integrations incl. rekordbox, Serato, Traktor, djay, Engine DJ, DJ.Studio | offline locker 1000 tracks from Professional; stems marketed from Advanced | not for streamed tracks; DJ.Studio's sanctioned route buys the files, then exports | Partner Portal (criteria not public) |
| SoundCloud | public API exposes `bpm`, `key_signature`, `genre`; commercial use case-by-case; registering an app needs Artist Pro | Go+ / DJ plan in partner apps | API terms forbid caching, offline, and AI input "for example … audio source separation" | no | "separate written agreement" for Go+ DJ use |
| Spotify | Web API search, but audio-features/analysis closed to new apps since 27 Nov 2024 (no BPM/key) | Premium, invited partners (rekordbox, Serato, djay, VirtualDJ, Cross DJ, edjing) since 24 Sep 2025 | partners: no offline, no stems, no bulk analysis | no | Partner tier "by invitation"; public Developer Policy forbids mixing and analysis |
| Apple Music | MusicKit metadata (no tempo/key) | "DJ with Apple Music" partners since 25 Mar 2025 | no stems, offline or recording | no | no public application route |
| TIDAL | developer platform non-commercial | DJ Extension add-on; offline 30 days in partner apps | stems in Serato/djay | no | "express written approval" to mix or analyse |
| Deezer | API only for selected developers; `bpm` field often 0 or double-time | VirtualDJ | no local copies, no AI use | — | written agreement |
| Bandcamp | no catalogue API | — | purchases are local files (fan licence personal, non-commercial) | as local files | — |
| Internet Archive netlabels | open search (collection, subject, licence); no BPM/key | download | local analysis allowed by item licence | CC0 / PD / BY / BY-SA with attribution (≈176 techno CC BY items) | none; descriptive User-Agent (built) |
| ccMixter | open query API with `bpm` and licence filter | download | per CC licence | per CC licence | none (site terms not yet reviewed; adapter built, not run against the live service) |
| AcousticBrainz | CC0 dumps (frozen 2022) with BPM/key by MusicBrainz id | — | — | — | none |

Sources: developer.spotify.com/policy, /terms, /blog/2024-11-27-changes-to-the-web-api, /partner;
newsroom.spotify.com/2025-09-24/dj-software-integration-premium; developer.apple.com (Program License Agreement
§3.3.6(D), App Review 4.5.2); developers.soundcloud.com/docs/api/terms-of-use (30 Mar 2024), /guide, /register-app;
stream.beatport.com; help.dj.studio/en/articles/8660745-beatport-integration; developer.tidal.com (Developer Terms
v3.0, Guidelines v3.0); developers.deezer.com/termsofuse (27 Oct 2026); archive.org/developers/bots.html;
ccmixter.org/query-api; acousticbrainz.org/download. Registry corrected accordingly (`host/src/providers.rs`).

Unverified: Beatport partner-contract terms and any AI clause; SoundCloud help-centre statements on DJ-app
recording; how Apple and Spotify select partners; whether any provider permits caching analysis results.

## 4. What research adds for sequencing and multi-deck mixing
Read in full unless marked; numbers are the papers' own unless marked *derived*.

**Pace.** 1001Tracklists corpus, 1,564 mixes, mean 60.5 min: 17.1 tracks per mix (Kim, Choi, Sacks, Yang, Nam,
ISMIR 2020, arxiv.org/abs/2008.10267) [study; mostly house/trance] → ≈3.5 min per track *derived*. Mixotic techno /
house test set, 10 mixes, 11 h 23 min, 143 tracks (Sonnleitner, Arzt, Widmer, ISMIR 2016) [study, small] → ≈12.6
tracks/h, ≈4.8 min *derived*. fabric mixes span 12–65 tracks per mix (Williams et al., AES 2024) [study] — pace
varies about five-fold between DJs, so it is a user control. Product precedent: djay "Limit playback duration per
song", VirtualDJ automixMaxLength [vendor].

**Phrases and cues.** Transition lengths peak every 32 beats (8 bars); 86 % of cue pairs placed by different DJs on
the same track agree within 16 bars (Kim 2020) [study]. 21,461 professional cues: on multiples of 8/16 bars,
16-bar most common (EDM-CUE, Arguello, Lanzendörfer, Wattenhofer, ISMIR 2024) [study]. Cue placement gave most of an
automatic system's margin over a Bittner-style baseline in a 103-listener test (DJustify, Hsu et al., arXiv
2610.33434, 2026; pop) [paper].

**Tempo.** 86.1 % of played tracks are adjusted < 5 %, 94.5 % < 10 %; 2.5 % are transposed (Kim 2020) [study].
Median tempo change between successive tracks in 114 Essential Mixes 0.12 BPM (Kell & Tzanetakis, ISMIR 2013)
[study] → constant master tempo is a sound default. Discomfort when tempo is ramped begins at 1.227× up but 0.852×
down (Ishizaki, Hoashi, Takishima, ISMIR 2009, 96 subjects; pop) [study]. Correct way to move tempo: per-beat linear
ramp inside the overlap with both decks locked (Bittner et al., ISMIR 2017) [paper]; djay "Tempo Blend" [vendor].

**Key.** No significant key effect between successive tracks in real sets (Kell 2013); curators flagged 0 % key
clashes among 48 beat-matched transitions, 15 % beat misalignment (Bittner 2017) [study]. Camelot-compatible
transitions 22 % vs 16.7 % by chance in 200,000 public sets (MixReady data blog) [vendor, unreviewed]. Roughness of
the actual overlapping audio predicted pleasantness better than key labels; commercial key labels agreed with an
expert on 6 of 20 excerpts (Gebhardt, Davies, Seeber, Applied Sciences 2016) [study] → key is a soft preference;
consonance on the overlap is the better model (future).

**Level and timbre.** Real mixes hold summed energy roughly constant through a transition, a linear crossfade dips;
lows are handed over differently from mids/highs (Kim, Yang, Nam, DAFx 2022, 5,040 mixes) [study]. Loudness step
between successive excerpts median 0.59 dB; timbre distance in real order 1.09 vs 1.20 shuffled (Kell 2013) [study];
orderings with roughly equal step sizes resemble DJ order better than nearest-neighbour (same) → novelty as a target
step, which the journey's `novelty_target` already does.

**Predictability.** No published system works on transition, track and mix level together or matches human DJs;
listeners notice repeated rule-based transitions (Williams, Meehan, Lattner, Pauwels, Barthet, TIME 2025 survey)
[paper].

**Decks 3–4 and layering.**
- Mashability = 1.0 harmonic + 0.2 rhythmic + 0.2 spectral balance (flat summed loudness in < 220 Hz,
  220–1760 Hz, > 1760 Hz); listeners rated only the top-ranked candidates clearly better (6.7 vs 4.7, p < .005);
  correlation with enjoyment 0.66 without vocal overlap, 0.35 with it; overlay at 90 % of host loudness
  (AutoMashUpper, Davies, Hamel, Yoshii, Goto, IEEE/ACM TASLP 2014; ISMIR 2013) [paper + study].
- Compatible loops need not be similar: similarity + spectral balance "is not enough" (Neural Loop Combiner, Chen,
  Smith, Yang, ISMIR 2020, 116 participants) [study]; percussion stems are the low-risk class, tonal layers need key
  and tempo first (Huang et al., AAAI 2021) [paper]; compatibility is directional (AutoMashup, arXiv 2508.06516)
  [paper].
- Per-band ducking tied to similarity thresholds and a 2-s vocal-overlap limit raised transition ratings 2.49 → 3.46
  (Mosaikbox, Sowula & Knees, ISMIR 2024, 30 listeners, drum & bass) [paper + study].
- Practitioners: decks 1–2 full tracks, deck 3 percussion/drum loops, deck 4 acapellas or effects; two full tracks
  un-EQ'd "is too much" (Pioneer DJ multi-deck guide) [practice]; "mainly of subtracting, not adding" (Jeff Mills,
  via RA "Art of DJing", secondary) [practice]; layers of 1 beat–8 bars looped, held 8–32 bars (Pioneer DJ,
  DJ.Studio, We Are Crossfader) [practice]. No empirical study of how often or how long DJs run decks 3–4 was found.

Not found: peer-reviewed play-length statistics for techno specifically; a model of track-pair mixability trained on
real DJ-mix adjacency; empirical deck-3/4 usage; conventions for 10–30-min sets beyond product controls.

## 5. Recommended design ("ideal scenario") and what was applied

### 5.1 Track sources, in the order they can be built
| Tier | Source | What the Set Maker may do | Status |
|---|---|---|---|
| 0 | Local files, incl. purchases (Beatport, Bandcamp downloads) | analyse, plan, audition, render, export | built |
| 0 | **Crate gaps** (`host/src/gaps.rs`) | after planning: "about N more tracks at X–Y BPM", and per weak transition the missing piece (tempo window, Camelot keys suiting both neighbours, what it must do) + library tracks that already fit; a shopping list the user searches stores with | built (ADR-069) |
| 1 | Open-licence catalogues: Internet Archive netlabels, ccMixter (CC0 / PD / BY / BY-SA only) | download → licence lineage on the asset → analyse → plan → render with attribution in cue sheet and export | built (ADR-076): Internet Archive exercised live; ccMixter loopback-tested only |
| 1 | AcousticBrainz CC0 dump | BPM/key prior for metadata-only leads | permitted, not built |
| 2 | **Beatport partner** (first choice: techno/house catalogue, BPM/key/genre in API, offline locker, 17 DJ integrations, buy-then-export precedent) | catalogue search → leads matched to gaps; stream to audition and, if the contract allows, analyse; plan with streamed tracks marked "plan only"; **render/export only after purchase** | needs Partner Portal agreement |
| 2 | SoundCloud, TIDAL | same pattern; SoundCloud API bans AI input incl. source separation | needs written agreement |
| 3 | Spotify, Apple Music | invitation-only partner programmes; no bulk analysis, so poor fit for planning | not pursued |

Architecture for tier 2 (contract-gated, default off, capability ids now in the registry): three asset classes —
**local** (renderable), **stream** (plannable and playable in the Booth when `dj_streaming` is allowed, never rendered or
exported: `render_export` is `not_permitted` for every streaming provider), **lead** (metadata only, never placed). The
planner already abstains on missing analysis; a stream asset without permitted analysis stays a lead. Outstanding
permissions are spelled out per provider in `providers.rs` and Settings → Online services.

### 5.2 Planner and decks
Applied this session (ADR-068, ADR-069), each with a focused test:
1. Pace target and presets (Club 112 bars ≈ 17 tracks/h, Long 160 ≈ 12/h, Quick 48) — Kim 2020, Sonnleitner 2016.
2. Phrase-aligned fade-out endings for short and exact-length sets; layers never sound into the fade.
3. Alternatives differ in ≥ 1/3 of their tracks (the old check let any reorder through).
4. Journey energy = median bar level of the played passage (a breakdown no longer pushes the planner to short plays).
5. Repetition cost for the same recipe + overlap as the previous junction (doubled for three in a row) — TIME 2025.
6. Phrase fit prefers 16-bar over 8-bar over 4-bar boundaries — EDM-CUE 2024, Kim 2020.
7. Tempo stretch risk weights slow-downs 1.5× — Ishizaki 2009; pool limit unchanged (±6 % default, max 16 %).
8. Key stays in the transition mean but can no longer be the single "worst" risk — Kell 2013, Bittner 2017,
   Gebhardt 2016.
9. Crate gaps and corrected provider registry.

Applied afterwards (ADR-070): **main-pool role filter** — percussion/texture tools are layer material, judged from bass-bearing bars and a
low-end-gated kick ratio (the analyser's kick flag is relative to the track's own low band and reads 99 % on a kick-less tool, so it cannot decide alone;
passage `foundation` averages across breakdowns and reads 0.0 on a whole-track passage of a full track). Unclear evidence abstains.
Applied afterwards (ADR-071): **optional tempo ride** — `Brief.tempo_ride` BPM per transition (default 0 = constant master, ADR-045; ≤ 2): the master moves
linearly across each overlap, beat by beat, with both decks stepped to it (`DeckSegment.rate_steps`, validator clock check extended, `ride_alignment` check:
beats of the two decks within 2 frames). Not built: rides in solo spans; bridge layers are skipped while the tempo rides.
Applied afterwards (ADR-072): **key judged on the overlapping bars** — analyser 0.3 writes per-bar chroma + tonal share; `models::overlap_tonal` ranks the pair's alignment among the 12
transpositions by expected interval-class dissonance (rate change = transposition, no keylock) and abstains when either side is weakly tonal; replaces the whole-track Camelot
label in the tonal family (the label remains the fallback for analyses made before 0.3). Weights are engineering choices; fixtures only.
Applied afterwards (ADR-073): **lead/vocal-like activity per bar and a veto** — analyser 0.4 writes a per-bar 16th mask of "one dominant harmonic line above the bass range"
(heuristic; not a singing-voice detector); `models::lead_overlap` counts the 16ths where both tracks have one over the overlap; `Brief.lead_overlap_max_s` (default 2 s,
null = off) drops such junctions in the planner and such layers in layering.rs (locked prefixes never vetoed, manual proposals warn). Fixtures only; no real vocals.
Applied afterwards (ADR-074): **deck roles and looped layers** — a layer has a role (percussion → deck 3; texture, vocal/lead → deck 4; with three decks all use deck 3); tonal roles need the key
assessable on the overlapping bars and fitting (≤ 0.35 of the 12-alignment ranking) or they abstain; a layer is either a 16/32-bar passage played through or a 1/2/4/8-bar loop repeated over the
same held span (`DeckSegment.repeats`, engine `LOOP_ARM`; loop seam must not carry a fill; a loop must beat a played-through passage by 0.05; vocal material is never looped; bridges stay played through).
`Brief.layer_loops` (default true) turns loops off. Thresholds are engineering choices; fixtures only; nothing listened to.
Applied afterwards (ADR-075): **staggered per-band handover** — a sixth recipe where the incoming's highs take over in the first 6 bars, its mids over the first 16 and its lows in the last 3 (equal-power curves for mids/highs, linear for lows, no headroom factor); and a **rendered flatness figure** (largest deviation of the overlap's bar power from a straight line in power between the 2 bars before and after; full band and <220 Hz / 220–1760 Hz / >1760 Hz; warning above 3 dB) on every transition preview. Offered at 16 bars only: at 32 the render sags 3.6–3.9 dB. On two fixture pairs it is flatter than blend, bass exchange and filter-assisted, not flatter than percussion-first or plain linear faders (the fixtures sum almost coherently). Fixtures only; nothing listened to.
Applied afterwards (ADR-076): **open-licence import** — `host/src/opencatalog.rs`: search, item listing and download for Internet Archive netlabels and ccMixter; only CC0, public domain, CC BY and CC BY-SA addresses are accepted (the licence is re-read from the item at import time), https and the provider's own hosts only (redirects checked per hop), one request per 1.1 s, `Retry-After` honoured, descriptive generic User-Agent, 512 MiB cap with an exact size check; opt-in with the online switch (default deny). The licence is stored on the asset (migration 6) and credited in the cue sheet, M3U, portable project file and a `.credits.txt` beside rendered WAVs. Internet Archive was exercised live (search, metadata, one real 8.2 MB import); ccMixter was unreachable from the build environment and is tested only against a loopback server. No Beatport / SoundCloud / Spotify / TIDAL adapter (partner agreements).

Next, in dependency order (not done here):
1. Tier-2 adapters (Beatport first) only after a partner agreement.
2. Listening comparison against greedy, BPM/key-only and human orderings (R41) before any weight is called calibrated.
