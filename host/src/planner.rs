//! Set Maker: bounded, diversified beam search over passage states.
//! A state is a sequence of (track, entry bar, junction) choices; exits are
//! chosen when the next track is attached, so several passages of the same
//! recording remain alternatives (see SET_MAKER.md pruning counterexample).
use crate::error::{HostError, Result};
use crate::features::TrackModel;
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
    /// Drawn Anticipation shape (ADR-099 E4): handovers whose model surprise follows the line are preferred,
    /// weighted by its influence. None or influence 0 = no effect (plans identical to having no shape).
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub expectation_target: Option<crate::shape::ExpectationTarget>,
    /// Expectation model stream weights (rhythm, timbre, density, harmony), E5. None = model defaults.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub stream_weights: Option<[f64; 4]>,
}

/// Preference bonus per favourite track / preferred technique. Small on purpose: it reorders
/// near-equal candidates but cannot beat a materially better estimated transition.
pub const PREFERENCE_BONUS: f64 = 0.03;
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
    cache: HashMap<(usize, i64, usize, Option<i64>), Vec<(Junction, Estimate)>>,
    /// models::signature per model index (None without analysis v2)
    sigs: Vec<Option<Vec<f64>>>,
    /// admissible upper bound of output seconds each pool track can add (full length, minus an 8-bar overlap)
    cap: Vec<f64>,
    pool_cap: f64,
    /// model after hearing the outgoing track before an exit bar, per (track, exit bar)
    memory: HashMap<(usize, i64), Option<crate::expectation::Listener>>,
    /// model (surprise, uncertainty) per handover (from, exit, to, entry)
    handovers: HashMap<(usize, i64, usize, i64, transitions::Reveal), Option<crate::setmap::Handover>>,
    /// tempo-reachable pool and closing anchor (for the why panel's runner-up)
    pool: Vec<usize>,
    end: Option<usize>,
}

