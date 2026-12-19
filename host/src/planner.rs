//! Set Maker: bounded, diversified beam search over passage states.
//! A state is a sequence of (track, entry bar, junction) choices; exits are
//! chosen when the next track is attached, so several passages of the same
//! recording remain alternatives (see SET_MAKER.md pruning counterexample).
use crate::error::{HostError, Result};
use crate::features::{MainRole, TrackModel};
use crate::schedule::{self, set, Control, DeckSegment, Issue, Schedule};
use crate::transitions::{self, Estimate, Junction, Outgoing, Recipe};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::time::Instant;

pub const PLANNER_VERSION: &str = "beam-1";

#[derive(Debug, Clone, Deserialize, Serialize)]
pub struct Brief {
    pub duration_s: f64,
    #[serde(default = "d_tol")]
    pub tolerance_s: f64,
    /// Candidate pool (crate members); default = every analysed, grid-qualified track.
    pub pool: Option<Vec<String>>,
    pub start: Option<String>,
    pub end: Option<String>,
    #[serde(default)]
    pub exclude: Vec<String>,
    pub master_bpm: Option<f64>,
    #[serde(default = "d_rate")]
    pub max_rate_change: f64,
    pub recipes: Option<Vec<Recipe>>,
    /// Journey corridor: (position 0..1, low, high) on the pool-relative energy scale 0..1.
    #[serde(default)]
    pub energy_corridor: Vec<(f64, f64, f64)>,
    #[serde(default)]
    pub seed: u64,
    #[serde(default = "d_beam")]
    pub beam_width: usize,
    #[serde(default = "d_alts")]
    pub alternatives: usize,
    #[serde(default = "d_minplay")]
    pub min_play_bars: i64,
    #[serde(default = "d_budget")]
    pub time_budget_ms: u64,
    #[serde(default = "d_fs")]
    pub project_rate: u32,
    /// From the explicit taste profile: tie-break bonus only (see `profile`).
    #[serde(default)]
    pub favourites: Vec<String>,
    #[serde(default)]
    pub preferred_recipes: Vec<Recipe>,
    /// 2 = classic two-deck set; 3–4 = add percussion/texture layers on extra decks where they complement (layering.rs).
    #[serde(default = "d_decks")]
    pub max_decks: u16,
    #[serde(default = "d_layers")]
    pub max_layers: usize,
    /// Desired novelty between consecutive tracks (0 = same material … 1 = unrelated), from the journey.
    /// None = no pacing preference (monotony and abrupt jumps are still discouraged).
    #[serde(default)]
    pub novelty_target: Option<f64>,
    /// Opt-in rhythmic preference. Omit false to preserve serialized legacy briefs.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub hardgroove: bool,
    /// Pace: desired bars each track plays (entry to the middle of its outgoing overlap). None = no preference.
    /// A soft term (see PACE_WEIGHT): it steers exit choice, it never overrides feasibility.
    #[serde(default)]
    pub target_play_bars: Option<i64>,
    /// When the last track's natural end overshoots the duration window, the set may close earlier with a
    /// fade on a phrase boundary of that track (short sets, exact lengths). false = always play out.
    #[serde(default = "d_true")]
    pub fade_end: bool,
    /// Percussion/texture tools (no low-end foundation, `TrackModel::main_role`) are layer material for decks 3–4
    /// and stay out of the main sequence. true = let them into it (anchors and a locked prefix always may).
    #[serde(default)]
    pub tools_in_main: bool,
    /// Tempo ride (ADR-071): BPM the master tempo moves per transition (0 = constant master tempo, ADR-045). The
    /// change happens inside each overlap, beat by beat, with both decks locked to it. |x| ≤ MAX_TEMPO_RIDE.
    #[serde(default)]
    pub tempo_ride: f64,
    /// Vocal/lead veto (ADR-073): a transition whose overlap has lead/vocal-like lines sounding on both tracks for more
    /// than this many seconds is dropped, and so is a layer that would put one over a lead of the track it sits on.
    /// Default 2 s (models::LEAD_OVERLAP_MAX_S); null = no veto. Tracks analysed before analyser 0.4 are not judged.
    #[serde(default = "d_lead")]
    pub lead_overlap_max_s: Option<f64>,
    /// With 3–4 decks: besides played-through passages, offer short loops (1–8 bars repeated across the held bars) as layers (ADR-074).
    #[serde(default = "d_true")]
    pub layer_loops: bool,
    /// Drawn Anticipation shape (ADR-099 E4): handovers whose model surprise follows the line are preferred,
    /// weighted by its influence. None or influence 0 = no effect (plans identical to having no shape).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expectation_target: Option<crate::shape::ExpectationTarget>,
    /// Expectation model stream weights (rhythm, timbre, density, harmony), E5. None = model defaults.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream_weights: Option<[f64; 4]>,
    /// Optional chapters (intent + lane corridors on the output clock). Empty = the classic planner path, unchanged.
    #[serde(default)]
    pub chapters: Vec<crate::chapters::Chapter>,
}

/// Largest distance between the two decks' beats over a tempo-ride overlap (output frames; ≈ 0.04 ms at 48 kHz).
pub const RIDE_ALIGN_FRAMES: f64 = 2.0;

/// Largest tempo ride per transition (BPM): ≈ 1 BPM is a gentle drift; more is audible as a tempo change.
pub const MAX_TEMPO_RIDE: f64 = 2.0;

/// Preference bonus per favourite track / preferred technique. Small on purpose: it reorders
/// near-equal candidates but cannot beat a materially better estimated transition.
pub const PREFERENCE_BONUS: f64 = 0.03;
/// Weight of the pace term: |ln(played bars / target)| capped at 1, per transition (joins the journey mean).
/// Large enough that an explicit pace beats the structure family's preference for outro exits (mixing out of
/// a core section costs ≈0.10 there); a 1.33× deviation costs 0.07, a 2.5× deviation 0.23.
pub const PACE_WEIGHT: f64 = 0.25;
/// Repeating the previous junction's recipe and overlap length (a set-level predictability cost: listeners notice
/// repeated rule-based transitions, TIME 2025 survey; R44 §4). Doubled for a third identical transition in a row.
pub const REPEAT_PENALTY: f64 = 0.04;
/// Diversity pass: ranking cost per share of tracks reused from options already chosen (beam ranking only,
/// never part of a candidate's reported score).
pub const REUSE_WEIGHT: f64 = 0.15;
/// Alternatives must differ in at least a third of their tracks (of the shorter option).
pub const MIN_ALTERNATIVE_DISTANCE: f64 = 1.0 / 3.0;
/// Fade-out endings: bars tried (longest first) and the cost against a natural ending.
const FADE_END_BARS: [u32; 2] = [16, 8];
fn d_true() -> bool { true }
fn d_lead() -> Option<f64> { Some(crate::models::LEAD_OVERLAP_MAX_S) }
fn d_tol() -> f64 { 60.0 }
fn d_rate() -> f64 { 0.06 }
fn d_beam() -> usize { 24 }
fn d_alts() -> usize { 3 }
fn d_minplay() -> i64 { 32 }
fn d_budget() -> u64 { 8000 }
fn d_decks() -> u16 { 2 }
fn d_layers() -> usize { 8 }
fn d_fs() -> u32 { 48000 }

/// Named journey corridors (engineering presets, not emotion science).
pub fn journey_preset(name: &str) -> Vec<(f64, f64, f64)> {
    match name {
        "warm_up" => vec![(0.0, 0.0, 0.45), (0.5, 0.2, 0.65), (1.0, 0.4, 0.85)],
        "peak_time" => vec![(0.0, 0.4, 0.8), (0.4, 0.6, 1.0), (0.8, 0.7, 1.0), (1.0, 0.5, 0.9)],
        "wave" => vec![(0.0, 0.2, 0.6), (0.33, 0.5, 1.0), (0.55, 0.1, 0.5), (0.8, 0.6, 1.0), (1.0, 0.3, 0.7)],
        "hardgroove" => vec![(0.0, 0.25, 0.65), (0.45, 0.45, 0.85), (0.62, 0.3, 0.7), (0.85, 0.55, 0.95), (1.0, 0.35, 0.75)],
        "hypnotic" => vec![(0.0, 0.3, 0.7), (0.5, 0.4, 0.8), (1.0, 0.4, 0.8)],
        _ => vec![(0.0, 0.0, 1.0), (1.0, 0.0, 1.0)],
    }
}

/// Novelty pacing per journey (models::development): hypnotic sets change material slowly, waves more.
pub fn journey_novelty(name: &str) -> Option<f64> {
    match name { "hardgroove" => Some(0.20), "hypnotic" => Some(0.12), "warm_up" => Some(0.25), "peak_time" => Some(0.3), "wave" => Some(0.45), _ => None }
}

/// ADR-116. Relative accents, not stem labels. Missing evidence is neutral.
/// Positive scores are small tie-breakers. Never impose the demonstration tempo.
fn hardgroove_fit(t: &TrackModel) -> Option<f64> {
    let g = t.groove.as_ref()?;
    let bpm = t.bpm?;
    if !t.grid_qualified() || !bpm.is_finite() || bpm <= 0.0 { return None; }
    for pat in [&g.low_pattern, &g.high_pattern] {
        if !pat.iter().all(|x| (0.0..=1.0).contains(x)) || !pat.iter().any(|&v| v > 0.0) { return None; }
    }
    let pulse = (0..16).step_by(4).map(|i| g.low_pattern[i]).sum::<f64>() / 4.0;
    let mut answers = 0.0;
    let mut roll = 0.0;
    for i in 0..16 {
        if i % 4 == 0 { continue; }
        let low = g.low_pattern[i];
        let high = g.high_pattern[i];
        // Bright accents in low-band gaps. Uniform noise should not win.
        answers += high * (1.0 - low) * (1.0 - g.high_pattern[(i + 1) % 16]);
        roll += low;
    }
    let movement = (1.0 - (roll / 12.0 - 0.30).abs() / 0.30).max(0.0);
    // Odd minus even sixteenth delays in ms, relative to a source eighth note.
    let swing = g.swing_ms.filter(|x| x.is_finite()).map_or(0.0, |ms| {
        let ratio = 0.5 + ms * bpm / 30_000.0;
        (1.0 - (ratio - 0.57).abs() / 0.05).clamp(0.0, 1.0)
    });
    let repeat = g.recurrence[3..].iter().copied().filter(|x| x.is_finite()).fold(0.0_f64, f64::max).min(1.0);
    Some(pulse * (0.35 * (answers / 4.0).min(1.0) + 0.25 * movement + 0.20 * swing + 0.20 * repeat))
}

/// Reward accents in the previous pattern's gaps, with continuity in the lows.
fn hardgroove_pair(a: &TrackModel, b: &TrackModel) -> f64 {
    let (Some(x), Some(y)) = (&a.groove, &b.groove) else { return 0.0 };
    let mut answer = 0.0;
    let mut drift = 0.0;
    for i in 0..16 {
        if i % 4 != 0 { answer += y.high_pattern[i] * (1.0 - x.high_pattern[i]); }
        drift += (x.low_pattern[i] - y.low_pattern[i]).abs();
    }
    0.04 * (answer / 4.0).min(1.0) * (1.0 - drift / 16.0)
}

fn corridor_at(c: &[(f64, f64, f64)], x: f64) -> Option<(f64, f64)> {
    if c.is_empty() { return None; }
    if x <= c[0].0 { return Some((c[0].1, c[0].2)); }
    for w in c.windows(2) {
        if x <= w[1].0 {
            let t = (x - w[0].0) / (w[1].0 - w[0].0).max(1e-9);
            return Some((w[0].1 + t * (w[1].1 - w[0].1), w[0].2 + t * (w[1].2 - w[0].2)));
        }
    }
    let l = c.last().unwrap();
    Some((l.1, l.2))
}

#[derive(Debug, Clone, Serialize)]
pub struct Step {
    pub asset_id: String,
    pub title: String,
    pub entry_bar: i64,
    /// Junction from the previous step into this one.
    pub junction: Option<Junction>,
    pub estimate: Option<Estimate>,
    pub rate: f64,
    pub start_s: f64,
    /// id of the locked placement this step reproduces (regeneration only)
    #[serde(skip_serializing_if = "Option::is_none")]
    pub locked_id: Option<String>,
}

/// One locked placement inside a locked run.
#[derive(Debug, Clone)]
pub struct LockedStep { pub placement_id: String, pub asset_id: String, pub entry_bar: i64, pub junction: Option<Junction> }

/// A run of consecutive locked placements ("island"). The tracks, their passages, tempo and the
/// transitions *between* them are replayed exactly; the transitions into and out of the run are
/// regenerated with the tracks around it, so the run may move in time.
#[derive(Debug, Clone)]
pub struct Island {
    pub steps: Vec<LockedStep>,
    /// the run opens the set (its first track keeps the opening entry; nothing is placed before it)
    pub at_start: bool,
    /// the run closes the set (its last track plays to its end; nothing is placed after it)
    pub at_end: bool,
    /// where the run started in the accepted set: output seconds and output frame of its first segment
    pub orig_start_s: f64,
    pub orig_out_start: i64,
    /// accepted layers inside the run's protected span (output frames of the accepted set)
    pub layers: Vec<crate::layering::Layer>,
}

/// Penalty weight for moving a locked run away from its accepted position (fraction of set length).
const ISLAND_SHIFT_WEIGHT: f64 = 0.5;

