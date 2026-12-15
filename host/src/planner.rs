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
        "hypnotic" => vec![(0.0, 0.3, 0.7), (0.5, 0.4, 0.8), (1.0, 0.4, 0.8)],
        _ => vec![(0.0, 0.0, 1.0), (1.0, 0.0, 1.0)],
    }
}

/// Novelty pacing per journey (models::development): hypnotic sets change material slowly, waves more.
pub fn journey_novelty(name: &str) -> Option<f64> {
    match name { "hypnotic" => Some(0.12), "warm_up" => Some(0.25), "peak_time" => Some(0.3), "wave" => Some(0.45), _ => None }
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
}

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
}

struct Ctx<'a> {
    m: &'a [TrackModel],
    brief: &'a Brief,
    master: f64,
    emin: f64,
    erange: f64,
    cache: HashMap<(usize, usize, i64, i64, usize), Vec<(Junction, Estimate)>>,
    /// models::signature per model index (None without analysis v2)
    sigs: Vec<Option<Vec<f64>>>,
    /// admissible upper bound of output seconds each pool track can add (full length, minus an 8-bar overlap)
    cap: Vec<f64>,
    pool_cap: f64,
    /// junction candidates dropped by the vocal/lead veto (reported in the diagnostics)
    vetoed: usize,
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
    fn junctions(&mut self, from: usize, p: usize, from_entry: i64, exit_min: i64, to: usize) -> Vec<(Junction, Estimate)> {
        // the master depends on the placement only when the tempo rides
        let key = (from, if self.brief.tempo_ride == 0.0 { 0 } else { p }, from_entry, exit_min, to);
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
                    for e in transitions::entry_bars(b, n).into_iter().take(2) {
                        let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n };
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
    plan_with_prefix(models, brief, &[])
}