impl Ctx<'_> {
    fn rate(&self, i: usize) -> f64 { self.master / self.m[i].bpm.unwrap() }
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
    /// Output seconds between two source frames of track i.
    fn dur(&self, i: usize, a: f64, b: f64) -> f64 { (b - a) / self.rate(i) / self.m[i].sample_rate }
    fn energy01(&self, i: usize, a: i64, b: i64) -> Option<f64> {
        TrackModel::bar_mean(&self.m[i].bars.rms_db, a, b).map(|e| ((e - self.emin) / self.erange).clamp(0.0, 1.0))
    }
    fn journey(&self, i: usize, a: i64, b: i64, t0: f64, t1: f64) -> f64 {
        let Some(e) = self.energy01(i, a, b) else { return 0.0 };
        let x = ((t0 + t1) * 0.5 / self.brief.duration_s).clamp(0.0, 1.0);
        match corridor_at(&self.brief.energy_corridor, x) { Some((l, h)) => (l - e).max(0.0).max(e - h), None => 0.0 }
    }
    /// `entry`: fixed entry bar of the incoming track (a locked run's first track keeps its passage).
    fn junctions(&mut self, from: usize, exit_min: i64, to: usize, entry: Option<i64>) -> Vec<(Junction, Estimate)> {
        let key = (from, exit_min, to, entry);
        if let Some(v) = self.cache.get(&key) { return v.clone(); }
        let (a, b) = (&self.m[from], &self.m[to]);
        let (ra, rb) = (self.rate(from), self.rate(to));
        let recipes = self.brief.recipes.clone().unwrap_or_else(|| transitions::ALL.to_vec());
        let mut v = Vec::new();
        for r in recipes {
            for &n in transitions::info(r).overlaps {
                // offer early, middle and late exits so long plays exist as options (long sets need them)
                let xs = transitions::exit_bars(a, exit_min, n);
                let mut pick: Vec<i64> = [0, xs.len() / 2, xs.len().saturating_sub(1)].iter().filter_map(|&i| xs.get(i).copied()).collect();
                pick.dedup();
                for x in pick {
                    let es: Vec<i64> = match entry { Some(e) => vec![e], None => transitions::entry_bars(b, n).into_iter().take(2).collect() };
                    for e in es {
                        let j = Junction { recipe: r, exit_bar: x, entry_bar: e, overlap_bars: n, reveal: transitions::Reveal::Phrase };
                        if schedule::has_errors(&transitions::feasibility(a, b, &j, rb, self.brief.max_rate_change)) { continue; }
                        // a rate change also applies to the outgoing track (constant master tempo)
                        if (ra - 1.0).abs() > self.brief.max_rate_change + 1e-9 { continue; }
                        v.push((j, transitions::estimate(a, b, &j, ra, rb, self.brief.max_rate_change)));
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
    /// Anticipation-shape penalty for a handover at `t` seconds: influence × distance between the model's
    /// surprise (and uncertainty, where the shape has one) and the drawn line. 0 without a shape or influence.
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
        let (pi, pe, pj) = (steps[i - 1].0, steps[i - 1].1, steps[i - 1].2.as_ref().map(|x| x.0.overlap_bars as i64).unwrap_or(0));
        let (ci, (j, est)) = (steps[i].0, steps[i].2.clone()?);
        let at = |cx: &Ctx, j: &Junction| starts[i - 1] + cx.dur(pi, cx.m[pi].bar_frame(pe).unwrap_or(0.0), cx.m[pi].bar_frame(j.exit_bar).unwrap_or(0.0));
        let t = at(self, &j);
        let h = self.handover_model(pi, ci, &j)?;
        let (ws, wu) = tg.at((t / self.brief.duration_s.max(1.0)).clamp(0.0, 1.0))?;
        let local = est.score - self.development_penalty(&steps[..i], ci) - self.shape_penalty(pi, ci, &j, t);
        let used: Vec<usize> = steps.iter().map(|x| x.0).collect();
        let last = i + 1 == steps.len();
        let mut best: Option<RunnerUp> = None;
        // with a closing anchor the last track is fixed: no other track can take its place
        if !(last && self.end.is_some()) {
            let exit_min = pe + self.brief.min_play_bars.max(pj + 4);
            for c in self.pool.clone() {
                if used.contains(&c) || (self.end == Some(c) && !last) { continue; }
                for (j2, e2) in self.junctions(pi, exit_min, c, None) {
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
    fn end_of(&self, i: usize, entry: i64) -> f64 {
        let t = &self.m[i];
        self.dur(i, t.bar_frame(entry).unwrap_or(0.0), t.frames)
    }
}

fn q(s: &St) -> f64 {
    let n = (s.steps.len() - 1).max(1) as f64;
    let tm = if s.steps.len() > 1 { s.tsum / n } else { 0.5 };
    tm - 0.15 * s.worst - (if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 }) + s.pref / s.steps.len() as f64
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
fn replay_island(cx: &Ctx, st: &mut St, k: usize, isl: &Island, idx: &dyn Fn(&str) -> Option<usize>) -> Result<()> {
    for (mi, p) in isl.steps.iter().enumerate().skip(1) {
        let to = idx(&p.asset_id).ok_or_else(|| HostError::not_found("locked track"))?;
        let j = p.junction.ok_or_else(|| HostError::invalid("locked run without its transition"))?;
        let (from, from_entry, _) = *st.steps.last().unwrap();
        let a = &cx.m[from];
        let est = transitions::estimate(a, &cx.m[to], &j, cx.rate(from), cx.rate(to), cx.brief.max_rate_change);
        let t_exit = st.last_start + cx.dur(from, a.bar_frame(from_entry).unwrap_or(0.0), a.bar_frame(j.exit_bar).unwrap_or(0.0));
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

/// Plans a set around locked runs (`islands`, in set order). With no islands this is the plain planner.
pub fn plan_with_locks(models: &[TrackModel], brief: &Brief, islands: &[Island]) -> Result<PlanResult> {
    let t_start = Instant::now();
    let mut diag = Vec::new();
    if !(brief.duration_s >= 60.0 && brief.duration_s <= 6.0 * 3600.0) { return Err(HostError::invalid("duration must be 1 min to 6 h")); }
    if !(0.0..=0.16).contains(&brief.max_rate_change) { return Err(HostError::invalid("max rate change must be 0..16%")); }
    if islands.iter().skip(1).any(|i| i.at_start) || islands.iter().rev().skip(1).any(|i| i.at_end) || islands.iter().any(|i| i.steps.is_empty()) {
        return Err(HostError::invalid("locked runs out of order"));
    }
    let idx = |id: &str| models.iter().position(|t| t.id == id);
    // locked tracks: reserved for their runs, in the pool whatever the brief's pool or exclusions say
    let mut reserved = vec![false; models.len()];
    for isl in islands {
        for p in &isl.steps {
            let i = idx(&p.asset_id).ok_or_else(|| HostError::not_found("locked track"))?;
            if !models[i].grid_qualified() { return Err(HostError::invalid(format!("locked track '{}' needs a qualified grid", models[i].title))); }
            reserved[i] = true;
        }
    }
    let pool: Vec<usize> = (0..models.len()).filter(|&i| {
        let t = &models[i];
        if reserved[i] { return true; }
        let in_pool = brief.pool.as_ref().is_none_or(|p| p.contains(&t.id)) || brief.start.as_deref() == Some(&t.id) || brief.end.as_deref() == Some(&t.id);
        // stems are layer material, never main-sequence tracks
        in_pool && !brief.exclude.contains(&t.id) && t.grid_qualified() && t.stem_of.is_none()
    }).collect();
    let unq: Vec<&str> = models.iter().filter(|t| !t.grid_qualified() && brief.pool.as_ref().is_none_or(|p| p.contains(&t.id))).map(|t| t.title.as_str()).collect();
    if !unq.is_empty() { diag.push(format!("{} track(s) skipped without a qualified grid: {}", unq.len(), unq.join(", "))); }
    let opening_run = islands.first().filter(|i| i.at_start);
    let closing_run = islands.last().is_some_and(|i| i.at_end);
    let mut start = match (opening_run, &brief.start) {
        (Some(isl), _) => Some(idx(&isl.steps[0].asset_id).unwrap()),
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
    // tempo-reachable pool; a locked track outside it cannot be kept
    if let Some(i) = (0..models.len()).find(|&i| reserved[i] && ((master / models[i].bpm.unwrap()) - 1.0).abs() > brief.max_rate_change + 1e-9) {
        return Err(HostError::invalid(format!("locked track '{}' is outside the tempo range at {master:.1} BPM", models[i].title)));
    }
    let pool: Vec<usize> = pool.into_iter().filter(|&i| ((master / models[i].bpm.unwrap()) - 1.0).abs() <= brief.max_rate_change + 1e-9).collect();
    if pool.is_empty() { return Ok(PlanResult { status: "infeasible_proven", candidates: vec![], expanded_states: 0, elapsed_ms: 0, planner: PLANNER_VERSION, diagnostics: vec![format!("no tracks within ±{:.0}% of {master:.1} BPM", brief.max_rate_change * 100.0)] }); }
    let es: Vec<f64> = pool.iter().filter_map(|&i| models[i].mean_energy()).collect();
    let emin = es.iter().cloned().fold(f64::INFINITY, f64::min);
    let emax = es.iter().cloned().fold(f64::NEG_INFINITY, f64::max);
    let sigs = models.iter().map(crate::models::signature).collect();
    let mut cx = Ctx { m: models, brief, master, emin, erange: (emax - emin).max(1.0), cache: HashMap::new(), sigs, cap: vec![0.0; models.len()], pool_cap: 0.0, memory: HashMap::new(), handovers: HashMap::new(), pool: pool.clone(), end };
    for &i in &pool {
        let full = cx.dur(i, 0.0, models[i].frames);
        let ov = cx.dur(i, 0.0, models[i].bar_frames() * 8.0);
        cx.cap[i] = (full - ov).max(0.0);
    }
    cx.pool_cap = pool.iter().map(|&i| cx.cap[i]).sum();
    let lo = brief.duration_s - brief.tolerance_s;
    let hi = brief.duration_s + brief.tolerance_s;
    let min_play = |cx: &Ctx, i: usize| cx.dur(i, 0.0, models[i].bar_frames() * (brief.min_play_bars as f64 + 8.0));
    // shortest time each island occupies from its first track's entry (fixed internal span + the last
    // track's minimum play, or its full tail when it closes the set); suffix sums bound what is still to come
    let mut island_min = Vec::new();
    for isl in islands {
        let mut t = 0.0;
        let mut prev: Option<(usize, i64)> = None;
        for p in &isl.steps {
            let i = idx(&p.asset_id).unwrap();
            if let (Some((f, fe)), Some(j)) = (prev, p.junction) { t += cx.dur(f, models[f].bar_frame(fe).unwrap_or(0.0), models[f].bar_frame(j.exit_bar).unwrap_or(0.0)); }
            prev = Some((i, p.entry_bar));
        }
        let (l, le) = prev.unwrap();
        island_min.push(t + if isl.at_end { cx.end_of(l, le) } else { min_play(&cx, l) });
    }
    let rest_min = |k: usize| -> f64 { island_min.iter().skip(k).sum() };
    let shift_pen = |k: usize, t: f64| ISLAND_SHIFT_WEIGHT * (t - islands[k].orig_start_s).abs() / brief.duration_s;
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
        let mut st = St { steps: vec![(s, entry, None)], last_start: 0.0, used, tsum: 0.0, worst: 0.0, jpen: 0.0, jn: 0.0, pref: fav0, used_cap: cx.cap[s],
                          tag: vec![opening_run.map(|_| (0, 0))], next_island: 0 };
        if let Some(isl) = opening_run { replay_island(&cx, &mut st, 0, isl, &idx)?; }
        beam.push(st);
    }
    let mut complete: Vec<St> = Vec::new();
    let mut expanded = 0usize;
    let mut timed_out = false;
    while !beam.is_empty() {
        let mut next: Vec<St> = Vec::new();
        for s in &beam {
            if t_start.elapsed().as_millis() as u64 > brief.time_budget_ms { timed_out = true; break; }
            let (l, le, ref jin) = *s.steps.last().unwrap();
            let lt = &models[l];
            let in_n = jin.as_ref().map(|j| j.0.overlap_bars as i64).unwrap_or(0);
            let all_attached = s.next_island == islands.len();
            // a closing run ends the set as soon as it is attached
            let closed = closing_run && all_attached;
            // close here: last track plays to its end
            let total = s.last_start + cx.end_of(l, le);
            if total >= lo && total <= hi && all_attached && (end.is_none() || end == Some(l)) && s.steps.len() > 1 {
                let mut c = s.clone();
                let jp = cx.journey(l, le, lt.bar_count(), s.last_start, total);
                c.jpen += jp; c.jn += 1.0;
                complete.push(c);
            }
            if end == Some(l) || closed { continue; }
            let exit_min = le + brief.min_play_bars.max(in_n + 4);
            for &c in &pool {
                if s.used[c] { continue; }
                // a locked track only enters as the first track of the next locked run
                let attach = reserved[c].then_some(s.next_island).filter(|&k| k < islands.len() && idx(&islands[k].steps[0].asset_id) == Some(c));
                if reserved[c] && attach.is_none() { continue; }
                let is_end = end == Some(c);
                if is_end && !all_attached { continue; }
                let fixed_entry = attach.map(|k| islands[k].steps[0].entry_bar);
                for (j, est) in cx.junctions(l, exit_min, c, fixed_entry) {
                    expanded += 1;
                    let t_exit = s.last_start + cx.dur(l, lt.bar_frame(le).unwrap_or(0.0), lt.bar_frame(j.exit_bar).unwrap_or(0.0));
                    // the incoming must still be able to finish within the window
                    let min_after = if is_end { cx.end_of(c, j.entry_bar) } else if attach.is_some() { 0.0 } else { min_play(&cx, c) };
                    if t_exit + min_after + rest_min(attach.unwrap_or(s.next_island)) > hi { continue; }
                    if is_end && t_exit + cx.end_of(c, j.entry_bar) < lo { continue; }
                    let j = cx.best_reveal(l, c, j, t_exit);
                    // admissible remaining-duration bound: even playing every unused track in full could not reach `lo`
                    if end.is_none() && t_exit + cx.end_of(c, j.entry_bar) + (cx.pool_cap - s.used_cap - cx.cap[c]).max(0.0) < lo { continue; }
                    let mut n = s.clone();
                    n.used[c] = true;
                    n.used_cap += cx.cap[c];
                    n.tsum += est.score;
                    n.worst = n.worst.max(est.worst);
                    if brief.favourites.contains(&models[c].id) { n.pref += PREFERENCE_BONUS; }
                    if brief.preferred_recipes.contains(&j.recipe) { n.pref += PREFERENCE_BONUS; }
                    n.jpen += cx.journey(l, le, j.exit_bar + j.overlap_bars as i64, s.last_start, t_exit) + cx.development_penalty(&s.steps, c) + cx.shape_penalty(l, c, &j, t_exit);
                    n.jn += 1.0;
                    n.steps.push((c, j.entry_bar, Some((j, est))));
                    n.last_start = t_exit;
                    if let Some(k) = attach {
                        n.tag.push(Some((k, 0)));
                        n.jpen += shift_pen(k, t_exit);
                        replay_island(&cx, &mut n, k, &islands[k], &idx)?;
                        // a closing run must land inside the window
                        if islands[k].at_end {
                            let (ll, lle, _) = *n.steps.last().unwrap();
                            let tot = n.last_start + cx.end_of(ll, lle);
                            if tot < lo || tot > hi { continue; }
                        }
                    } else {
                        n.tag.push(None);
                    }
                    next.push(n);
                }
            }
        }
        if timed_out { diag.push("time budget reached; returning best complete plans found".into()); break; }
        // rank, then diversify: at most two states per (last track, entry bar)
        next.sort_by(|a, b| {
            let (qa, qb) = (q(a) + jitter(brief.seed, a.steps.last().unwrap().0), q(b) + jitter(brief.seed, b.steps.last().unwrap().0));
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
    complete.sort_by(|a, b| q(b).partial_cmp(&q(a)).unwrap());
    // alternatives must play a different track sequence (other tracks or another order); plans that
    // differ only in exit bars or recipes are not offered as separate options
    let mut chosen: Vec<St> = Vec::new();
    for c in complete {
        let set_c: Vec<usize> = c.steps.iter().map(|s| s.0).collect();
        let distinct = chosen.iter().all(|o| {
            let so: Vec<usize> = o.steps.iter().map(|s| s.0).collect();
            let inter = set_c.iter().filter(|x| so.contains(x)).count() as f64;
            let uni = (set_c.len() + so.len()) as f64 - inter;
            1.0 - inter / uni >= 0.33 || so != set_c
        });
        if distinct { chosen.push(c); }
        if chosen.len() >= brief.alternatives.max(1) { break; }
    }
    let mut candidates = Vec::new();
    for (k, s) in chosen.iter().enumerate() {
        candidates.push(build_candidate(&mut cx, s, k, brief, islands)?);
    }
    let status = if !candidates.is_empty() { "estimated" } else { "no_solution_within_budget" };
    if candidates.is_empty() {
        diag.push(if islands.is_empty() { "no sequence met duration/anchor/tempo constraints; widen tolerance, tempo range or pool".into() }
                  else { "no sequence fits around the locked tracks within the duration window; widen the tolerance, unlock a track or allow more tracks".into() });
    }
    Ok(PlanResult { status, candidates, expanded_states: expanded, elapsed_ms: t_start.elapsed().as_millis(), planner: PLANNER_VERSION, diagnostics: diag })
}

/// "Use the other one" (E5): re-plans with steps before `i` kept exactly and the runner-up at step `i`.
/// Returns normal proposals (the caller shows them for audition and acceptance).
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
                let (pi, pe, _) = s.steps[i - 1];
                let jj = j.as_ref().unwrap().0;
                t += cx.dur(pi, m[pi].bar_frame(pe).unwrap_or(0.0), m[pi].bar_frame(jj.exit_bar).unwrap_or(0.0));
            }
            let locked_id = s.tag[i].map(|(k, mi)| islands[k].steps[mi].placement_id.clone());
            out.push(Step { asset_id: m[*ti].id.clone(), title: m[*ti].title.clone(), entry_bar: *e, junction: j.as_ref().map(|x| x.0), estimate: j.as_ref().map(|x| x.1.clone()), rate: cx.rate(*ti), start_s: t, locked_id });
        }
        out
    };
    let mut sched = build_schedule(m, &steps, fs as u32)?;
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
        max_decks: decks, max_layers: brief.max_layers, max_rate_change: brief.max_rate_change, master_bpm: cx.master }, cx.shape().map(|t| crate::layering::LayerExpect { target: t, duration_s: brief.duration_s, weights: brief.stream_weights }));
    let frames: HashMap<String, f64> = m.iter().map(|t| (t.id.clone(), t.frames)).collect();
    let issues = schedule::validate(&sched, &frames, brief.max_rate_change, decks as usize);
    let n = (steps.len() - 1).max(1) as f64;
    let jp = if s.jn > 0.0 { s.jpen / s.jn } else { 0.0 };
    let tracks: Vec<&TrackModel> = s.steps.iter().map(|x| &m[x.0]).collect();
    let played: Vec<(i64, i64)> = s.steps.iter().enumerate().map(|(i, x)| {
        let exit = s.steps.get(i + 1).and_then(|n| n.2.as_ref()).map(|j| j.0.exit_bar + j.0.overlap_bars as i64).unwrap_or(m[x.0].bar_count());
        (x.1, exit)
    }).collect();
    let development = crate::models::development(&tracks, &played);
    let starts: Vec<f64> = steps.iter().map(|x| x.start_s).collect();
    let anticipation: Vec<Option<StepWhy>> = (0..s.steps.len()).map(|i| if i == 0 { None } else { cx.step_why(&s.steps, i, &starts) }).collect();
    Ok(Candidate {
        id: format!("cand-{k}"), status: if schedule::has_errors(&issues) { "failed" } else { "estimated" },
        duration_s: sched.total_frames as f64 / fs, master_bpm: cx.master,
        transition_mean: s.tsum / n, worst_transition: s.worst, journey_penalty: jp, score: q(s), schedule: sched, issues, steps, development, layers, anticipation,
    })
}

/// Builds the output schedule for an ordered list of steps (alternating decks).
pub use crate::transitions::{auto_trim_db, TARGET_LUFS, TRUE_PEAK_CEILING_DBTP};

pub fn build_schedule(m: &[TrackModel], steps: &[Step], fs: u32) -> Result<Schedule> {
    let fsf = fs as f64;
    let find = |id: &str| m.iter().find(|t| t.id == id).ok_or_else(|| HostError::not_found("track"));
    let mut auto = Vec::new();
    set(&mut auto, "init", 0, Control::Fader, 0, 1.0);
    set(&mut auto, "init", 1, Control::Fader, 0, 0.0);
    let first = find(&steps[0].asset_id)?;
    let src0 = first.bar_frame(steps[0].entry_bar).unwrap_or(0.0).max(0.0);
    let mut cur = DeckSegment { id: "p0".into(), deck: 0, asset_id: first.id.clone(), source_start: src0, source_end: src0, source_rate: first.sample_rate, out_start: 0, out_end: 0, rate: steps[0].rate };
    let mut segs = Vec::new();
    for (i, st) in steps.iter().enumerate().skip(1) {
        let a = find(&steps[i - 1].asset_id)?;
        let b = find(&st.asset_id)?;
        let j = st.junction.ok_or_else(|| HostError::invalid("missing junction"))?;
        let o = Outgoing { deck: cur.deck, source_start: cur.source_start, out_start: cur.out_start, rate: cur.rate };
        let (mut nb, _ov, a_end) = transitions::apply(&o, a, b, &j, st.rate, 1 - cur.deck, fsf, &format!("t{i}"), &mut auto)?;
        transitions::finish_segment(&mut cur, a_end, fsf);
        segs.push(cur);
        nb.id = format!("p{i}");
        cur = nb;
    }
    let last = find(&cur.asset_id)?;
    transitions::finish_segment(&mut cur, last.frames, fsf);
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
            alternatives: 3, min_play_bars: 32, time_budget_ms: 5000, project_rate: 44100, favourites: vec![], preferred_recipes: vec![], novelty_target: None, max_decks: 2, max_layers: 8, expectation_target: None, stream_weights: None,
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

    #[test]
    fn infeasible_tempo_reported() {
        let (mut m, mut brief) = counterexample();
        m[1].bpm = Some(140.0);
        brief.beam_width = 8;
        let r = plan(&m, &brief).unwrap();
        assert!(r.candidates.is_empty());
    }
}