#[derive(Debug, Clone, Serialize)]
pub struct Candidate {
    pub id: String,
    pub status: &'static str,
    pub steps: Vec<Step>,
    pub duration_s: f64,
    pub master_bpm: f64,
    /// Master tempo of the last track (differs from `master_bpm` only with a tempo ride)
    pub end_master_bpm: f64,
    pub transition_mean: f64,
    pub worst_transition: f64,
    pub journey_penalty: f64,
    /// chapter lane results for this candidate (empty without chapters) and the penalty used to re-rank alternatives
    pub chapter_lanes: Vec<crate::chapters::LaneResult>,
    pub chapter_penalty: f64,
    pub score: f64,
    pub schedule: Schedule,
    pub issues: Vec<Issue>,
    /// long-form development of this sequence (novelty, familiarity, tension arc, notes)
    pub development: crate::models::Development,
    /// third/fourth-deck layers added over solo spans (empty for two-deck briefs)
    pub layers: Vec<crate::layering::Layer>,
    /// how the set closes: the last track plays out, or fades on a phrase boundary
    pub ending: Ending,
    /// share of this option's tracks that also appear in option 1 (0 for option 1 itself)
    pub shared_with_first: f64,
    /// mean bars played per track (entry to the middle of the outgoing overlap; last track to its end/fade)
    pub mean_play_bars: f64,
    /// per step: how the Anticipation shape judged this handover and the runner-up (only with an active shape)
    pub anticipation: Vec<Option<StepWhy>>,
}

/// The best other track for a handover, by the same local score (E5 why panel).
#[derive(Debug, Clone, Serialize)]
pub struct RunnerUp { pub asset_id: String, pub title: String, pub entry_bar: i64, pub junction: Junction, pub surprise: Option<f64>, pub local_score: f64 }

/// Model numbers behind a step chosen under an Anticipation shape.
#[derive(Debug, Clone, Serialize)]
pub struct StepWhy {
    pub surprise: f64, pub uncertainty: f64, pub cause: &'static str,
    pub target: f64, pub target_uncertainty: Option<f64>,
    /// transition estimate − development penalty − shape penalty for this step
    pub local_score: f64,
    pub runner_up: Option<RunnerUp>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Ending {
    PlayOut,
    /// fader ramps to silence over `bars` starting at `bar` of the last track
    FadeOut { bar: i64, bars: u32 },
}

#[derive(Debug, Clone, Serialize)]
pub struct PlanResult {
    pub status: &'static str,
    pub candidates: Vec<Candidate>,
    pub expanded_states: usize,
    pub elapsed_ms: u128,
    pub planner: &'static str,
    pub diagnostics: Vec<String>,
}

#[derive(Clone)]
struct St {
    /// (model index, entry bar, junction into it, estimate)
    steps: Vec<(usize, i64, Option<(Junction, Estimate)>)>,
    /// output seconds at which the last step's entry bar plays
    last_start: f64,
    used: Vec<bool>,
    tsum: f64,
    worst: f64,
    jpen: f64,
    jn: f64,
    /// explicit-preference bonus accumulated (favourites, preferred techniques)
    pref: f64,
    /// Ctx::cap of the tracks already used (for the remaining-duration bound)
    used_cap: f64,
    /// fade-out ending (bar, bars) on the last track; None = it plays out
    close: Option<(i64, u32)>,
    end_pen: f64,
    /// tracks also used by an option already chosen (only counted in diversity passes)
    reuse: f64,
    /// per step: (island, member) when the step replays a locked placement
    tag: Vec<Option<(usize, usize)>>,
    /// islands attached so far (they attach in order)
    next_island: usize,
}

struct Ctx<'a> {
    m: &'a [TrackModel],
    brief: &'a Brief,
    master: f64,
    emin: f64,
    erange: f64,
    cache: HashMap<(usize, usize, i64, i64, usize, Option<i64>), Vec<(Junction, Estimate)>>,
    /// models::signature per model index (None without analysis v2)
    sigs: Vec<Option<Vec<f64>>>,
    /// admissible upper bound of output seconds each pool track can add (full length, minus an 8-bar overlap)
    cap: Vec<f64>,
    pool_cap: f64,
    groove: Vec<Option<f64>>,
    /// junction candidates dropped by the vocal/lead veto (reported in the diagnostics)
    vetoed: usize,
    /// model after hearing the outgoing track before an exit bar, per (track, exit bar)
    memory: HashMap<(usize, i64), Option<crate::expectation::Listener>>,
    /// model estimate per handover (from, exit, to, entry, reveal)
    handovers: HashMap<(usize, i64, usize, i64, transitions::Reveal), Option<crate::setmap::Handover>>,
    /// tempo-reachable pool and closing anchor (for the why panel's runner-up)
    pool: Vec<usize>,
    end: Option<usize>,
}

impl Ctx<'_> {
    /// Master tempo while the track at placement `p` plays steadily: constant unless the brief rides the tempo.
    fn master_at(&self, p: usize) -> f64 { self.master + self.brief.tempo_ride * p as f64 }
    fn rate_at(&self, i: usize, p: usize) -> f64 { self.master_at(p) / self.m[i].bpm.unwrap() }
    /// Slowest master the set can reach (admissible rate for duration bounds).
    fn master_floor(&self, placements: usize) -> f64 { self.master + (self.brief.tempo_ride * placements as f64).min(0.0) }
    /// Development penalty for adding track `c` after `steps`: novelty against the last three tracks
    /// versus the journey's target, plus monotony and abrupt-jump penalties (models.rs).
    fn development_penalty(&self, steps: &[(usize, i64, Option<(Junction, Estimate)>)], c: usize) -> f64 {
        let Some(sc) = self.sigs[c].as_ref() else { return 0.0 };
        let near = steps.iter().rev().take(3).filter_map(|s| self.sigs[s.0].as_ref().map(|x| crate::models::similarity(sc, x))).fold(None, |m: Option<f64>, x| Some(m.map_or(x, |y| y.max(x))));
        let Some(sim) = near else { return 0.0 };
        let nov = 1.0 - sim;
        let mut p = 0.0;
        if let Some(t) = self.brief.novelty_target { p += 0.5 * (nov - t).abs(); }
        if nov < 0.05 { p += 0.1; }
        if nov > 0.6 { p += 0.2; }
        p
    }
    /// Output seconds between two source frames of track i playing at placement p's steady master.
    fn dur_at(&self, i: usize, p: usize, a: f64, b: f64) -> f64 { (b - a) / self.rate_at(i, p) / self.m[i].sample_rate }
    /// Output seconds from the start of track i's incoming overlap (placement p, entered at bar `entry`, `in_n`
    /// overlap bars) to source frame `to`. With a tempo ride the first `in_n` bars run on the ramp from the
    /// previous track's master to this one's (transitions::Ride); the rest is steady.
    fn span(&self, i: usize, p: usize, entry: i64, in_n: i64, to: f64) -> f64 {
        let t = &self.m[i];
        let f0 = t.bar_frame(entry).unwrap_or(0.0);
        if self.brief.tempo_ride == 0.0 || p == 0 || in_n == 0 { return self.dur_at(i, p, f0, to); }
        let f1 = t.bar_frame(entry + in_n).unwrap_or(f0);
        if to <= f1 { return self.dur_at(i, p, f0, to); }
        transitions::Ride { from_bpm: self.master_at(p - 1), to_bpm: self.master_at(p) }.seconds(in_n, 4 * in_n) + self.dur_at(i, p, f1, to)
    }
    /// Sustained level of a passage on the pool's 0..1 scale: the median bar level, so a breakdown inside a track
    /// (a planned dip) does not read as a lower-energy part of the set. The mean of dB values let one 16-bar
    /// breakdown pull a 96-bar passage down by ≈2 dB, which made the journey term favour short plays (R44 §2).
    fn energy01(&self, i: usize, a: i64, b: i64) -> Option<f64> {
        let v = &self.m[i].bars.rms_db;
        let (a, b) = (a.max(0) as usize, (b.max(0) as usize).min(v.len()));
        if a >= b { return None; }
        let mut x: Vec<f64> = v[a..b].iter().copied().filter(|e| e.is_finite()).collect();
        if x.is_empty() { return None; }
        x.sort_by(|p, q| p.partial_cmp(q).unwrap());
        let e = if x.len() % 2 == 1 { x[x.len() / 2] } else { 0.5 * (x[x.len() / 2 - 1] + x[x.len() / 2]) };
        Some(((e - self.emin) / self.erange).clamp(0.0, 1.0))
    }
    fn journey(&self, i: usize, a: i64, b: i64, t0: f64, t1: f64) -> f64 {
        let Some(e) = self.energy01(i, a, b) else { return 0.0 };
        let x = ((t0 + t1) * 0.5 / self.brief.duration_s).clamp(0.0, 1.0);
        match corridor_at(&self.brief.energy_corridor, x) { Some((l, h)) => (l - e).max(0.0).max(e - h), None => 0.0 }
    }
    /// Pace term for a track that plays `bars`: 0 without a target.
    fn pace_penalty(&self, bars: i64) -> f64 {
        match self.brief.target_play_bars { Some(t) if t > 0 && bars > 0 => PACE_WEIGHT * (bars as f64 / t as f64).ln().abs().min(1.0), _ => 0.0 }
    }
    /// Fade-out endings of track `i` (entered at `entry`, sounding since `t0`) that land the set inside
    /// [lo, hi]: phrase-aligned starts after the minimum play, best two by cost. Cost: small fixed price
    /// against a natural ending, more outside an outro/breakdown, plus distance from the requested length.
    fn fade_closes(&self, i: usize, p: usize, entry: i64, in_n: i64, t0: f64, lo: f64, hi: f64) -> Vec<(i64, u32, f64)> {
        let t = &self.m[i];
        let first = entry + self.brief.min_play_bars.max(in_n + 4);
        if t.bar_frame(entry).is_none() { return vec![] };
        let mut v: Vec<(i64, u32, f64)> = Vec::new();
        for n in FADE_END_BARS {
            for x in first..=(t.bar_count() - n as i64) {
                let seg = t.segment_at(x);
                if (x - seg.map(|s| s.start_bar).unwrap_or(0)).rem_euclid(8) != 0 { continue; }
                let Some(f_end) = t.bar_frame(x + n as i64) else { continue };
                let total = t0 + self.span(i, p, entry, in_n, f_end.min(t.frames));
                if total < lo || total > hi { continue; }
                // a fade is a compromise: inside an outro/breakdown it is cheap, inside a core section it costs
                // about as much as a weak transition, so a natural ending that fits the window wins
                let place = match seg.map(|s| s.label.as_str()) { Some("outro" | "breakdown" | "texture") => 0.04, _ => 0.10 };
                v.push((x, n, place + 0.02 * ((total - self.brief.duration_s).abs() / self.brief.tolerance_s.max(1.0)).min(1.0)));
            }
            if !v.is_empty() { break; }
        }
        v.sort_by(|a, b| a.2.partial_cmp(&b.2).unwrap().then(a.0.cmp(&b.0)));
        v.truncate(2);
        v
    }
    /// Junction candidates from track `from` (placement `p`, entered at `from_entry`) to `to` (placement p + 1).
    /// `entry`: fixed entry bar of the incoming track (a locked run's first track keeps its passage).
    fn junctions(&mut self, from: usize, p: usize, from_entry: i64, exit_min: i64, to: usize, entry: Option<i64>) -> Vec<(Junction, Estimate)> {
        // the master depends on the placement only when the tempo rides
        let key = (from, if self.brief.tempo_ride == 0.0 { 0 } else { p }, from_entry, exit_min, to, entry);
        if let Some(v) = self.cache.get(&key) { return v.clone(); }
        let (a, b) = (&self.m[from], &self.m[to]);
        let (ra, rb) = (self.rate_at(from, p), self.rate_at(to, p + 1));
        // with a ride both decks also run at the other end's master during the overlap (rates move linearly)
        let (ra_far, rb_far) = (self.rate_at(from, p + 1), self.rate_at(to, p));
        let ride_ok = self.brief.tempo_ride == 0.0 || ((ra_far - 1.0).abs() <= self.brief.max_rate_change + 1e-9 && (rb_far - 1.0).abs() <= self.brief.max_rate_change + 1e-9);
        let recipes = self.brief.recipes.clone().unwrap_or_else(|| transitions::ALL.to_vec());
        let mut v = Vec::new();
        for r in recipes {
            for &n in transitions::info(r).overlaps {
                // offer early, middle and late exits so long plays exist as options (long sets need them)
                let xs = transitions::exit_bars(a, exit_min, n);
                let mut pick: Vec<i64> = [0, xs.len() / 2, xs.len().saturating_sub(1)].iter().filter_map(|&i| xs.get(i).copied()).collect();
                // pace: also offer the exit that plays this track closest to the requested length
                if let Some(t) = self.brief.target_play_bars {
                    let want = from_entry + t - n as i64 / 2;
                    if let Some(&x) = xs.iter().min_by_key(|&&x| (x - want).abs()) { pick.push(x); }
                }
                pick.sort(); pick.dedup();
                for x in pick {
                    let es: Vec<i64> = match entry { Some(e) => vec![e], None => transitions::entry_bars(b, n).into_iter().take(2).collect() };
                    for e in es {
                        let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n, reveal: transitions::Reveal::Phrase };
                        if schedule::has_errors(&transitions::feasibility(a, b, &j, rb, self.brief.max_rate_change)) { continue; }
                        // a rate change also applies to the outgoing track (constant master tempo)
                        if (ra - 1.0).abs() > self.brief.max_rate_change + 1e-9 || !ride_ok { continue; }
                        let est = transitions::estimate(a, b, &j, ra, rb, self.brief.max_rate_change);
                        if let (Some(max), Some(l)) = (self.brief.lead_overlap_max_s, est.lead.as_ref()) {
                            if l.seconds_both > max + 1e-9 { self.vetoed += 1; continue; }
                        }
                        v.push((j, est));
                    }
                }
            }
        }
        v.sort_by(|x, y| y.1.score.partial_cmp(&x.1.score).unwrap());
        // keep distinct passage pairs (exit, entry): best two recipes each, at most 6
        let mut per: HashMap<(i64, i64), usize> = HashMap::new();
        v.retain(|(j, _)| { let c = per.entry((j.exit_bar, j.entry_bar)).or_default(); *c += 1; *c <= 2 });
        // keep every exit point represented (best option each), then fill with the best-scoring rest
        let mut keep: Vec<(Junction, Estimate)> = Vec::new();
        for (j, e) in &v { if !keep.iter().any(|(k, _)| k.exit_bar == j.exit_bar) { keep.push((*j, e.clone())); } }
        let cap = 6usize.max(keep.len());
        for (j, e) in &v { if keep.len() >= cap { break; } if !keep.iter().any(|(k, _)| k == j) { keep.push((*j, e.clone())); } }
        keep.sort_by(|x, y| y.1.score.partial_cmp(&x.1.score).unwrap());
        let v = keep;
        self.cache.insert(key, v.clone());
        v
    }
    fn shape(&self) -> Option<&crate::shape::ExpectationTarget> {
        self.brief.expectation_target.as_ref().filter(|t| t.influence > 0.0 && !t.points.is_empty())
    }
    /// Model estimate of a handover (cached per handover; the outgoing memory per exit).
    fn handover_model(&mut self, from: usize, to: usize, j: &Junction) -> Option<crate::setmap::Handover> {
        let key = (from, j.exit_bar, to, j.entry_bar, j.reveal);
        if !self.handovers.contains_key(&key) {
            let w = self.brief.stream_weights;
            let mem = self.memory.entry((from, j.exit_bar)).or_insert_with(|| crate::setmap::outgoing_memory(&self.m[from], j.exit_bar, w)).clone();
            let h = mem.and_then(|l| crate::setmap::handover(&l, &self.m[from], &self.m[to], j));
            self.handovers.insert(key, h);
        }
        self.handovers[&key]
    }
    /// Anticipation-shape penalty for a handover at `t` seconds: influence × distance between the model's
    /// surprise (and uncertainty, where the shape has one) and the drawn line. 0 without a shape or influence.
    fn shape_penalty(&mut self, from: usize, to: usize, j: &Junction, t: f64) -> f64 {
        let Some(tg) = self.shape() else { return 0.0 };
        let Some((ws, wu)) = tg.at((t / self.brief.duration_s.max(1.0)).clamp(0.0, 1.0)) else { return 0.0 };
        let infl = tg.influence;
        let Some(h) = self.handover_model(from, to, j) else { return 0.0 };
        infl * ((h.surprise - ws).abs() + wu.map(|w| 0.5 * (h.uncertainty - w).abs()).unwrap_or(0.0))
    }
    /// Under an active shape, the reveal timing whose model surprise best follows the line (ADR-103); otherwise
    /// the junction as proposed (Phrase).
    fn best_reveal(&mut self, from: usize, to: usize, j: Junction, t: f64) -> Junction {
        if self.shape().is_none() { return j; }
        transitions::Reveal::ALL.iter().map(|&r| Junction { reveal: r, ..j })
            .map(|jr| (self.shape_penalty(from, to, &jr, t), jr))
            .fold(None, |m: Option<(f64, Junction)>, x| match m { Some(b) if b.0 <= x.0 => Some(b), _ => Some(x) }).map(|x| x.1).unwrap_or(j)
    }
    /// Why step `i` was chosen under the shape, and the best other track for that handover (E5 why panel).
    /// Local score = transition estimate − development penalty − shape penalty (the terms this step adds).
    fn step_why(&mut self, steps: &[(usize, i64, Option<(Junction, Estimate)>)], i: usize, starts: &[f64]) -> Option<StepWhy> {
        let tg = self.shape()?.clone();
        let (pi, pe, pin) = (steps[i - 1].0, steps[i - 1].1, steps[i - 1].2.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0));
        let (ci, (j, est)) = (steps[i].0, steps[i].2.clone()?);
        let at = |cx: &Ctx, j: &Junction| starts[i - 1] + cx.span(pi, i - 1, pe, pin, cx.m[pi].bar_frame(j.exit_bar).unwrap_or(0.0));
        let t = at(self, &j);
        let h = self.handover_model(pi, ci, &j)?;
        let (ws, wu) = tg.at((t / self.brief.duration_s.max(1.0)).clamp(0.0, 1.0))?;
        let local = est.score - self.development_penalty(&steps[..i], ci) - self.shape_penalty(pi, ci, &j, t);
        let used: Vec<usize> = steps.iter().map(|x| x.0).collect();
        let last = i + 1 == steps.len();
        let mut best: Option<RunnerUp> = None;
        // with a closing anchor the last track is fixed: no other track can take its place
        if !(last && self.end.is_some()) {
            let exit_min = pe + self.brief.min_play_bars.max(pin + 4);
            for c in self.pool.clone() {
                if used.contains(&c) || (self.end == Some(c) && !last) { continue; }
                for (j2, e2) in self.junctions(pi, i - 1, pe, exit_min, c, None) {
                    let t2 = at(self, &j2);
                    let j2 = self.best_reveal(pi, c, j2, t2);
                    let sc = e2.score - self.development_penalty(&steps[..i], c) - self.shape_penalty(pi, c, &j2, t2);
                    if best.as_ref().is_none_or(|b| sc > b.local_score) {
                        let s2 = self.handover_model(pi, c, &j2).map(|h| h.surprise);
                        best = Some(RunnerUp { asset_id: self.m[c].id.clone(), title: self.m[c].title.clone(), entry_bar: j2.entry_bar, junction: j2, surprise: s2, local_score: sc });
                    }
                }
            }
        }
        Some(StepWhy { surprise: h.surprise, uncertainty: h.uncertainty, cause: h.cause, target: ws, target_uncertainty: wu, local_score: local, runner_up: best })
    }
    /// Output seconds from the start of track i's incoming overlap (placement p) to its natural end.
    fn end_of(&self, i: usize, p: usize, entry: i64, in_n: i64) -> f64 { self.span(i, p, entry, in_n, self.m[i].frames) }
}