/// `prefix`: locked leading steps (asset id, entry bar, junction into it) kept verbatim.
pub fn plan_with_prefix(models: &[TrackModel], brief: &Brief, prefix: &[(String, i64, Option<Junction>)]) -> Result<PlanResult> {
    let t_start = Instant::now();
    let mut diag = Vec::new();
    if !(brief.duration_s >= 60.0 && brief.duration_s <= 6.0 * 3600.0) { return Err(HostError::invalid("duration must be 1 min to 6 h")); }
    if !(0.0..=0.16).contains(&brief.max_rate_change) { return Err(HostError::invalid("max rate change must be 0..16%")); }
    if brief.lead_overlap_max_s.is_some_and(|x| !(x.is_finite() && x >= 0.0)) { return Err(HostError::invalid("the vocal/lead overlap limit must be a number of seconds ≥ 0 (or null for no veto)")); }
    if !(brief.tempo_ride.is_finite() && brief.tempo_ride.abs() <= MAX_TEMPO_RIDE) { return Err(HostError::invalid(format!("tempo ride must be within ±{MAX_TEMPO_RIDE} BPM per transition"))); }
    // tracks the user named explicitly (anchors, a locked prefix) are never second-guessed by the role filter
    let named = |t: &TrackModel| brief.start.as_deref() == Some(&t.id) || brief.end.as_deref() == Some(&t.id) || prefix.iter().any(|p| p.0 == t.id);
    let mut tools: Vec<(&str, String)> = Vec::new();
    let pool: Vec<usize> = (0..models.len()).filter(|&i| {
        let t = &models[i];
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
    let idx = |id: &str| models.iter().position(|t| t.id == id);
    let start = match (prefix.first(), &brief.start) {
        (Some(p), _) => Some(idx(&p.0).ok_or_else(|| HostError::not_found("locked track"))?),
        (None, Some(s)) => Some(idx(s).ok_or_else(|| HostError::not_found("start track"))?),
        _ => None,
    };
    let end = brief.end.as_deref().map(|s| idx(s).ok_or_else(|| HostError::not_found("end track"))).transpose()?;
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
    if pool.is_empty() {
        diag.push(format!("no tracks within ±{:.0}% of {master:.1} BPM", brief.max_rate_change * 100.0));
        if !tools.is_empty() { diag.push("every other candidate is a layer tool; add tracks with a low-end foundation, or set tools_in_main to use them as main tracks".into()); }
        return Ok(PlanResult { status: "infeasible_proven", candidates: vec![], expanded_states: 0, elapsed_ms: 0, planner: PLANNER_VERSION, diagnostics: diag });
    }
    let es: Vec<f64> = pool.iter().filter_map(|&i| models[i].mean_energy()).collect();
    let emin = es.iter().cloned().fold(f64::INFINITY, f64::min);
    let emax = es.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let sigs = models.iter().map(crate::models::signature).collect();
    let mut cx = Ctx { m: models, brief, master, emin, erange: (emax - emin).max(1.0), cache: HashMap::new(), sigs, cap: vec![0.0; models.len()], pool_cap: 0.0, vetoed: 0 };
    let floor = cx.master_floor(pool.len());
    for &i in &pool {
        let r = floor / models[i].bpm.unwrap();
        let (full, ov) = ((models[i].frames) / r / models[i].sample_rate, (models[i].bar_frames() * 8.0) / r / models[i].sample_rate);
        cx.cap[i] = (full - ov).max(0.0);
    }
    cx.pool_cap = pool.iter().map(|&i| cx.cap[i]).sum();
    let lo = brief.duration_s - brief.tolerance_s;
    let hi = brief.duration_s + brief.tolerance_s;

    // initial states
    let mut beam: Vec<St> = Vec::new();
    let seeds: Vec<usize> = match start { Some(s) => vec![s], None => pool.clone() };
    for s in seeds {
        if !pool.contains(&s) { return Err(HostError::invalid(format!("'{}' is outside the tempo range", models[s].title))); }
        if Some(s) == end && start.is_none() { continue; }
        let mut used = vec![false; models.len()];
        used[s] = true;
        let entry = prefix.first().map(|p| p.1).unwrap_or_else(|| transitions::entry_bars(&models[s], 16).first().copied().unwrap_or(0));
        let fav0 = if brief.favourites.contains(&models[s].id) { PREFERENCE_BONUS } else { 0.0 };
        let mut st = St { steps: vec![(s, entry, None)], last_start: 0.0, used, tsum: 0.0, worst: 0.0, jpen: 0.0, jn: 0.0, pref: fav0, used_cap: cx.cap[s], close: None, end_pen: 0.0, reuse: 0.0 };
        // replay locked prefix transitions exactly
        let mut ok = true;
        for p in prefix.iter().skip(1) {
            let Some(to) = idx(&p.0) else { ok = false; break };
            let Some(j) = p.2 else { ok = false; break };
            let (from, from_entry, ref jin) = *st.steps.last().unwrap();
            let pf = st.steps.len() - 1;
            let a = &models[from];
            let est = transitions::estimate(a, &models[to], &j, cx.rate_at(from, pf), cx.rate_at(to, pf + 1), brief.max_rate_change);
            let in_n = jin.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0);
            let t_exit = st.last_start + cx.span(from, pf, from_entry, in_n, a.bar_frame(j.exit_bar).unwrap_or(0.0));
            st.tsum += est.score; st.worst = st.worst.max(est.worst);
            st.used[to] = true;
            st.steps.push((to, j.entry_bar, Some((j, est))));
            st.last_start = t_exit;
        }
        if !ok { return Err(HostError::invalid("locked prefix incomplete")); }
        beam.push(st);
    }
    let space = Space { pool: &pool, end, lo, hi, t_start };
    let none = vec![false; models.len()];
    let (mut complete, mut expanded, timed_out) = search(&mut cx, &space, beam.clone(), &none);
    if timed_out { diag.push("time budget reached; returning best complete plans found".into()); }
    if let (Some(max), true) = (brief.lead_overlap_max_s, cx.vetoed > 0) {
        diag.push(format!("{} junction candidate(s) dropped: lead/vocal-like lines would sound together for more than {max:.1} s (lead_overlap_max_s = null lifts the veto)", cx.vetoed));
    }
    complete.sort_by(|a, b| q(b).partial_cmp(&q(a)).unwrap());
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
    let anchors: Vec<usize> = [start, end].into_iter().flatten().chain(prefix.iter().filter_map(|p| idx(&p.0))).collect();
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
        let mut c = build_candidate(&cx, &complete[i], k, brief)?;
        if k > 0 {
            let first = &complete[chosen[0]];
            c.shared_with_first = complete[i].steps.iter().filter(|x| first.steps.iter().any(|y| y.0 == x.0)).count() as f64 / complete[i].steps.len() as f64;
        }
        candidates.push(c);
    }
    let status = if !candidates.is_empty() { "estimated" } else { "no_solution_within_budget" };
    if candidates.is_empty() { diag.push("no sequence met duration/anchor/tempo constraints; widen tolerance, tempo range or pool".into()); }
    Ok(PlanResult { status, candidates, expanded_states: expanded, elapsed_ms: t_start.elapsed().as_millis(), planner: PLANNER_VERSION, diagnostics: diag })
}