fn q(s: &St) -> f64 {
    let n = (s.steps.len() - 1).max(1) as f64;
    let tm = if s.steps.len() > 1 { s.tsum / n } else { 0.5 };
    tm - 0.15 * s.worst - (if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 }) + s.pref / s.steps.len() as f64 - s.end_pen
}

/// Beam ranking: the set score minus the diversity-pass reuse cost (0 in the first pass).
fn rank(s: &St) -> f64 { q(s) - REUSE_WEIGHT * s.reuse / s.steps.len() as f64 }

/// Share of the shorter sequence's tracks that the other one does not contain (0 = same tracks, 1 = disjoint).
fn track_distance(a: &St, b: &St) -> f64 {
    let inter = a.steps.iter().filter(|x| b.steps.iter().any(|y| y.0 == x.0)).count() as f64;
    1.0 - inter / a.steps.len().min(b.steps.len()).max(1) as f64
}

/// Deterministic tie-break from the seed.
fn jitter(seed: u64, i: usize) -> f64 {
    let mut x = seed ^ (i as u64).wrapping_mul(0x9E3779B97F4A7C15);
    x ^= x >> 33; x = x.wrapping_mul(0xff51afd7ed558ccd); x ^= x >> 33;
    (x % 1000) as f64 * 1e-9
}

pub fn plan(models: &[TrackModel], brief: &Brief) -> Result<PlanResult> {
    plan_with_locks(models, brief, &[])
}

/// Replays an island's internal transitions after its first step (which `st` already ends with).
fn replay_island(cx: &Ctx, st: &mut St, k: usize, isl: &[usize], steps: &[LockedStep]) -> Result<()> {
    for (mi, (p, &to)) in steps.iter().zip(isl).enumerate().skip(1) {
        let j = p.junction.ok_or_else(|| HostError::invalid("locked run without its transition"))?;
        let (from, from_entry, ref jin) = *st.steps.last().unwrap();
        let pf = st.steps.len() - 1;
        let a = &cx.m[from];
        let est = transitions::estimate(a, &cx.m[to], &j, cx.rate_at(from, pf), cx.rate_at(to, pf + 1), cx.brief.max_rate_change);
        let in_n = jin.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0);
        let t_exit = st.last_start + cx.span(from, pf, from_entry, in_n, a.bar_frame(j.exit_bar).unwrap_or(0.0));
        st.tsum += est.score; st.worst = st.worst.max(est.worst);
        st.used[to] = true;
        st.used_cap += cx.cap[to];
        st.steps.push((to, j.entry_bar, Some((j, est))));
        st.tag.push(Some((k, mi)));
        st.last_start = t_exit;
    }
    st.next_island = k + 1;
    Ok(())
}

/// Plans a set around locked runs (`islands`, in set order, ADR-090). With no islands this is the plain planner.
pub fn plan_with_locks(models: &[TrackModel], brief: &Brief, islands: &[Island]) -> Result<PlanResult> {
    let t_start = Instant::now();
    let mut diag = Vec::new();
    if !(brief.duration_s >= 60.0 && brief.duration_s <= 6.0 * 3600.0) { return Err(HostError::invalid("duration must be 1 min to 6 h")); }
    if !(0.0..=0.16).contains(&brief.max_rate_change) { return Err(HostError::invalid("max rate change must be 0..16%")); }
    crate::chapters::validate(&brief.chapters, ((brief.duration_s + brief.tolerance_s) * brief.project_rate as f64) as i64)?;
    if brief.lead_overlap_max_s.is_some_and(|x| !(x.is_finite() && x >= 0.0)) { return Err(HostError::invalid("the vocal/lead overlap limit must be a number of seconds ≥ 0 (or null for no veto)")); }
    if !(brief.tempo_ride.is_finite() && brief.tempo_ride.abs() <= MAX_TEMPO_RIDE) { return Err(HostError::invalid(format!("tempo ride must be within ±{MAX_TEMPO_RIDE} BPM per transition"))); }
    if islands.iter().skip(1).any(|i| i.at_start) || islands.iter().rev().skip(1).any(|i| i.at_end) || islands.iter().any(|i| i.steps.is_empty()) {
        return Err(HostError::invalid("locked runs out of order"));
    }
    let idx = |id: &str| models.iter().position(|t| t.id == id);
    // locked tracks: reserved for their runs, in the pool whatever the brief's pool, exclusions or role filter say
    let mut reserved = vec![false; models.len()];
    let mut isl_models: Vec<Vec<usize>> = Vec::new();
    for isl in islands {
        let mut v = Vec::new();
        for p in &isl.steps {
            let i = idx(&p.asset_id).ok_or_else(|| HostError::not_found("locked track"))?;
            if !models[i].grid_qualified() { return Err(HostError::invalid(format!("locked track '{}' needs a qualified grid", models[i].title))); }
            reserved[i] = true; v.push(i);
        }
        isl_models.push(v);
    }
    // tracks the user named explicitly (anchors, locked tracks) are never second-guessed by the role filter
    let named = |t: &TrackModel| brief.start.as_deref() == Some(&t.id) || brief.end.as_deref() == Some(&t.id) || idx(&t.id).is_some_and(|i| reserved[i]);
    let mut tools: Vec<(&str, String)> = Vec::new();
    let pool: Vec<usize> = (0..models.len()).filter(|&i| {
        let t = &models[i];
        if reserved[i] { return true; }
        let in_pool = brief.pool.as_ref().is_none_or(|p| p.contains(&t.id)) || named(t);
        // stems are layer material, never main-sequence tracks
        let ok = in_pool && !brief.exclude.contains(&t.id) && t.grid_qualified() && t.stem_of.is_none();
        // percussion/texture tools without a low-end foundation are for decks 3–4 (unclear evidence keeps the track in)
        if ok && !brief.tools_in_main && !named(t) {
            let ev = t.role_evidence();
            if ev.role == MainRole::LayerTool { tools.push((t.title.as_str(), ev.describe())); return false; }
        }
        ok
    }).collect();
    if !tools.is_empty() {
        diag.push(format!("{} track(s) kept for layers on decks 3–4, not the main sequence (no low-end foundation): {}", tools.len(),
            tools.iter().map(|(t, d)| format!("{t} ({d})")).collect::<Vec<_>>().join("; ")));
    }
    let unq: Vec<&str> = models.iter().filter(|t| !t.grid_qualified() && brief.pool.as_ref().is_none_or(|p| p.contains(&t.id))).map(|t| t.title.as_str()).collect();
    if !unq.is_empty() { diag.push(format!("{} track(s) skipped without a qualified grid: {}", unq.len(), unq.join(", "))); }
    let opening_run = islands.first().filter(|i| i.at_start);
    let closing_run = islands.last().is_some_and(|i| i.at_end);
    let mut start = match (opening_run, &brief.start) {
        (Some(_), _) => Some(isl_models[0][0]),
        (None, Some(s)) => Some(idx(s).ok_or_else(|| HostError::not_found("start track"))?),
        _ => None,
    };
    let mut end = brief.end.as_deref().map(|s| idx(s).ok_or_else(|| HostError::not_found("end track"))).transpose()?;
    // brief anchors that are now inside a locked run (or overridden by one) give way to the locks
    if opening_run.is_none() && start.is_some_and(|s| reserved[s]) { start = None; diag.push("opening track is locked elsewhere in the set; opening left free".into()); }
    if closing_run || end.is_some_and(|e| reserved[e]) { end = None; }
    for a in [start, end].into_iter().flatten() {
        if !models[a].grid_qualified() { return Err(HostError::invalid(format!("anchor '{}' needs a qualified grid", models[a].title))); }
    }
    let master = brief.master_bpm.or_else(|| start.and_then(|s| models[s].bpm)).unwrap_or_else(|| {
        let mut b: Vec<f64> = pool.iter().filter_map(|&i| models[i].bpm).collect();
        b.sort_by(|x, y| x.partial_cmp(y).unwrap());
        b.get(b.len() / 2).copied().unwrap_or(124.0)
    });
    // tempo-reachable pool
    // (with a ride the master moves along the set, so a track is reachable if any master the set can have suits it)
    let ride = brief.tempo_ride;
    let (m_lo, m_hi) = (master + (ride * pool.len() as f64).min(0.0), master + (ride * pool.len() as f64).max(0.0));
    let pool: Vec<usize> = pool.into_iter().filter(|&i| {
        let b = models[i].bpm.unwrap();
        if ride == 0.0 { ((master / b) - 1.0).abs() <= brief.max_rate_change + 1e-9 }
        else { m_lo / b - 1.0 <= brief.max_rate_change + 1e-9 && m_hi / b - 1.0 >= -brief.max_rate_change - 1e-9 }
    }).collect();
    // a locked track outside the tempo range cannot be kept
    if let Some(i) = (0..models.len()).find(|&i| reserved[i] && !pool.contains(&i)) {
        return Err(HostError::invalid(format!("locked track '{}' is outside the tempo range at {master:.1} BPM", models[i].title)));
    }
    if pool.is_empty() {
        diag.push(format!("no tracks within ±{:.0}% of {master:.1} BPM", brief.max_rate_change * 100.0));
        if !tools.is_empty() { diag.push("every other candidate is a layer tool; add tracks with a low-end foundation, or set tools_in_main to use them as main tracks".into()); }
        return Ok(PlanResult { status: "infeasible_proven", candidates: vec![], expanded_states: 0, elapsed_ms: 0, planner: PLANNER_VERSION, diagnostics: diag });
    }
    let mut groove = vec![None; models.len()];
    if brief.hardgroove {
        for &i in &pool { groove[i] = hardgroove_fit(&models[i]); }
        let count = groove.iter().flatten().count();
        diag.push(format!("Hardgroove · {count}/{} eligible tracks have usable rhythm patterns. Tracks without measurements get no groove bonus.", pool.len()));
    }
    let es: Vec<f64> = pool.iter().filter_map(|&i| models[i].mean_energy()).collect();
    let emin = es.iter().cloned().fold(f64::INFINITY, f64::min);
    let emax = es.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let mut groove = vec![None; models.len()];
    if brief.hardgroove {
        for &i in &pool { groove[i] = hardgroove_fit(&models[i]); }
        let count = groove.iter().flatten().count();
        diag.push(format!("Hardgroove · {count}/{} eligible tracks have usable rhythm patterns. Tracks without measurements get no groove bonus.", pool.len()));
    }
    let sigs = models.iter().map(crate::models::signature).collect();
    let mut cx = Ctx { m: models, brief, master, emin, erange: (emax - emin).max(1.0), cache: HashMap::new(), sigs, cap: vec![0.0; models.len()], pool_cap: 0.0, groove: groove.clone(), vetoed: 0,
                       memory: HashMap::new(), handovers: HashMap::new(), pool: pool.clone(), end };
    let floor = cx.master_floor(pool.len());
    for &i in &pool {
        let r = floor / models[i].bpm.unwrap();
        let (full, ov) = ((models[i].frames) / r / models[i].sample_rate, (models[i].bar_frames() * 8.0) / r / models[i].sample_rate);
        cx.cap[i] = (full - ov).max(0.0);
    }
    cx.pool_cap = pool.iter().map(|&i| cx.cap[i]).sum();
    let lo = brief.duration_s - brief.tolerance_s;
    let hi = brief.duration_s + brief.tolerance_s;
    // shortest time each island occupies from its first track's entry (fixed internal span + the last
    // track's minimum play, or its full tail when it closes the set); suffix sums bound what is still to come
    let min_play = |cx: &Ctx, i: usize| cx.dur_at(i, 0, 0.0, models[i].bar_frames() * (brief.min_play_bars as f64 + 8.0));
    let mut island_min = Vec::new();
    for (isl, ms) in islands.iter().zip(&isl_models) {
        let mut t = 0.0;
        for (k, p) in isl.steps.iter().enumerate().skip(1) {
            let (f, fe) = (ms[k - 1], isl.steps[k - 1].entry_bar);
            if let Some(j) = p.junction { t += cx.dur_at(f, 0, models[f].bar_frame(fe).unwrap_or(0.0), models[f].bar_frame(j.exit_bar).unwrap_or(0.0)); }
        }
        let (l, le) = (*ms.last().unwrap(), isl.steps.last().unwrap().entry_bar);
        island_min.push(t + if isl.at_end { cx.end_of(l, 0, le, 0) } else { min_play(&cx, l) });
    }
    let rest_min: Vec<f64> = (0..=islands.len()).map(|k| island_min.iter().skip(k).sum()).collect();
    // layers carried over from locked runs: their tracks are already playing on an extra deck
    let layer_tracks: Vec<usize> = islands.iter().flat_map(|i| i.layers.iter()).filter_map(|l| idx(&l.asset_id)).collect();

    // initial states
    let mut beam: Vec<St> = Vec::new();
    let seeds: Vec<usize> = match start { Some(s) => vec![s], None => pool.iter().copied().filter(|&i| !reserved[i]).collect() };
    for s in seeds {
        if !pool.contains(&s) { return Err(HostError::invalid(format!("'{}' is outside the tempo range", models[s].title))); }
        if Some(s) == end && start.is_none() { continue; }
        let mut used = vec![false; models.len()];
        used[s] = true;
        for &i in &layer_tracks { used[i] = true; }
        let entry = opening_run.map(|i| i.steps[0].entry_bar).unwrap_or_else(|| transitions::entry_bars(&models[s], 16).first().copied().unwrap_or(0));
        let fav0 = if brief.favourites.contains(&models[s].id) { PREFERENCE_BONUS } else { 0.0 };
        let mut st = St { steps: vec![(s, entry, None)], last_start: 0.0, used, tsum: 0.0, worst: 0.0, jpen: 0.0, jn: 0.0, pref: fav0 + 0.08 * groove[s].unwrap_or_default(), used_cap: cx.cap[s], close: None, end_pen: 0.0, reuse: 0.0,
                          tag: vec![opening_run.map(|_| (0, 0))], next_island: 0 };
        if let Some(isl) = opening_run { replay_island(&cx, &mut st, 0, &isl_models[0], &isl.steps)?; }
        beam.push(st);
    }
    let space = Space { pool: &pool, end, lo, hi, t_start, islands, isl_models: &isl_models, reserved: &reserved, rest_min: &rest_min, closing_run };
    let none = vec![false; models.len()];
    let (mut complete, mut expanded, timed_out) = search(&mut cx, &space, beam.clone(), &none);
    if timed_out { diag.push("time budget reached; returning best complete plans found".into()); }
    if let (Some(max), true) = (brief.lead_overlap_max_s, cx.vetoed > 0) {
        diag.push(format!("{} junction candidate(s) dropped: lead/vocal-like lines would sound together for more than {max:.1} s (lead_overlap_max_s = null lifts the veto)", cx.vetoed));
    }
    complete.sort_by(|a, b| q(b).partial_cmp(&q(a)).unwrap());
    // With chapters, build the best few complete sequences, re-rank them by score minus the chapter penalty, then apply
    // the usual alternative rules. This re-ranks the beam's results; it does not change the search itself.
    let mut pre: HashMap<usize, Candidate> = HashMap::new();
    if !brief.chapters.is_empty() {
        complete.truncate(12);
        let mut built: Vec<Option<Candidate>> = Vec::new();
        for (i, c) in complete.iter().enumerate() { built.push(build_candidate(&mut cx, c, i, brief, islands).ok()); }
        let mut idx: Vec<usize> = (0..complete.len()).collect();
        let key = |i: usize| q(&complete[i]) - built[i].as_ref().map_or(f64::INFINITY, |c| c.chapter_penalty);
        idx.sort_by(|&a, &b| key(b).partial_cmp(&key(a)).unwrap_or(std::cmp::Ordering::Equal));
        let mut taken: Vec<Option<St>> = complete.drain(..).map(Some).collect();
        for (new, i) in idx.into_iter().enumerate() {
            complete.push(taken[i].take().unwrap());
            if let Some(c) = built[i].take() { pre.insert(new, c); }
        }
    }
    // Alternatives are different sets, not re-timings of one: each must differ from every option already
    // chosen in at least a third of its tracks. Only when the pool cannot supply that (small crates) do
    // other orders of largely the same tracks fill the remaining places — never the same order twice.
    let want = brief.alternatives.max(1);
    let seq = |s: &St| -> Vec<usize> { s.steps.iter().map(|x| x.0).collect() };
    let mut chosen: Vec<usize> = Vec::new();
    for i in 0..complete.len() {
        if chosen.len() >= want { break; }
        if chosen.iter().all(|&o| track_distance(&complete[i], &complete[o]) >= MIN_ALTERNATIVE_DISTANCE - 1e-9) { chosen.push(i); }
    }
    // the beam tends to converge on one route: when that leaves fewer clearly different options than asked,
    // search again with a ranking cost on the tracks of the options already chosen (anchors excepted)
    let anchors: Vec<usize> = [start, end].into_iter().flatten().chain((0..models.len()).filter(|&i| reserved[i])).collect();
    let mut passes = 0;
    while chosen.len() < want && !chosen.is_empty() && passes < want - 1 && t_start.elapsed().as_millis() < brief.time_budget_ms as u128 {
        passes += 1;
        let mut reuse = vec![false; models.len()];
        for &o in &chosen { for x in &complete[o].steps { if !anchors.contains(&x.0) { reuse[x.0] = true; } } }
        let init: Vec<St> = beam.iter().cloned().map(|mut st| { if reuse[st.steps[0].0] { st.reuse = 1.0; } st }).collect();
        let (mut more, e, _) = search(&mut cx, &space, init, &reuse);
        expanded += e;
        more.sort_by(|a, b| rank(b).partial_cmp(&rank(a)).unwrap());
        let Some(pick) = more.into_iter().find(|c| chosen.iter().all(|&o| track_distance(c, &complete[o]) >= MIN_ALTERNATIVE_DISTANCE - 1e-9)) else { break };
        complete.push(pick);
        chosen.push(complete.len() - 1);
    }
    let clearly_different = chosen.len();
    for i in 0..complete.len() {
        if chosen.len() >= want { break; }
        if chosen.contains(&i) { continue; }
        let si = seq(&complete[i]);
        if chosen.iter().all(|&o| seq(&complete[o]) != si) { chosen.push(i); }
    }
    if clearly_different < chosen.len() {
        diag.push(format!("only {clearly_different} clearly different set(s) fit this brief; option(s) {}–{} reuse most of the same tracks in another order (more tempo-reachable tracks, a wider tempo range or a longer time budget give more variety)", clearly_different + 1, chosen.len()));
    }
    let mut candidates = Vec::new();
    for (k, &i) in chosen.iter().enumerate() {
        // reuse the candidate built for the chapter re-rank (id renumbered), otherwise build it now
        let mut c = match pre.remove(&i) { Some(c) => c, None => build_candidate(&mut cx, &complete[i], k, brief, islands)? };
        c.id = format!("cand-{k}");
        if k > 0 {
            let first = &complete[chosen[0]];
            c.shared_with_first = complete[i].steps.iter().filter(|x| first.steps.iter().any(|y| y.0 == x.0)).count() as f64 / complete[i].steps.len() as f64;
        }
        candidates.push(c);
    }
    let status = if !candidates.is_empty() { "estimated" } else { "no_solution_within_budget" };
    if candidates.is_empty() {
        diag.push(if islands.is_empty() { "no sequence met duration/anchor/tempo constraints; widen tolerance, tempo range or pool".into() }
                  else { "no sequence fits around the locked tracks within the duration window; widen the tolerance, unlock a track or allow more tracks".into() });
    }
    Ok(PlanResult { status, candidates, expanded_states: expanded, elapsed_ms: t_start.elapsed().as_millis(), planner: PLANNER_VERSION, diagnostics: diag })
}

/// The search space shared by every pass of one plan.
struct Space<'a> {
    pool: &'a [usize], end: Option<usize>, lo: f64, hi: f64, t_start: Instant,
    /// locked runs (in set order), their model indices, the reserved tracks, and the minimum time still owed to runs k..
    islands: &'a [Island], isl_models: &'a [Vec<usize>], reserved: &'a [bool], rest_min: &'a [f64], closing_run: bool,
}