/// The search space shared by every pass of one plan.
struct Space<'a> { pool: &'a [usize], end: Option<usize>, lo: f64, hi: f64, t_start: Instant }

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
            // close here: last track plays to its end
            let total = s.last_start + cx.end_of(l, p, le, in_n);
            let may_close = (end.is_none() || end == Some(l)) && s.steps.len() > 1;
            if may_close && total >= lo && total <= hi {
                let mut c = s.clone();
                let jp = cx.journey(l, le, lt.bar_count(), s.last_start, total);
                c.jpen += jp; c.jn += 1.0;
                complete.push(c);
            } else if may_close && total > hi && brief.fade_end {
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
            if end == Some(l) { continue; }
            let exit_min = le + brief.min_play_bars.max(in_n + 4);
            for &c in pool {
                if s.used[c] { continue; }
                let is_end = end == Some(c);
                for (j, est) in cx.junctions(l, p, le, exit_min, c) {
                    expanded += 1;
                    let t_exit = s.last_start + cx.span(l, p, le, in_n, lt.bar_frame(j.exit_bar).unwrap_or(0.0));
                    let c_end = cx.end_of(c, p + 1, j.entry_bar, j.overlap_bars as i64);
                    // the incoming must still be able to finish within the window
                    let min_after = if is_end && !brief.fade_end { c_end } else { cx.dur_at(c, p + 1, 0.0, models[c].bar_frames() * (brief.min_play_bars as f64 + 8.0)) };
                    if t_exit + min_after > hi { continue; }
                    if is_end && t_exit + c_end < lo { continue; }
                    // admissible remaining-duration bound: even playing every unused track in full could not reach `lo`
                    if end.is_none() && t_exit + c_end + (cx.pool_cap - s.used_cap - cx.cap[c]).max(0.0) < lo { continue; }
                    let mut n = s.clone();
                    n.used[c] = true;
                    n.used_cap += cx.cap[c];
                    if reuse[c] { n.reuse += 1.0; }
                    n.tsum += est.score;
                    n.worst = n.worst.max(est.worst);
                    if brief.favourites.contains(&models[c].id) { n.pref += PREFERENCE_BONUS; }
                    if brief.preferred_recipes.contains(&j.recipe) { n.pref += PREFERENCE_BONUS; }
                    // predictability: the same recipe and overlap as the previous junction (and the one before)
                    let same = |x: Option<&(Junction, Estimate)>| x.is_some_and(|(p, _)| p.recipe == j.recipe && p.overlap_bars == j.overlap_bars);
                    let rep = if same(jin.as_ref()) { REPEAT_PENALTY * if s.steps.len() >= 2 && same(s.steps[s.steps.len() - 2].2.as_ref()) { 2.0 } else { 1.0 } } else { 0.0 };
                    n.jpen += cx.journey(l, le, j.exit_bar + j.overlap_bars as i64, s.last_start, t_exit) + cx.development_penalty(&s.steps, c)
                        + cx.pace_penalty(j.exit_bar + j.overlap_bars as i64 / 2 - le) + rep;
                    n.jn += 1.0;
                    n.steps.push((c, j.entry_bar, Some((j, est))));
                    n.last_start = t_exit;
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

fn build_candidate(cx: &Ctx, s: &St, k: usize, brief: &Brief) -> Result<Candidate> {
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
            out.push(Step { asset_id: m[*ti].id.clone(), title: m[*ti].title.clone(), entry_bar: *e, junction: j.as_ref().map(|x| x.0), estimate: j.as_ref().map(|x| x.1.clone()), rate: cx.rate_at(*ti, i), start_s: t });
        }
        out
    };
    let ending = match s.close { Some((bar, bars)) => Ending::FadeOut { bar, bars }, None => Ending::PlayOut };
    let mut sched = build_schedule(m, &steps, fs as u32, ending)?;
    let decks = brief.max_decks.clamp(2, 4);
    let used: Vec<String> = steps.iter().map(|s| s.asset_id.clone()).collect();
    // excluded tracks (explicit avoid, user exclusions) are never layer material either
    let blocked: Vec<String> = used.iter().chain(brief.exclude.iter()).cloned().collect();
    let layers = crate::layering::add_layers(m, &mut sched, &blocked, crate::layering::LayerOptions {
        max_decks: decks, max_layers: brief.max_layers, max_rate_change: brief.max_rate_change, master_bpm: cx.master, lead_max_s: brief.lead_overlap_max_s, loops: brief.layer_loops });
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
    Ok(Candidate {
        id: format!("cand-{k}"), status: if schedule::has_errors(&issues) { "failed" } else { "estimated" },
        duration_s: sched.total_frames as f64 / fs, master_bpm: cx.master, end_master_bpm: cx.master_at(steps.len() - 1),
        transition_mean: s.tsum / n, worst_transition: s.worst, journey_penalty: jp, score: q(s), schedule: sched, issues, steps, development, layers,
        ending, shared_with_first: 0.0, mean_play_bars,
    })
}

/// Builds the output schedule for an ordered list of steps (alternating decks).
pub use crate::transitions::{auto_trim_db, TARGET_LUFS, TRUE_PEAK_CEILING_DBTP};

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
            alternatives: 3, min_play_bars: 32, time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, max_decks: 2, max_layers: 8,
            // the SET_MAKER.md counterexample assumes tracks play out (a fade ending would rescue the dead end)
            target_play_bars: None, fade_end: false, tools_in_main: false, tempo_ride: 0.0, lead_overlap_max_s: Some(crate::models::LEAD_OVERLAP_MAX_S), layer_loops: true,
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