/// One beam search from `init`; tracks flagged in `reuse` cost ranking (diversity passes). Returns the complete
/// states found, the number of expansions and whether the time budget ran out.
fn search(cx: &mut Ctx, sp: &Space, mut beam: Vec<St>, reuse: &[bool]) -> (Vec<St>, usize, bool) {
    let (brief, models, pool, end, lo, hi) = (cx.brief, cx.m, sp.pool, sp.end, sp.lo, sp.hi);
    let mut complete: Vec<St> = Vec::new();
    let mut expanded = 0usize;
    let mut timed_out = false;
    while !beam.is_empty() {
        let mut next: Vec<St> = Vec::new();
        for s in &beam {
            if sp.t_start.elapsed().as_millis() as u64 > brief.time_budget_ms { timed_out = true; break; }
            let (l, le, ref jin) = *s.steps.last().unwrap();
            let lt = &models[l];
            let p = s.steps.len() - 1;
            let in_n = jin.as_ref().map(|j| j.0.overlap_bars as i64).unwrap_or(0);
            let all_attached = s.next_island == sp.islands.len();
            // a closing run ends the set as soon as it is attached
            let closed = sp.closing_run && all_attached;
            // close here: last track plays to its end
            let total = s.last_start + cx.end_of(l, p, le, in_n);
            let may_close = (end.is_none() || end == Some(l)) && s.steps.len() > 1 && all_attached;
            if may_close && total >= lo && total <= hi {
                let mut c = s.clone();
                let jp = cx.journey(l, le, lt.bar_count(), s.last_start, total);
                c.jpen += jp; c.jn += 1.0;
                complete.push(c);
            } else if may_close && total > hi && brief.fade_end && !sp.closing_run {
                // the natural end overshoots the window: close earlier with a fade on a phrase boundary
                for (x, n, pen) in cx.fade_closes(l, p, le, in_n, s.last_start, lo, hi) {
                    let mut c = s.clone();
                    let t_end = s.last_start + cx.span(l, p, le, in_n, lt.bar_frame(x + n as i64).unwrap_or(lt.frames).min(lt.frames));
                    c.jpen += cx.journey(l, le, x + n as i64, s.last_start, t_end) + cx.pace_penalty(x + n as i64 / 2 - le);
                    c.jn += 1.0;
                    c.close = Some((x, n));
                    c.end_pen = pen;
                    complete.push(c);
                }
            }
            if end == Some(l) || closed { continue; }
            let exit_min = le + brief.min_play_bars.max(in_n + 4);
            for &c in pool {
                if s.used[c] { continue; }
                // a locked track only enters as the first track of the next locked run
                let attach = sp.reserved[c].then_some(s.next_island).filter(|&k| k < sp.islands.len() && sp.isl_models[k][0] == c);
                if sp.reserved[c] && attach.is_none() { continue; }
                let is_end = end == Some(c);
                if is_end && !all_attached { continue; }
                let fixed_entry = attach.map(|k| sp.islands[k].steps[0].entry_bar);
                for (j, est) in cx.junctions(l, p, le, exit_min, c, fixed_entry) {
                    expanded += 1;
                    let t_exit = s.last_start + cx.span(l, p, le, in_n, lt.bar_frame(j.exit_bar).unwrap_or(0.0));
                    let c_end = cx.end_of(c, p + 1, j.entry_bar, j.overlap_bars as i64);
                    // the incoming must still be able to finish within the window
                    let min_after = if is_end && !brief.fade_end { c_end } else if attach.is_some() { 0.0 } else { cx.dur_at(c, p + 1, 0.0, models[c].bar_frames() * (brief.min_play_bars as f64 + 8.0)) };
                    if t_exit + min_after + sp.rest_min[attach.unwrap_or(s.next_island)] > hi { continue; }
                    if is_end && t_exit + c_end < lo { continue; }
                    let j = cx.best_reveal(l, c, j, t_exit);
                    // admissible remaining-duration bound: even playing every unused track in full could not reach `lo`
                    if end.is_none() && t_exit + c_end + (cx.pool_cap - s.used_cap - cx.cap[c]).max(0.0) < lo { continue; }
                    let mut n = s.clone();
                    n.used[c] = true;
                    n.used_cap += cx.cap[c];
                    if reuse[c] { n.reuse += 1.0; }
                    n.tsum += est.score;
                    if let Some(fit) = cx.groove[c] {
                        n.pref += 0.08 * fit;
                        if cx.groove[l].is_some() { n.pref += hardgroove_pair(lt, &models[c]); }
                    }
                    n.worst = n.worst.max(est.worst);
                    if brief.favourites.contains(&models[c].id) { n.pref += PREFERENCE_BONUS; }
                    if brief.preferred_recipes.contains(&j.recipe) { n.pref += PREFERENCE_BONUS; }
                    // predictability: the same recipe and overlap as the previous junction (and the one before)
                    let same = |x: Option<&(Junction, Estimate)>| x.is_some_and(|(p, _)| p.recipe == j.recipe && p.overlap_bars == j.overlap_bars);
                    let rep = if same(jin.as_ref()) { REPEAT_PENALTY * if s.steps.len() >= 2 && same(s.steps[s.steps.len() - 2].2.as_ref()) { 2.0 } else { 1.0 } } else { 0.0 };
                    n.jpen += cx.journey(l, le, j.exit_bar + j.overlap_bars as i64, s.last_start, t_exit) + cx.development_penalty(&s.steps, c)
                        + cx.pace_penalty(j.exit_bar + j.overlap_bars as i64 / 2 - le) + rep + cx.shape_penalty(l, c, &j, t_exit);
                    n.jn += 1.0;
                    n.steps.push((c, j.entry_bar, Some((j, est))));
                    n.last_start = t_exit;
                    if let Some(k) = attach {
                        n.tag.push(Some((k, 0)));
                        n.jpen += ISLAND_SHIFT_WEIGHT * (t_exit - sp.islands[k].orig_start_s).abs() / brief.duration_s;
                        if replay_island(cx, &mut n, k, &sp.isl_models[k], &sp.islands[k].steps).is_err() { continue; }
                        // a closing run must land inside the window
                        if sp.islands[k].at_end {
                            let (ll, lle, ref ljin) = *n.steps.last().unwrap();
                            let lin = ljin.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0);
                            let tot = n.last_start + cx.end_of(ll, n.steps.len() - 1, lle, lin);
                            if tot < lo || tot > hi { continue; }
                        }
                    } else {
                        n.tag.push(None);
                    }
                    next.push(n);
                }
            }
        }
        if timed_out { break; }
        // rank, then diversify: at most two states per (last track, entry bar)
        next.sort_by(|a, b| {
            let (qa, qb) = (rank(a) + jitter(brief.seed, a.steps.last().unwrap().0), rank(b) + jitter(brief.seed, b.steps.last().unwrap().0));
            qb.partial_cmp(&qa).unwrap()
        });
        // diversity: at most two states per (last track, entry bar, elapsed time) — time must be part of
        // the key, otherwise alternative exit points (different set lengths) collapse into one
        let mut per: HashMap<(usize, i64, i64), usize> = HashMap::new();
        next.retain(|s| { let k = (s.steps.last().unwrap().0, s.steps.last().unwrap().1, s.last_start.round() as i64); let c = per.entry(k).or_default(); *c += 1; *c <= 2 });
        // keep the best states by quality, but reserve a third of the beam for the states furthest
        // along in time: long sets need long-play routes even when shorter plays score slightly better
        let w = brief.beam_width.max(1);
        if next.len() > w {
            let keep_q = (w * 2).div_ceil(3).max(1);
            let mut rest = next.split_off(keep_q);
            rest.sort_by(|a, b| b.last_start.partial_cmp(&a.last_start).unwrap());
            rest.truncate(w - keep_q);
            next.extend(rest);
        }
        beam = next;
    }
    (complete, expanded, timed_out)
}

/// Replaces step `i` of `cand` with its runner-up and re-plans everything after it (ADR-105).
pub fn swap_step(models: &[TrackModel], brief: &Brief, cand: &Candidate, i: usize) -> Result<PlanResult> {
    let ru = cand.anticipation.get(i).and_then(|w| w.as_ref()).and_then(|w| w.runner_up.as_ref())
        .ok_or_else(|| HostError::invalid("this step has no runner-up to swap in"))?;
    // the steps before `i` and the runner-up form one locked run at the start (replayed exactly); the rest is re-planned
    let mut steps: Vec<LockedStep> = cand.steps[..i].iter().enumerate()
        .map(|(k, s)| LockedStep { placement_id: format!("swap-{k}"), asset_id: s.asset_id.clone(), entry_bar: s.entry_bar, junction: s.junction }).collect();
    steps.push(LockedStep { placement_id: format!("swap-{i}"), asset_id: ru.asset_id.clone(), entry_bar: ru.entry_bar, junction: Some(ru.junction) });
    let run = Island { steps, at_start: true, at_end: false, orig_start_s: 0.0, orig_out_start: 0, layers: vec![] };
    plan_with_locks(models, brief, &[run])
}

fn build_candidate(cx: &mut Ctx, s: &St, k: usize, brief: &Brief, islands: &[Island]) -> Result<Candidate> {
    let fs = brief.project_rate as f64;
    let m = cx.m;
    let steps: Vec<Step> = {
        let mut out = Vec::new();
        let mut t = 0.0;
        for (i, (ti, e, j)) in s.steps.iter().enumerate() {
            if i > 0 {
                let (pi, pe, ref pj) = s.steps[i - 1];
                let jj = j.as_ref().unwrap().0;
                let pin = pj.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0);
                t += cx.span(pi, i - 1, pe, pin, m[pi].bar_frame(jj.exit_bar).unwrap_or(0.0));
            }
            let locked_id = s.tag[i].map(|(k, mi)| islands[k].steps[mi].placement_id.clone());
            out.push(Step { asset_id: m[*ti].id.clone(), title: m[*ti].title.clone(), entry_bar: *e, junction: j.as_ref().map(|x| x.0), estimate: j.as_ref().map(|x| x.1.clone()), rate: cx.rate_at(*ti, i), start_s: t, locked_id });
        }
        out
    };
    let ending = match s.close { Some((bar, bars)) => Ending::FadeOut { bar, bars }, None => Ending::PlayOut };
    let mut sched = build_schedule(m, &steps, fs as u32, ending)?;
    let decks = brief.max_decks.clamp(2, 4);
    let used: Vec<String> = steps.iter().map(|s| s.asset_id.clone()).collect();
    // excluded tracks (explicit avoid, user exclusions) are never layer material either
    let blocked: Vec<String> = used.iter().chain(brief.exclude.iter()).cloned().collect();
    // protected spans: each locked run plays unchanged from the end of the transition into it to the
    // start of the transition out of it; its accepted layers move with it, and no new layer enters it
    let seg_of = |i: usize| sched.segments.iter().find(|g| g.id == format!("p{i}")).cloned();
    let mut protected = Vec::new();
    let mut fixed: Vec<crate::layering::Layer> = Vec::new();
    for (k, isl) in islands.iter().enumerate() {
        let members: Vec<usize> = (0..s.tag.len()).filter(|&i| s.tag[i].is_some_and(|t| t.0 == k)).collect();
        let (Some(&f), Some(&e)) = (members.first(), members.last()) else { continue };
        let a = if f == 0 { 0 } else { seg_of(f - 1).map(|g| g.out_end).unwrap_or(0) };
        let b = seg_of(e + 1).map(|g| g.out_start).unwrap_or(sched.total_frames);
        protected.push((a, b));
        let shift = seg_of(f).map(|g| g.out_start).unwrap_or(0) - isl.orig_out_start;
        for l in &isl.layers {
            let mut l = l.clone();
            l.out_start += shift; l.out_end += shift;
            if l.out_start >= a && l.out_end <= b { fixed.push(l); }
        }
    }
    let layers = crate::layering::add_layers(m, &mut sched, &blocked, &fixed, &protected, crate::layering::LayerOptions {
        max_decks: decks, max_layers: brief.max_layers, max_rate_change: brief.max_rate_change, master_bpm: cx.master, lead_max_s: brief.lead_overlap_max_s, loops: brief.layer_loops },
        cx.shape().map(|t| crate::layering::LayerExpect { target: t, duration_s: brief.duration_s, weights: brief.stream_weights }));
    let frames: HashMap<String, f64> = m.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let mut issues = schedule::validate(&sched, &frames, brief.max_rate_change, decks as usize);
    // tempo ride: the validator checks each deck's clock; this checks that the two decks' beats coincide over every overlap
    if brief.tempo_ride != 0.0 {
        for (i, st) in steps.iter().enumerate().skip(1) {
            let Some(j) = st.junction else { continue };
            let (Some(a), Some(b)) = (m.iter().find(|t| t.id == steps[i - 1].asset_id), m.iter().find(|t| t.id == st.asset_id)) else { continue };
            let err = transitions::overlap_beat_error(a, b, &j, &sched.segments[i - 1], &sched.segments[i], fs);
            if !err.is_some_and(|e| e <= RIDE_ALIGN_FRAMES) {
                issues.push(Issue { severity: "error", code: "ride_alignment", message: format!("transition {i}: the decks' beats drift apart by {} frames during the tempo ride (limit {RIDE_ALIGN_FRAMES})", err.map(|e| format!("{e:.1}")).unwrap_or("?".into())) });
            }
        }
    }
    let n = (steps.len() - 1).max(1) as f64;
    let jp = if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 };
    let tracks: Vec<&TrackModel> = s.steps.iter().map(|x| &m[x.0]).collect();
    let played: Vec<(i64, i64)> = s.steps.iter().enumerate().map(|(i, x)| {
        let exit = s.steps.get(i + 1).and_then(|n| n.2.as_ref()).map(|j| j.0.exit_bar + j.0.overlap_bars as i64)
            .unwrap_or_else(|| s.close.map(|(b, n)| b + n as i64).unwrap_or(m[x.0].bar_count()));
        (x.1, exit)
    }).collect();
    let development = crate::models::development(&tracks, &played);
    // audible share of each track: up to the middle of its outgoing overlap
    let mean_play_bars = s.steps.iter().enumerate().map(|(i, x)| {
        let out = s.steps.get(i + 1).and_then(|n| n.2.as_ref()).map(|j| j.0.exit_bar + j.0.overlap_bars as i64 / 2).unwrap_or(played[i].1);
        (out - x.1) as f64
    }).sum::<f64>() / s.steps.len() as f64;
    let starts: Vec<f64> = steps.iter().map(|x| x.start_s).collect();
    let anticipation: Vec<Option<StepWhy>> = (0..s.steps.len()).map(|i| if i == 0 { None } else { cx.step_why(&s.steps, i, &starts) }).collect();
    let (lanes, cpen) = if brief.chapters.is_empty() { (vec![], 0.0) } else {
        let pl: Vec<(String, &TrackModel)> = s.steps.iter().enumerate().map(|(i, x)| (format!("p{i}"), &m[x.0])).collect();
        let r = crate::chapters::evaluate(&brief.chapters, &sched, &pl);
        let p = crate::chapters::penalty(&r);
        (r, p)
    };
    Ok(Candidate {
        id: format!("cand-{k}"), status: if schedule::has_errors(&issues) { "failed" } else { "estimated" },
        duration_s: sched.total_frames as f64 / fs, master_bpm: cx.master, end_master_bpm: cx.master_at(steps.len() - 1),
        transition_mean: s.tsum / n, worst_transition: s.worst, journey_penalty: jp, chapter_lanes: lanes, chapter_penalty: cpen, score: q(s), schedule: sched, issues, steps, development, layers,
        ending, shared_with_first: 0.0, mean_play_bars, anticipation,
    })
}

/// Builds the output schedule for an ordered list of steps (alternating decks).
pub use crate::transitions::{auto_trim_db, TARGET_LUFS, TRUE_PEAK_CEILING_DBTP};

/// The ending a built schedule uses, so a rebuild (repair of a middle region) keeps it: a fade-out is recovered from
/// the "end" automation on the last main segment, counted back from its end at its steady rate, to the nearest bars.
pub fn ending_of(models: &[TrackModel], sched: &Schedule) -> Ending {
    let Some(t0) = sched.automation.iter().filter(|a| a.owner == "end").map(|a| a.frame).min() else { return Ending::PlayOut };
    let Some(seg) = sched.segments.iter().filter(|s| s.deck < 2).max_by_key(|s| s.out_end) else { return Ending::PlayOut };
    let Some(t) = models.iter().find(|m| m.id == seg.asset_id) else { return Ending::PlayOut };
    let per_out = seg.rate * seg.source_rate / sched.rate_hz.max(1) as f64;
    let f0 = seg.source_end - (seg.out_end - t0) as f64 * per_out;
    let near = |f: f64| (0..=t.bar_count()).filter_map(|b| t.bar_frame(b).map(|x| (b, (x - f).abs()))).min_by(|a, b| a.1.total_cmp(&b.1)).map(|x| x.0).unwrap_or(0);
    let (bar, end) = (near(f0), near(seg.source_end));
    Ending::FadeOut { bar, bars: (end - bar).max(1) as u32 }
}

pub fn build_schedule(m: &[TrackModel], steps: &[Step], fs: u32, ending: Ending) -> Result<Schedule> {
    let fsf = fs as f64;
    let find = |id: &str| m.iter().find(|t| t.id == id).ok_or_else(|| HostError::not_found("track"));
    let mut auto = Vec::new();
    set(&mut auto, "init", 0, Control::Fader, 0, 1.0);
    set(&mut auto, "init", 1, Control::Fader, 0, 0.0);
    let first = find(&steps[0].asset_id)?;
    let src0 = first.bar_frame(steps[0].entry_bar).unwrap_or(0.0).max(0.0);
    let mut cur = DeckSegment { id: "p0".into(), deck: 0, asset_id: first.id.clone(), source_start: src0, source_end: src0, source_rate: first.sample_rate, out_start: 0, out_end: 0, rate: steps[0].rate, rate_steps: vec![], repeats: 1 };
    let mut segs = Vec::new();
    for (i, st) in steps.iter().enumerate().skip(1) {
        let a = find(&steps[i - 1].asset_id)?;
        let b = find(&st.asset_id)?;
        let j = st.junction.ok_or_else(|| HostError::invalid("missing junction"))?;
        let o = Outgoing::of(&cur);
        // a tempo ride: the master tempo changes across this overlap (steady master of each track = rate × native BPM)
        let ride = match (a.bpm, b.bpm) { (Some(ba), Some(bb)) => Some(transitions::Ride { from_bpm: steps[i - 1].rate * ba, to_bpm: st.rate * bb }), _ => None };
        let (mut nb, _ov, a_end, a_steps) = transitions::apply(&o, a, b, &j, st.rate, 1 - cur.deck, fsf, &format!("t{i}"), &mut auto, ride)?;
        cur.rate_steps.extend(a_steps);
        transitions::finish_segment(&mut cur, a_end, fsf);
        segs.push(cur);
        nb.id = format!("p{i}");
        cur = nb;
    }
    let last = find(&cur.asset_id)?;
    match ending {
        Ending::PlayOut => transitions::finish_segment(&mut cur, last.frames, fsf),
        Ending::FadeOut { bar, bars } => {
            let (f0, f1) = (last.bar_frame(bar).ok_or_else(|| HostError::invalid("fade bar"))?, last.bar_frame(bar + bars as i64).ok_or_else(|| HostError::invalid("fade bar"))?.min(last.frames));
            let o = Outgoing::of(&cur);
            let t0 = transitions::out_frame(&o, last, f0, fsf).round() as i64;
            transitions::finish_segment(&mut cur, f1, fsf);
            schedule::ramp(&mut auto, "end", cur.deck, Control::Fader, t0, cur.out_end, 1.0, 0.0, schedule::Curve::EqualPowerOut);
        }
    }
    segs.push(cur);
    for sg in &segs {
        let t = find(&sg.asset_id)?;
        set(&mut auto, "gain", sg.deck, Control::Trim, sg.out_start, auto_trim_db(t));
    }
    let total = segs.iter().map(|s| s.out_end).max().unwrap_or(0);
    Ok(Schedule { rate_hz: fs, total_frames: total, segments: segs, automation: auto })
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::features::{Bars, CuePoint, Segment};

    /// Constant-tempo synthetic model (120 BPM at 44.1 kHz: one bar = 2 s).
    pub(crate) fn synth(id: &str, nbars: i64, segs: &[(i64, i64, &str)], cues: &[(i64, &str, f64)]) -> TrackModel {
        let sr = 44100.0;
        let fpb = 22050.0;
        let off = 1000.0;
        let beats: Vec<f64> = (0..=nbars * 4).map(|k| off + k as f64 * fpb).collect();
        let bib: Vec<i32> = (0..=nbars * 4).map(|k| (k % 4) as i32).collect();
        let n = nbars as usize;
        let bars = Bars {
            start_frame: (0..n).map(|k| off + k as f64 * 4.0 * fpb).collect(),
            rms_db: vec![45.0; n], low_db: vec![44.0; n], lowmid_db: vec![25.0; n], mid_db: vec![10.0; n], high_db: vec![15.0; n],
            hat_activity: vec![0.2; n], kick_on: vec![true; n], centroid_hz: vec![1500.0; n], ..Default::default()
        };
        TrackModel {
            id: id.into(), stem_of: None, sha256: format!("sha-{id}"), title: id.into(), artist: None, sample_rate: sr, frames: off + nbars as f64 * 4.0 * fpb + 1000.0,
            grid_id: Some(format!("g-{id}")), analysis_id: None, grid_status: "estimated".into(), grid_confidence: 0.9, bpm: Some(120.0),
            frames_per_beat: Some(fpb), beats, beat_in_bar: bib, key: Some("Am".into()), camelot: Some("8A".into()), key_confidence: Some(0.5),
            lufs: Some(-9.0), true_peak_dbtp: Some(-0.5), lra: Some(3.0), centroid_hz: Some(1500.0), low_share: Some(0.8), stereo_correlation: Some(0.9), bars, groove: None, tension: vec![],
            segments: segs.iter().map(|s| Segment { start_bar: s.0, end_bar: s.1, label: s.2.into(), energy_db: 45.0, kick_ratio: 1.0 }).collect(),
            cues: cues.iter().map(|c| CuePoint { bar: c.0, frame: off + c.0 as f64 * 4.0 * fpb, role: c.1.into(), score: c.2 }).collect(),
            passages: vec![],
        }
    }

    fn counterexample() -> (Vec<TrackModel>, Brief) {
        let a = synth("A", 64, &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")], &[(0, "entry", 0.9), (48, "exit", 0.9)]);
        let b = synth("B", 128, &[(0, 16, "intro"), (16, 64, "core"), (64, 112, "stable_groove"), (112, 128, "outro")],
                      &[(0, "entry", 0.9), (64, "percussion_entry", 0.8), (112, "exit", 0.9)]);
        let z = synth("Z", 54, &[(0, 16, "intro"), (16, 54, "core")], &[(0, "entry", 0.9)]);
        let brief = Brief {
            duration_s: 300.0, tolerance_s: 10.0, pool: None, start: Some("A".into()), end: Some("Z".into()), exclude: vec![], master_bpm: None,
            max_rate_change: 0.06, recipes: Some(vec![Recipe::BassSwap, Recipe::Blend]), energy_corridor: vec![], seed: 7, beam_width: 1,
            alternatives: 3, min_play_bars: 32, time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, hardgroove: false, max_decks: 2, max_layers: 8,
            // the SET_MAKER.md counterexample assumes tracks play out (a fade ending would rescue the dead end)
            target_play_bars: None, fade_end: false, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(crate::models::LEAD_OVERLAP_MAX_S), layer_loops: true,
            expectation_target: None, stream_weights: None, chapters: vec![],
        };
        (vec![a, b, z], brief)
    }

    /// synth() plus an analysis-v2 groove signature (kick on quarters; hats on `hats` steps)
    pub(crate) fn with_groove(mut t: TrackModel, hats: &[usize]) -> TrackModel {
        let n = t.bars.start_frame.len();
        let mut low = [0.0; 16]; for s in [0, 4, 8, 12] { low[s] = 1.0; }
        let mut high = [0.0; 16]; for &s in hats { high[s] = 1.0; }
        t.groove = Some(crate::features::Groove { low_pattern: low, high_pattern: high, recurrence: [0.9; 5], ..Default::default() });
        t.bars.bark_db = vec![[40.0; 24]; n];
        t
    }

    #[test]
    fn anticipation_shape_steers_material_and_influence_zero_changes_nothing() {
        use crate::shape::{preset, ExpectationTarget};
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m = vec![with_groove(synth("A", 64, segs, cues), &[2, 6, 10, 14]), with_groove(synth("SAME", 64, segs, cues), &[2, 6, 10, 14]),
                     with_groove(synth("DIFF", 64, segs, cues), &[1, 3, 5, 7, 9, 11, 13, 15])];
        let mut brief = counterexample().1;
        brief.end = None; brief.duration_s = 230.0; brief.tolerance_s = 30.0; brief.beam_width = 8; brief.alternatives = 1;
        let run = |b: &Brief| plan(&m, b).unwrap().candidates.into_iter().next().unwrap();
        let shaped = |name: &str, influence: f64| { let mut b = brief.clone(); b.expectation_target = Some(ExpectationTarget { points: preset(name).unwrap(), pinned: vec![], influence }); b };
        assert_eq!(run(&shaped("hypnotic", 1.0)).steps[1].asset_id, "SAME", "a hypnotic shape keeps the groove");
        assert_eq!(run(&shaped("exploratory", 1.0)).steps[1].asset_id, "DIFF", "an exploratory shape brings in the new groove");
        // why panel: the model's numbers for the chosen handover and the runner-up; swapping it in re-plans from there
        let hyp = run(&shaped("hypnotic", 1.0));
        let why = hyp.anticipation[1].as_ref().expect("why for a shaped step");
        let ru = why.runner_up.as_ref().expect("a runner-up");
        assert_eq!(ru.asset_id, "DIFF");
        assert!(why.local_score >= ru.local_score && why.surprise < ru.surprise.unwrap(), "{why:?}");
        assert!((why.target - 0.11).abs() < 0.02, "hypnotic target near 0.1: {}", why.target);
        let sw = swap_step(&m, &shaped("hypnotic", 1.0), &hyp, 1).unwrap();
        assert_eq!(sw.candidates[0].steps[1].asset_id, "DIFF", "swapped in as a normal proposal");
        assert!(run(&brief).anticipation.iter().all(|w| w.is_none()), "no shape, no why");
        assert!(run(&brief).steps.iter().all(|s| s.junction.is_none_or(|j| j.reveal == transitions::Reveal::Phrase)), "no shape, usual reveal");
        let (none, zero) = (run(&brief), run(&shaped("exploratory", 0.0)));
        assert_eq!(serde_json::to_string(&none.steps).unwrap(), serde_json::to_string(&zero.steps).unwrap(), "influence 0 = no shape");
        assert_eq!(none.score, zero.score);
    }

    #[test]
    fn chapters_rerank_alternatives_without_breaking_the_classic_path() {
        use crate::chapters::{Chapter, Goal, Intent};
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let mut ms = Vec::new();
        for (k, name) in ["A", "B", "C", "D", "E"].iter().enumerate() {
            let mut t = synth(name, 64, segs, cues);
            t.bars.low_db = (0..64).map(|i| 40.0 + ((i + k * 7) % 16) as f64).collect();
            ms.push(t);
        }
        let mut brief = counterexample().1;
        brief.end = None; brief.start = None; brief.duration_s = 230.0; brief.tolerance_s = 40.0; brief.beam_width = 8; brief.alternatives = 3; brief.recipes = None;
        let classic = plan(&ms, &brief).unwrap();
        assert!(classic.candidates.iter().all(|c| c.chapter_lanes.is_empty() && c.chapter_penalty == 0.0), "no chapters: classic path unchanged");
        brief.chapters = vec![Chapter { id: "c1".into(), from_frame: 0, until_frame: 44100 * 100, intent: Intent::Hold,
            goals: [("low_pulse".to_string(), Goal { min: 0.4, max: 0.6, weight: 1.0 })].into(), reference_placement_id: None, fixed_landing_frame: None }];
        let r = plan(&ms, &brief).unwrap();
        assert!(!r.candidates.is_empty());
        assert!(r.candidates.iter().all(|c| !c.chapter_lanes.is_empty() && c.chapter_penalty.is_finite()));
        let key = |c: &Candidate| c.score - c.chapter_penalty;
        assert!(r.candidates.windows(2).all(|w| key(&w[0]) >= key(&w[1]) - 1e-12), "ordered by score minus chapter penalty");
        assert_eq!(r.candidates.iter().map(|c| c.id.clone()).collect::<Vec<_>>(), (0..r.candidates.len()).map(|k| format!("cand-{k}")).collect::<Vec<_>>());
    }

    #[test]
    fn hardgroove_uses_evidence_without_forcing_tempo_or_changing_legacy_plans() {
        let (mut m, mut b) = counterexample();
        b.beam_width = 8;
        let old = serde_json::to_string(&b).unwrap();
        assert!(!old.contains("hardgroove"));
        assert!(!serde_json::from_str::<Brief>(&old).unwrap().hardgroove);
        let classic = plan(&m, &b).unwrap();
        b.hardgroove = true;
        let neutral = plan(&m, &b).unwrap();
        assert_eq!(classic.candidates[0].score, neutral.candidates[0].score);
        for t in &mut m { *t = with_groove(t.clone(), &[2, 6, 10, 14]); }
        let mut reply = with_groove(m[0].clone(), &[1, 5, 9, 13]);
        assert!(hardgroove_pair(&m[0], &reply) > hardgroove_pair(&m[0], &m[0]));
        let base = hardgroove_fit(&reply).unwrap();
        reply.groove.as_mut().unwrap().swing_ms = Some(0.07 * 30000.0 / reply.bpm.unwrap());
        assert!(hardgroove_fit(&reply).unwrap() > base);
        reply.groove.as_mut().unwrap().high_pattern[0] = f64::NAN;
        assert!(hardgroove_fit(&reply).is_none());
        let ranked = plan(&m, &b).unwrap();
        assert!(ranked.diagnostics.iter().any(|s| s.starts_with("Hardgroove")));
        b.hardgroove = false;
        let plain = plan(&m, &b).unwrap();
        assert!(ranked.candidates[0].score > plain.candidates[0].score);
        assert_eq!(ranked.candidates[0].master_bpm, plain.candidates[0].master_bpm);
    }

    #[test]
    fn hardgroove_prefers_a_swung_candidate_on_a_tie_and_respects_exclusions() {
        let segs = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let mut m = ["A", "STRAIGHT", "SWUNG"].map(|name| with_groove(synth(name, 64, segs, cues), &[1, 5, 9, 13]));
        m[2].groove.as_mut().unwrap().swing_ms = Some(0.06 * 30000.0 / m[2].bpm.unwrap());
        let mut b = counterexample().1;
        b.end = None;
        b.duration_s = 230.0;
        b.tolerance_s = 30.0;
        b.beam_width = 8;
        b.hardgroove = true;
        b.energy_corridor = journey_preset("hardgroove");
        b.novelty_target = journey_novelty("hardgroove");
        let pick = |b: &Brief| plan(&m, b).unwrap().candidates[0].steps[1].asset_id.clone();
        assert_eq!(pick(&b), "SWUNG");
        b.exclude = vec!["SWUNG".into()];
        assert_eq!(pick(&b), "STRAIGHT");
    }

    #[test]
    fn novelty_pacing_steers_material_choice() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m = vec![with_groove(synth("A", 64, segs, cues), &[2, 6, 10, 14]), with_groove(synth("SAME", 64, segs, cues), &[2, 6, 10, 14]),
                     with_groove(synth("DIFF", 64, segs, cues), &[1, 3, 5, 7, 9, 11, 13, 15])];
        let mut brief = counterexample().1;
        brief.end = None; brief.duration_s = 230.0; brief.tolerance_s = 30.0; brief.beam_width = 8; brief.alternatives = 1;
        let pick = |b: &Brief| { let r = plan(&m, b).unwrap(); (r.candidates[0].steps[1].asset_id.clone(), r.candidates[0].development.clone()) };
        brief.novelty_target = Some(0.0);
        let (calm, dev) = pick(&brief);
        assert_eq!(calm, "SAME", "a hypnotic target keeps the material");
        assert_eq!(dev.novelty.len(), 2);
        brief.novelty_target = Some(0.5);
        assert_eq!(pick(&brief).0, "DIFF", "a higher target changes the material");
    }

    #[test]
    fn tight_duration_needs_long_plays() {
        // six 64-bar tracks (128 s): short plays (exit 32) give ~450 s, long plays (exit 48) ~600 s
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (32, "exit", 0.95), (48, "exit", 0.6)];
        let m: Vec<TrackModel> = (0..6).map(|i| synth(&format!("T{i}"), 64, segs, cues)).collect();
        let mut brief = counterexample().1;
        brief.start = Some("T0".into()); brief.end = None; brief.beam_width = 24; brief.alternatives = 1;
        brief.duration_s = 590.0; brief.tolerance_s = 15.0;
        let r = plan(&m, &brief).unwrap();
        eprintln!("tight: {} {:?}", r.status, r.candidates.first().map(|c| (c.duration_s, c.steps.iter().map(|s| s.junction.map(|j| j.exit_bar)).collect::<Vec<_>>())));
        assert_eq!(r.status, "estimated", "long-play routes must survive the beam");
    }

    #[test]
    fn favourite_breaks_a_tie_only() {
        let segs: &[(i64, i64, &str)] = &[(0, 16, "intro"), (16, 48, "core"), (48, 64, "outro")];
        let cues: &[(i64, &str, f64)] = &[(0, "entry", 0.9), (48, "exit", 0.9)];
        let m = vec![synth("A", 64, segs, cues), synth("B1", 64, segs, cues), synth("B2", 64, segs, cues)];
        let mut brief = counterexample().1;
        brief.end = None; brief.duration_s = 230.0; brief.tolerance_s = 30.0; brief.beam_width = 8; brief.alternatives = 1;
        let first = |b: &Brief| plan(&m, b).unwrap().candidates[0].steps[1].asset_id.clone();
        let plain = first(&brief);
        let other = if plain == "B1" { "B2" } else { "B1" };
        brief.favourites = vec![other.to_string()];
        assert_eq!(first(&brief), other, "an exact tie goes to the favourite");
        brief.favourites = vec![plain.clone()];
        assert_eq!(first(&brief), plain);
    }

    #[test]
    fn greedy_dead_end_beam_recovers() {
        let (m, mut brief) = counterexample();
        let greedy = plan(&m, &brief).unwrap();
        assert!(greedy.candidates.is_empty(), "greedy should dead-end: {:?}", greedy.candidates.iter().map(|c| c.duration_s).collect::<Vec<_>>());
        brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        assert_eq!(r.status, "estimated");
        let c = &r.candidates[0];
        let ids: Vec<&str> = c.steps.iter().map(|s| s.asset_id.as_str()).collect();
        assert_eq!(ids, ["A", "B", "Z"]);
        assert_eq!(c.steps[1].entry_bar, 64, "must keep the later passage of B");
        assert!((c.duration_s - 300.0).abs() <= 10.0, "duration {}", c.duration_s);
        assert!(c.issues.is_empty(), "{:?}", c.issues);
        // determinism: same inputs and seed give the identical schedule
        let r2 = plan(&m, &brief).unwrap();
        assert_eq!(r2.candidates[0].schedule, c.schedule);
    }

    #[test]
    fn validator_rejects_overlap_and_rate() {
        let (m, mut brief) = counterexample();
        brief.beam_width = 8;
        let c = plan(&m, &brief).unwrap().candidates.remove(0);
        let frames: HashMap<String, f64> = m.iter().map(|t| (t.id.clone(), t.frames)).collect();
        let mut s = c.schedule.clone();
        s.segments[2].deck = s.segments[1].deck; // same-deck overlap during transition
        assert!(schedule::validate(&s, &frames, 0.06, 2).iter().any(|i| i.code == "deck_overlap"));
        let mut s = c.schedule.clone();
        s.segments[1].rate = 1.2;
        let codes: Vec<&str> = schedule::validate(&s, &frames, 0.06, 2).iter().map(|i| i.code).collect();
        assert!(codes.contains(&"rate_limit") && codes.contains(&"clock"), "{codes:?}");
        let mut s = c.schedule.clone();
        s.segments[0].source_end = m[0].frames * 2.0;
        assert!(schedule::validate(&s, &frames, 0.06, 2).iter().any(|i| i.code == "source_range"));
    }

    #[test]
    fn auto_trim_targets_loudness_under_peak_ceiling() {
        let mut t = synth("x", 16, &[(0, 16, "core")], &[]);
        t.lufs = Some(-20.0); t.true_peak_dbtp = Some(-10.0);
        assert_eq!(auto_trim_db(&t), 5.0);            // loudness-bound
        t.lufs = Some(-20.0); t.true_peak_dbtp = Some(-4.0);
        assert_eq!(auto_trim_db(&t), 2.5);            // true-peak ceiling -1.5 dBTP wins
        t.lufs = Some(-6.0); t.true_peak_dbtp = Some(0.5);
        assert_eq!(auto_trim_db(&t), -9.0);
        t.lufs = None;
        assert_eq!(auto_trim_db(&t), 0.0);            // unknown loudness: no correction
    }

    fn pool(n: usize, nbars: i64, exits: &[i64]) -> Vec<TrackModel> {
        let segs = [(0, 16, "intro"), (16, nbars - 16, "core"), (nbars - 16, nbars, "outro")];
        let mut cues: Vec<(i64, &str, f64)> = vec![(0, "entry", 0.9)];
        cues.extend(exits.iter().map(|&x| (x, "exit", 0.9)));
        (0..n).map(|i| synth(&format!("T{i:02}"), nbars, &segs, &cues)).collect()
    }

    #[test]
    fn short_set_closes_with_a_fade_on_a_phrase() {
        // 128-bar tracks (256 s). Two tracks that play out need at least 96 + 256 = 352 s, so a 5-minute
        // set only exists if the last track may fade early.
        let m = pool(5, 128, &[48, 96]);
        let mut brief = counterexample().1;
        brief.start = None; brief.end = None; brief.beam_width = 8; brief.alternatives = 1;
        brief.duration_s = 300.0; brief.tolerance_s = 20.0;
        assert!(plan(&m, &brief).unwrap().candidates.is_empty(), "playing out cannot fit 5 minutes");
        brief.fade_end = true;
        let r = plan(&m, &brief).unwrap();
        assert_eq!(r.status, "estimated", "{:?}", r.diagnostics);
        let c = &r.candidates[0];
        let Ending::FadeOut { bar, bars } = c.ending else { panic!("expected a fade ending, got {:?}", c.ending) };
        assert_eq!((bar - 16).rem_euclid(8), 0, "fade starts on an 8-bar phrase of the section");
        assert_eq!(bars, 16);
        assert!((c.duration_s - 300.0).abs() <= 20.0, "duration {}", c.duration_s);
        assert!(c.issues.is_empty(), "{:?}", c.issues);
        let last = c.schedule.segments.last().unwrap();
        assert_eq!(last.out_end, c.schedule.total_frames);
        let end: Vec<_> = c.schedule.automation.iter().filter(|a| a.owner == "end").collect();
        assert!(end.first().unwrap().value > 0.99 && end.last().unwrap().value.abs() < 1e-9 && end.last().unwrap().frame == c.schedule.total_frames);
        assert!(end.iter().all(|a| a.target == last.deck && a.control == Control::Fader));
        // a brief whose natural end fits keeps playing out (default beam: a width of 8 prunes every
        // core-exit route at depth one, leaving only routes that need a fade)
        brief.duration_s = 352.0; brief.tolerance_s = 10.0; brief.beam_width = 24;
        assert_eq!(plan(&m, &brief).unwrap().candidates[0].ending, Ending::PlayOut);
    }

    #[test]
    fn alternatives_are_different_sets_not_retimings() {
        // 64-bar tracks: three play 96 + 96 + 128 = 320 s
        let mut brief = counterexample().1;
        brief.start = None; brief.end = None; brief.beam_width = 24; brief.alternatives = 3;
        brief.duration_s = 320.0; brief.tolerance_s = 15.0;
        let ids = |c: &Candidate| c.steps.iter().map(|s| s.asset_id.clone()).collect::<Vec<_>>();
        let big = plan(&pool(12, 64, &[48]), &brief).unwrap();
        assert_eq!(big.candidates.len(), 3);
        for (i, a) in big.candidates.iter().enumerate() {
            for b in &big.candidates[i + 1..] {
                let shared = ids(a).iter().filter(|x| ids(b).contains(x)).count();
                assert!(shared * 3 <= ids(a).len().min(ids(b).len()) * 2, "options share too many tracks: {:?} / {:?}", ids(a), ids(b));
            }
        }
        assert_eq!(big.candidates[0].shared_with_first, 0.0);
        assert!(big.candidates[1].shared_with_first <= 2.0 / 3.0 + 1e-9);
        assert!(!big.diagnostics.iter().any(|d| d.contains("clearly different")));
        // a narrow beam converges on one route; the diversity passes still find clearly different sets
        let mut narrow = brief.clone(); narrow.beam_width = 2;
        let nr = plan(&pool(12, 64, &[48]), &narrow).unwrap();
        assert_eq!(nr.candidates.len(), 3);
        assert!(nr.candidates.iter().skip(1).all(|c| c.shared_with_first <= 2.0 / 3.0 + 1e-9), "{:?}", nr.candidates.iter().map(ids).collect::<Vec<_>>());
        assert!(!nr.diagnostics.iter().any(|d| d.contains("clearly different")), "{:?}", nr.diagnostics);
        // a pool of exactly three tracks has one set; the other options are its other orders, and it says so
        let small = plan(&pool(3, 64, &[48]), &brief).unwrap();
        assert_eq!(small.candidates.len(), 3);
        assert!(small.diagnostics.iter().any(|d| d.contains("only 1 clearly different")), "{:?}", small.diagnostics);
        assert_eq!(small.candidates[1].shared_with_first, 1.0);
        let orders: std::collections::HashSet<Vec<String>> = small.candidates.iter().map(ids).collect();
        assert_eq!(orders.len(), 3, "never the same order twice");
    }

    #[test]
    fn pace_target_steers_play_length() {
        // identical transitions everywhere, so only the pace term separates early and late exits
        let m = pool(14, 128, &[40, 64, 96]);
        let mut brief = counterexample().1;
        brief.start = None; brief.end = None; brief.beam_width = 24; brief.alternatives = 1; brief.fade_end = true;
        brief.duration_s = 900.0; brief.tolerance_s = 40.0;
        brief.target_play_bars = Some(48);
        let quick = plan(&m, &brief).unwrap().candidates.remove(0);
        brief.target_play_bars = Some(104);
        let long = plan(&m, &brief).unwrap().candidates.remove(0);
        assert!(quick.steps.len() > long.steps.len(), "quick {} tracks, long {}", quick.steps.len(), long.steps.len());
        assert!(quick.mean_play_bars < long.mean_play_bars, "{} vs {}", quick.mean_play_bars, long.mean_play_bars);
        assert!(quick.issues.is_empty() && long.issues.is_empty());
    }

    #[test]
    fn repeated_transition_is_discouraged() {
        // identical tracks: without the repetition cost every junction would be the same best recipe and length
        let m = pool(8, 128, &[40, 64, 96]);
        let mut brief = counterexample().1;
        brief.start = None; brief.end = None; brief.beam_width = 24; brief.alternatives = 1; brief.fade_end = true;
        brief.recipes = Some(vec![Recipe::BassSwap, Recipe::Blend]); brief.duration_s = 900.0; brief.tolerance_s = 60.0;
        let c = plan(&m, &brief).unwrap().candidates.remove(0);
        let kinds: Vec<(Recipe, u32)> = c.steps.iter().filter_map(|s| s.junction.map(|j| (j.recipe, j.overlap_bars))).collect();
        assert!(kinds.len() >= 3, "{kinds:?}");
        assert!(kinds.windows(3).all(|w| !(w[0] == w[1] && w[1] == w[2])), "no three identical transitions in a row: {kinds:?}");
        assert!(kinds.windows(2).any(|w| w[0] != w[1]), "{kinds:?}");
    }

    #[test]
    fn layer_tools_stay_off_the_main_sequence() {
        let mut m = pool(6, 128, &[40, 64, 96]);
        // a percussion tool as the analyser reports one: no low end, yet its kick flag (relative to its own loudest
        // low band) is on in every bar
        let mut tool = pool(1, 128, &[40, 64, 96]).remove(0);
        tool.id = "TOOL".into(); tool.title = "Tool - Shaker".into();
        tool.bars.low_db = vec![-20.0; 128]; tool.bars.rms_db = vec![36.0; 128]; tool.low_share = Some(0.0);
        tool.passages = vec![crate::features::Passage { start_bar: 0, end_bar: 64, energy_db: 36.0, start_energy_db: 36.0, end_energy_db: 36.0, kick_ratio: 1.0, foundation: 0.0, percussion: 1.0, texture: 0.9 }];
        // mixed evidence (bass in a fifth of its bars): abstain, so it stays in the pool
        let mut mixed = pool(1, 128, &[40, 64, 96]).remove(0);
        mixed.id = "MIXED".into();
        for b in 26..128 { mixed.bars.low_db[b] = -20.0; }
        assert_eq!(m[0].main_role(), MainRole::Main);
        assert_eq!(tool.main_role(), MainRole::LayerTool);
        assert_eq!(mixed.main_role(), MainRole::Unclear);
        m.push(tool); m.push(mixed);
        let mut brief = counterexample().1;
        brief.start = None; brief.end = None; brief.beam_width = 12; brief.alternatives = 1; brief.fade_end = true;
        brief.duration_s = 900.0; brief.tolerance_s = 60.0;
        let r = plan(&m, &brief).unwrap();
        assert!(!r.candidates.is_empty());
        assert!(r.candidates.iter().all(|c| c.steps.iter().all(|s| s.asset_id != "TOOL")), "the tool is never a main-sequence track");
        assert!(r.diagnostics.iter().any(|d| d.contains("Tool - Shaker") && d.contains("decks 3–4")), "{:?}", r.diagnostics);
        assert!(!r.diagnostics.iter().any(|d| d.contains("MIXED")), "unclear evidence excludes nothing");
        // the user naming it (an anchor) or opting in overrides the filter
        brief.start = Some("TOOL".into());
        assert!(plan(&m, &brief).unwrap().candidates.iter().all(|c| c.steps[0].asset_id == "TOOL"));
        brief.start = None; brief.tools_in_main = true;
        assert!(plan(&m, &brief).unwrap().diagnostics.iter().all(|d| !d.contains("decks 3–4")));
        // a crate of tools only: the reason is stated rather than a bare "no tracks"
        brief.tools_in_main = false; brief.pool = Some(vec!["TOOL".into()]);
        let r = plan(&m, &brief).unwrap();
        assert!(r.candidates.is_empty() && r.diagnostics.iter().any(|d| d.contains("layer tool")), "{:?}", r.diagnostics);
    }

    /// Independent per-frame integration of a ride overlap: each deck is integrated from the start of its own segment,
    /// frame by frame, using only its rate at that frame (no closed forms). Returns the largest distance (output frames)
    /// between the two decks' crossings of the overlap's beats.
    fn integrated_beat_error(a: &TrackModel, b: &TrackModel, j: &Junction, ga: &DeckSegment, gb: &DeckSegment, fs: f64) -> f64 {
        let beats = 4 * j.overlap_bars as i64;
        let crossings = |g: &DeckSegment, t: &TrackModel, b0: f64| -> Vec<f64> {
            let k = t.sample_rate / fs;
            let (mut pos, mut rate, mut si, mut n) = (g.source_start, g.rate, 0usize, 0i64);
            let mut target = t.frame_at_beat(b0);
            let mut out = Vec::new();
            for f in g.out_start..g.out_end {
                while si < g.rate_steps.len() && g.rate_steps[si].frame <= f { rate = g.rate_steps[si].rate; si += 1; }
                let next = pos + rate * k;
                while n <= beats && next >= target - 1e-6 { out.push(f as f64 + ((target - pos) / (rate * k)).max(0.0)); n += 1; target = t.frame_at_beat(b0 + n as f64); }
                pos = next;
            }
            // the outgoing segment ends where its source was rounded to a whole output frame: the last beat's
            // crossing may fall up to one frame past it (inaudible; extrapolated here)
            while n <= beats { let late = (target - pos) / (rate * k); assert!(late <= 1.0, "segment ends {late} frames before the last overlap beat"); out.push(g.out_end as f64 + late); n += 1; target = t.frame_at_beat(b0 + n as f64); }
            out
        };
        let (ba, bb) = (a.beat_at(a.bar_frame(j.exit_bar).unwrap()).round(), b.beat_at(b.bar_frame(j.entry_bar).unwrap()).round());
        let (ca, cb) = (crossings(ga, a, ba), crossings(gb, b, bb));
        assert_eq!((ca.len(), cb.len()), (beats as usize + 1, beats as usize + 1), "every overlap beat is crossed by both decks");
        ca.iter().zip(&cb).map(|(x, y)| (x - y).abs()).fold(0.0, f64::max)
    }

    #[test]
    fn tempo_ride_moves_the_master_with_both_decks_locked() {
        let (m, mut brief) = counterexample();
        brief.tolerance_s = 25.0; brief.beam_width = 8;
        let base = plan(&m, &brief).unwrap();
        assert!(base.candidates[0].schedule.segments.iter().all(|g| g.rate_steps.is_empty()), "no ride, no rate steps");
        assert!(!serde_json::to_string(&base.candidates[0].schedule).unwrap().contains("rate_steps"), "earlier snapshots keep their bytes");
        for ride in [1.0, -1.0] {
            brief.tempo_ride = ride;
            let r = plan(&m, &brief).unwrap();
            assert_eq!(r.status, "estimated", "ride {ride}: {:?}", r.diagnostics);
            let c = &r.candidates[0];
            assert!(c.issues.is_empty(), "ride {ride}: {:?}", c.issues);
            let n = c.steps.len();
            assert!(n >= 3);
            // the master moves by `ride` BPM per placement: rate × native BPM
            for (i, st) in c.steps.iter().enumerate() { assert!((st.rate * 120.0 - (120.0 + ride * i as f64)).abs() < 1e-9, "step {i} rate {}", st.rate); }
            assert!((c.end_master_bpm - (120.0 + ride * (n - 1) as f64)).abs() < 1e-9);
            assert!((c.duration_s - 300.0).abs() <= 25.0, "{}", c.duration_s);
            // every handover: the decks' beats coincide (closed form and independent per-frame integration)
            for i in 1..n {
                let (a, b) = (m.iter().find(|t| t.id == c.steps[i - 1].asset_id).unwrap(), m.iter().find(|t| t.id == c.steps[i].asset_id).unwrap());
                let j = c.steps[i].junction.unwrap();
                let (ga, gb) = (&c.schedule.segments[i - 1], &c.schedule.segments[i]);
                assert!(!ga.rate_steps.is_empty() || i == 0, "the outgoing deck rides too");
                assert!(!gb.rate_steps.is_empty());
                let closed = transitions::overlap_beat_error(a, b, &j, ga, gb, 44100.0).unwrap();
                let integ = integrated_beat_error(a, b, &j, ga, gb, 44100.0);
                eprintln!("ride {ride:+} transition {i}: beat error {closed:.3} frames (closed form), {integ:.3} (integrated)");
                assert!(closed <= RIDE_ALIGN_FRAMES && integ <= RIDE_ALIGN_FRAMES, "closed {closed} integrated {integ}");
            }
        }
        // out-of-range requests are refused, not clamped
        brief.tempo_ride = 3.5;
        assert!(plan(&m, &brief).is_err());
        brief.tempo_ride = f64::NAN;
        assert!(plan(&m, &brief).is_err());
    }

    #[test]
    fn tempo_ride_respects_the_rate_limit() {
        // 2 BPM per transition over many placements would leave the ±1% window: tracks beyond it are not used
        let (m, mut brief) = counterexample();
        brief.tolerance_s = 40.0; brief.max_rate_change = 0.01; brief.tempo_ride = 1.0; brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        for c in &r.candidates {
            for st in &c.steps { assert!((st.rate - 1.0).abs() <= 0.01 + 1e-9, "rate {} outside ±1%", st.rate); }
            assert!(c.issues.is_empty(), "{:?}", c.issues);
        }
    }

    /// Independent count of the 16ths in which both tracks have a lead over a plan's transition, straight from the masks.
    fn lead_seconds(m: &[TrackModel], c: &Candidate, i: usize) -> f64 {
        let j = c.steps[i].junction.unwrap();
        let (a, b) = (m.iter().find(|t| t.id == c.steps[i - 1].asset_id).unwrap(), m.iter().find(|t| t.id == c.steps[i].asset_id).unwrap());
        let both: u32 = (0..j.overlap_bars as usize).map(|k| (a.bars.lead_mask[j.exit_bar as usize + k] & b.bars.lead_mask[j.entry_bar as usize + k]).count_ones()).sum();
        let rate = c.steps[i - 1].rate;
        both as f64 * (4.0 * a.frames_per_beat.unwrap() / a.sample_rate / rate / 16.0)
    }

    #[test]
    fn vocal_lead_veto_drops_clashing_junctions_and_can_be_lifted() {
        let (mut m, mut brief) = counterexample();
        brief.tolerance_s = 25.0; brief.beam_width = 8; brief.alternatives = 3;
        // C is B's twin without any lead; A sings through its exit region, B through its entry region (the planner enters B at 64)
        let mut c = m[1].clone();
        c.id = "C".into(); c.title = "C".into(); c.sha256 = "sha-C".into(); c.grid_id = Some("g-C".into());
        m.push(c);
        for t in m.iter_mut() { t.bars.lead_mask = vec![0; t.bars.start_frame.len()]; }
        for b in 48..64 { m[0].bars.lead_mask[b] = 0xFFFF; }
        for b in 64..80 { m[1].bars.lead_mask[b] = 0xFFFF; }
        let lifted = { let mut x = brief.clone(); x.lead_overlap_max_s = None; plan(&m, &x).unwrap() };
        let vetoed = plan(&m, &brief).unwrap();
        let clashes = |r: &PlanResult| r.candidates.iter().filter(|c| (1..c.steps.len()).any(|i| lead_seconds(&m, c, i) > 2.0)).count();
        assert_eq!(vetoed.status, "estimated", "{:?}", vetoed.diagnostics);
        assert!(clashes(&lifted) > 0, "without the veto the clash is a candidate (control)");
        assert_eq!(clashes(&vetoed), 0, "no accepted candidate has more than 2 s of lead on both tracks");
        assert!(vetoed.candidates.iter().any(|c| c.steps.iter().any(|s| s.asset_id == "C")), "the lead-free twin takes its place");
        for c in &vetoed.candidates { assert!(c.issues.is_empty(), "{:?}", c.issues); }
        assert!(vetoed.diagnostics.iter().any(|d| d.contains("lead/vocal-like") && d.contains("dropped")), "{:?}", vetoed.diagnostics);
        assert!(!lifted.diagnostics.iter().any(|d| d.contains("lead/vocal-like")), "{:?}", lifted.diagnostics);
        // when every way through clashes the plan says so instead of inventing compatibility
        for b in 64..80 { m[3].bars.lead_mask[b] = 0xFFFF; }
        let none = plan(&m, &brief).unwrap();
        assert!(none.candidates.is_empty(), "{} candidates", none.candidates.len());
        assert!(none.diagnostics.iter().any(|d| d.contains("lead/vocal-like")), "{:?}", none.diagnostics);
        // a longer allowance lets the same junctions through again
        let mut roomy = brief.clone(); roomy.lead_overlap_max_s = Some(40.0);
        assert_eq!(plan(&m, &roomy).unwrap().status, "estimated");
        // tracks analysed before analyser 0.4 (no masks) are never vetoed
        for t in m.iter_mut() { t.bars.lead_mask.clear(); }
        assert_eq!(plan(&m, &brief).unwrap().status, "estimated");
        // the limit is a number of seconds or null
        brief.lead_overlap_max_s = Some(-1.0);
        assert!(plan(&m, &brief).is_err());
        brief.lead_overlap_max_s = Some(f64::NAN);
        assert!(plan(&m, &brief).is_err());
    }

    #[test]
    fn infeasible_tempo_reported() {
        let (mut m, mut brief) = counterexample();
        m[1].bpm = Some(140.0);
        brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        assert!(r.candidates.is_empty());
    }
}
